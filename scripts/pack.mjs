// 웹 스토어에 올릴 zip 을 만든다: 확장마다 빌드한 뒤 dist/ 안의 파일을 zip 맨 위에 담는다.
// 사용: npm run pack              (둘 다)
//       npm run pack -- dusk      (하나만)
// 결과: release/<폴더>-<버전>.zip
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, resolve, sep } from 'node:path';
import { deflateRawSync } from 'node:zlib';

const root = resolve(import.meta.dirname, '..');
const ALL = ['dusk', 'inkline'];
const names = process.argv.slice(2).filter((a) => !a.startsWith('-'));
const targets = names.length ? names : ALL;
for (const n of targets) {
  if (!ALL.includes(n)) {
    console.error(`모르는 확장: ${n} (${ALL.join(', ')})`);
    process.exit(1);
  }
}

// ── zip (deflate) ───────────────────────────────────────────────
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** @param {{ name: string, data: Buffer }[]} files */
function zip(files) {
  // 날짜는 고정한다: 같은 코드면 같은 zip 이 나온다 (1980-01-01 00:00, DOS 형식)
  const DOS_TIME = 0;
  const DOS_DATE = (0 << 9) | (1 << 5) | 1;
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const deflated = deflateRawSync(data, { level: 9 });
    const stored = deflated.length >= data.length;
    const body = stored ? data : deflated;
    const crc = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // 풀 때 필요한 버전
    local.writeUInt16LE(0x0800, 6); // 파일 이름 UTF-8
    local.writeUInt16LE(stored ? 0 : 8, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, nameBuf, body);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(stored ? 0 : 8, 10);
    central.writeUInt16LE(DOS_TIME, 12);
    central.writeUInt16LE(DOS_DATE, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += local.length + nameBuf.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

async function listFiles(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(p)));
    else out.push(p);
  }
  return out.sort();
}

// ── 실행 ────────────────────────────────────────────────────────
const releaseDir = join(root, 'release');
await mkdir(releaseDir, { recursive: true });

for (const name of targets) {
  const b = spawnSync('npm', ['run', 'build', '-w', name], { cwd: root, stdio: 'inherit' });
  if (b.status !== 0) {
    console.error(`${name}: 빌드 실패`);
    process.exit(1);
  }
  const dist = join(root, name, 'dist');
  const manifest = JSON.parse(await readFile(join(dist, 'manifest.json'), 'utf8'));

  // 스토어가 거부하거나 심사에서 걸리는 것들을 미리 막는다
  const problems = [];
  // 스토어 규칙: 점으로 나눈 숫자 1~4개, 각각 0~65535, 0 이 아닌 숫자는 0 으로 시작하지 않는다
  const parts = String(manifest.version).split('.');
  const versionOk =
    parts.length <= 4 && parts.every((p) => /^(0|[1-9]\d{0,4})$/.test(p) && Number(p) <= 65535) && parts.some((p) => p !== '0');
  if (!versionOk) problems.push(`버전이 이상합니다: ${manifest.version}`);
  // 이름·설명은 _locales 의 언어마다 따로 잰다 (__MSG_키__ 를 언어별 문구로 바꿔서)
  const localesDir = join(dist, '_locales');
  // 언어 폴더만 (Windows 탐색기가 만드는 desktop.ini 같은 파일은 건너뛴다)
  const langs = existsSync(localesDir)
    ? (await readdir(localesDir, { withFileTypes: true }))
        .filter((e) => e.isDirectory() && existsSync(join(localesDir, e.name, 'messages.json')))
        .map((e) => e.name)
    : [];
  if (manifest.default_locale && !langs.includes(manifest.default_locale)) problems.push(`기본 언어 ${manifest.default_locale} 문구가 없습니다`);
  const localized = langs.length ? langs : [null];
  for (const lang of localized) {
    const messages = lang ? JSON.parse(await readFile(join(localesDir, lang, 'messages.json'), 'utf8')) : {};
    const resolve = (v = '') => v.replace(/__MSG_(\w+)__/g, (_, k) => messages[k]?.message ?? `<없는 키 ${k}>`);
    const label = lang ? `[${lang}] ` : '';
    const name = resolve(manifest.name);
    const description = resolve(manifest.description);
    if (name.includes('<없는 키') || description.includes('<없는 키')) problems.push(`${label}이름·설명 문구가 없습니다`);
    if (name.length > 75) problems.push(`${label}name 이 75자를 넘습니다 (${name.length}자)`);
    if (description.length > 132) problems.push(`${label}description 이 132자를 넘습니다 (${description.length}자)`);
  }
  if (!existsSync(join(dist, manifest.icons?.['128'] ?? '-'))) problems.push('128px 아이콘이 없습니다');
  const paths = await listFiles(dist);
  const rel = paths.map((p) => relative(dist, p).split(sep).join('/'));
  const JUNK_NAMES = ['Thumbs.db', 'desktop.ini'];
  const junk = rel.filter(
    (r) => r.endsWith('.map') || r.endsWith('.pem') || r.startsWith('.') || r.includes('/.') || JUNK_NAMES.includes(r.split('/').pop()),
  );
  if (junk.length) problems.push(`올리면 안 되는 파일: ${junk.join(', ')}`);
  if (problems.length) {
    console.error(`${name}:\n  - ${problems.join('\n  - ')}`);
    process.exit(1);
  }

  const files = await Promise.all(paths.map(async (p, i) => ({ name: rel[i], data: await readFile(p) })));
  const out = join(releaseDir, `${name}-${manifest.version}.zip`);
  const buf = zip(files);
  await writeFile(out, buf);
  console.log(`${relative(root, out)}  (${files.length}개 파일, ${(buf.length / 1024).toFixed(0)} KB, 버전 ${manifest.version}, 언어 ${langs.join('·') || '없음'})`);
}
