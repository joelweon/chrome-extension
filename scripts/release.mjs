// 새 버전 배포 준비: 검사 → 버전 올리기 → 스토어 zip.
// 사용: npm run release -- <폴더> <patch|minor|major|x.y.z|current>
//   npm run release -- dusk patch     0.1.0 → 0.1.1
//   npm run release -- inkline minor  0.1.0 → 0.2.0
//   npm run release -- dusk current   버전은 그대로 두고 검사·zip 만 (첫 출시)
//   --dry-run                         무엇을 할지 보여 주기만 한다
// 순서: 타입 검사·단위 테스트·빌드·E2E 를 먼저 돌리고, 모두 통과해야 버전을 올린다 (실패하면 아무것도 바뀌지 않는다).
// git 커밋·태그·push 는 하지 않는다. 끝나면 할 일을 보여 준다.
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const ALL = ['dusk', 'inkline'];
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const [name, bump] = args.filter((a) => !a.startsWith('-'));

const usage = () => {
  console.error('사용: npm run release -- <dusk|inkline> <patch|minor|major|x.y.z|current> [--dry-run]');
  process.exit(1);
};
if (!ALL.includes(name) || !bump) usage();

// ── 버전 계산 ──────────────────────────────────────────────────
const parse = (v) => {
  const m = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/.exec(v);
  return m && m.slice(1).every((p) => Number(p) <= 65535) ? m.slice(1).map(Number) : null;
};
const newer = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const pkgPath = join(root, name, 'package.json');
const current = JSON.parse(await readFile(pkgPath, 'utf8')).version;
const cur = parse(current);
if (!cur) {
  console.error(`${name}/package.json 버전이 x.y.z 형식이 아닙니다: ${current}`);
  process.exit(1);
}
let next;
if (bump === 'current') next = current;
else if (bump === 'patch') next = `${cur[0]}.${cur[1]}.${cur[2] + 1}`;
else if (bump === 'minor') next = `${cur[0]}.${cur[1] + 1}.0`;
else if (bump === 'major') next = `${cur[0] + 1}.0.0`;
else if (parse(bump)) next = bump;
else usage();
if (bump !== 'current' && newer(parse(next), cur) <= 0) {
  // 스토어는 이미 올린 버전보다 높은 번호만 받는다
  console.error(`새 버전(${next})이 지금 버전(${current})보다 높아야 합니다`);
  process.exit(1);
}

// ── 실행 ────────────────────────────────────────────────────────
const run = (label, cmd, cmdArgs) => {
  console.log(`\n▶ ${label}: ${cmd} ${cmdArgs.join(' ')}`);
  if (dryRun) return;
  const r = spawnSync(cmd, cmdArgs, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`\n✗ ${label} 실패. 버전은 ${current} 그대로입니다.`);
    process.exit(1);
  }
};

const dirty = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).stdout.trim();
if (dirty) {
  console.warn('! 커밋하지 않은 변경이 있습니다. zip 에는 지금 작업 트리의 코드가 들어갑니다:');
  console.warn(dirty.split('\n').map((l) => `    ${l}`).join('\n'));
}

console.log(`${name}: ${current} → ${next}${dryRun ? ' (dry-run: 아무것도 바꾸지 않음)' : ''}`);
run('타입 검사', 'npm', ['run', 'typecheck', '-w', name]);
run('단위 테스트', 'npm', ['test', '-w', name]);
run('빌드', 'npm', ['run', 'build', '-w', name]);
run('E2E', 'npm', ['run', 'e2e', '-w', name]);
// npm version 은 package.json 과 package-lock.json 의 이 workspace 버전을 함께 바꾼다
if (next !== current) run('버전 올리기', 'npm', ['version', next, '-w', name, '--no-git-tag-version']);
run('스토어 zip', 'node', ['scripts/pack.mjs', name]);

if (dryRun) process.exit(0);
const tag = `${name}-v${next}`;
console.log(`
✓ ${name} ${next} 준비 끝: release/${name}-${next}.zip

다음 할 일
  1) 커밋·태그: git add ${name}/package.json package-lock.json && git commit -m "${name} ${next}" && git tag ${tag}
  2) push:       git push && git push origin ${tag}
  3) 개발자 대시보드 > 패키지 > 새 패키지 업로드 > 심사 제출 (docs/STORE_LISTING.md, 문구는 docs/store/${name}.md)`);
