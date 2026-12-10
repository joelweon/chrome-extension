// 웹 스토어 등록 이미지를 만든다: 빌드한 dist/ 를 Chromium 에 올려 데모 페이지를 찍는다.
// 사용: npm run build -w dusk && npm run store-assets -- dusk     (그 확장만, 모든 언어)
//       npm run store-assets -- inkline en ja                     (그 확장만, 고른 언어만)
// 확장 폴더는 꼭 준다: 작업한 확장의 스크린샷만 다시 만들고 다른 확장 것은 건드리지 않는다
// 결과: release/store/<폴더>/<언어 이름 – 코드>/screenshot-*.png (1280x800), release/store/<폴더>/promo-small.png (440x280)
// 실행 환경은 E2E 와 같다 (~/.cache/dusk-e2e-libs, Extensions.loadUnpacked, Extensions.triggerAction).
// 확장 화면 언어는 LANGUAGE 환경변수로 바꾸고(Linux Chromium 은 --lang 을 무시한다), 데모 페이지 글은
// scripts/store/text.json 의 번역으로 바꿔 내보낸다. 일본어·중국어는 Noto Sans CJK 글꼴이 있어야 제대로 찍힌다.
import http from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '..');
const outRoot = join(root, 'release', 'store');
const W = 1280;
const H = 800;

/**
 * 스토어 언어 → 브라우저 언어(LANGUAGE), <html lang>, 글꼴.
 * latin: 데모 페이지 글꼴(Noto Sans CJK)에 없는 글자가 있는 언어만, 그 앞에 둘 글꼴. Noto Sans CJK 는 ć·ş·і 같은 글자가 없어
 * Chromium 이 c + 결합 부호로 쪼개 찍으면서 부호가 옆 글자로 밀려난다. Ubuntu Sans 가 없으면 DejaVu Sans
 */
const LATIN_EXT = "'Ubuntu Sans', 'DejaVu Sans'";
const LOCALES = {
  ko: { name: '한국어', env: 'ko', html: 'ko', cjk: 'KR' },
  en: { name: '영어', env: 'en_US', html: 'en', cjk: 'KR' },
  ja: { name: '일본어', env: 'ja', html: 'ja', cjk: 'JP' },
  zh_CN: { name: '중국어(중국)', env: 'zh_CN', html: 'zh-CN', cjk: 'SC' },
  zh_TW: { name: '중국어(대만)', env: 'zh_TW', html: 'zh-TW', cjk: 'TC' },
  es: { name: '스페인어', env: 'es', html: 'es', cjk: 'KR' },
  de: { name: '독일어', env: 'de', html: 'de', cjk: 'KR' },
  fr: { name: '프랑스어', env: 'fr', html: 'fr', cjk: 'KR' },
  pt_BR: { name: '포르투갈어(브라질)', env: 'pt_BR', html: 'pt-BR', cjk: 'KR' },
  ru: { name: '러시아어', env: 'ru', html: 'ru', cjk: 'KR' },
  id: { name: '인도네시아어', env: 'id', html: 'id', cjk: 'KR' },
  it: { name: '이탈리아어', env: 'it', html: 'it', cjk: 'KR' },
  pl: { name: '폴란드어', env: 'pl', html: 'pl', cjk: 'KR', latin: LATIN_EXT },
  tr: { name: '튀르키예어', env: 'tr', html: 'tr', cjk: 'KR', latin: LATIN_EXT },
  vi: { name: '베트남어', env: 'vi', html: 'vi', cjk: 'KR' },
  uk: { name: '우크라이나어', env: 'uk', html: 'uk', cjk: 'KR', latin: LATIN_EXT },
  nl: { name: '네덜란드어', env: 'nl', html: 'nl', cjk: 'KR' },
  pt_PT: { name: '포르투갈어(포르투갈)', env: 'pt_PT', html: 'pt-PT', cjk: 'KR' },
};
/** 언어 폴더 이름: 개발자 대시보드 언어 목록과 같게 쓴다 (예: 네덜란드어 – nl). 기본 언어(en)는 뒤에 (기본 언어) */
const dirOf = (lang) => `${LOCALES[lang].name} – ${lang}${lang === 'en' ? ' (기본 언어)' : ''}`;
const EXTENSIONS = ['dusk', 'inkline'];
const [ext, ...picked] = process.argv.slice(2).filter((a) => !a.startsWith('-'));
if (!EXTENSIONS.includes(ext)) {
  console.error(`사용: npm run store-assets -- <${EXTENSIONS.join('|')}> [언어...]`);
  console.error(ext ? `모르는 확장: ${ext}` : '확장 폴더를 주세요. 작업한 확장의 스크린샷만 다시 만듭니다');
  process.exit(1);
}
const langs = picked.length ? picked : Object.keys(LOCALES);
for (const l of langs) {
  if (!LOCALES[l]) {
    console.error(`모르는 언어: ${l} (${Object.keys(LOCALES).join(', ')})`);
    process.exit(1);
  }
}
const cjkFont = (lang) => [LOCALES[lang].latin, `'Noto Sans CJK ${LOCALES[lang].cjk}'`].filter(Boolean).join(', ');
const fontOf = (lang) => `${cjkFont(lang)}, 'Noto Sans KR', 'Malgun Gothic', sans-serif`;

if (!existsSync(join(root, ext, 'dist', 'manifest.json'))) {
  console.error(`${ext}/dist/ 가 없습니다. 먼저 npm run build -w ${ext}`);
  process.exit(1);
}

// ── 번역한 데모 페이지 서버: /<언어>/sample.html, /<언어>/article.html ─────────
/** @type {Record<string, string>[]} */
const TEXT = JSON.parse(await readFile(join(root, 'scripts/store/text.json'), 'utf8'));
const tr = (ko, lang) => TEXT.find((e) => e.ko === ko)?.[lang] ?? ko;
function translate(html, lang) {
  if (lang !== 'ko') for (const e of TEXT) html = html.replaceAll(e.ko, e[lang]);
  return html
    .replace('<html lang="ko">', `<html lang="${LOCALES[lang].html}">`)
    .replaceAll("'Noto Sans CJK KR'", cjkFont(lang))
    // sample.html 은 한글 글꼴(NanumGothic)이 먼저라 일본어·중국어 한자 일부만 그 글꼴로 섞여 나온다. 그 언어 글꼴을 앞에 둔다
    .replace("system-ui, 'NanumGothic'", LOCALES[lang].cjk === 'KR' ? "system-ui, 'NanumGothic'" : `'Noto Sans CJK ${LOCALES[lang].cjk}', system-ui, 'NanumGothic'`);
}
const PAGES = {
  'sample.html': join(root, 'dusk/e2e/pages/sample.html'),
  'article.html': join(root, 'scripts/store/article.html'),
};
const server = http.createServer(async (req, res) => {
  const [, lang, page] = new URL(req.url, 'http://x').pathname.split('/');
  if (!LOCALES[lang] || !PAGES[page]) return res.writeHead(404).end();
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(translate(await readFile(PAGES[page], 'utf8'), lang));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
// 스크린샷에 127.0.0.1 대신 그럴듯한 주소가 보이도록 example.com 하위 이름을 이 서버로 돌린다
const HOST = 'docs.example.com';
const BASE = `http://${HOST}:${server.address().port}`;

const libDir = join(homedir(), '.cache/dusk-e2e-libs/root/usr/lib/x86_64-linux-gnu');

/** 확장 하나를 올린 브라우저 (확장 화면은 lang 언어). 끝나면 close() */
async function launch(name, lang) {
  const userDataDir = await mkdtemp(join(tmpdir(), `${name}-store-`));
  const ctx = await chromium.launchPersistentContext(userDataDir, {
    channel: 'chromium',
    headless: true,
    env: {
      ...process.env,
      LANGUAGE: LOCALES[lang].env,
      ...(existsSync(libDir) ? { LD_LIBRARY_PATH: [libDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') } : {}),
    },
    colorScheme: 'light',
    viewport: { width: W, height: H },
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging', '--host-resolver-rules=MAP *.example.com 127.0.0.1'],
  });
  const cdp = await ctx.browser().newBrowserCDPSession();
  await cdp.send('Extensions.loadUnpacked', { path: join(root, name, 'dist') });
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const extId = new URL(sw.url()).host;
  const clickIcon = async (page) => {
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
    const tab = targetInfos.find((t) => t.url === page.url());
    await cdp.send('Extensions.triggerAction', { id: extId, targetId: tab.targetId });
  };
  const close = async () => {
    await ctx.close();
    await rm(userDataDir, { recursive: true, force: true });
  };
  return { ctx, sw, clickIcon, close };
}

/** 프로모션 타일 (440x280): 아이콘 + 이름 + 한 줄 소개. 스토어가 언어별로 받지 않아 영어 하나만 만든다 */
async function promoTile(ctx, file, { icon, title, tagline, bg, fg, sub }) {
  const p = await ctx.newPage();
  await p.setViewportSize({ width: 440, height: 280 });
  const src = `data:image/png;base64,${(await readFile(icon)).toString('base64')}`;
  await p.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0;width:440px;height:280px;display:flex;
    align-items:center;gap:26px;padding:0 40px;box-sizing:border-box;background:${bg};font-family:${fontOf('en')}">
    <img src="${src}" width="104" height="104">
    <div><div style="font-size:40px;font-weight:800;color:${fg};line-height:1.1">${title}</div>
    <div style="margin-top:10px;font-size:17px;line-height:1.5;color:${sub}">${tagline}</div></div></body>`);
  await p.screenshot({ path: file });
  await p.close();
  saved.push(file);
}

const saved = [];
const shot = async (page, file) => {
  await page.screenshot({ path: file });
  saved.push(file);
};
const fresh = async (dir) => {
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
};

// ── Dusk ────────────────────────────────────────────────────────
async function dusk(lang) {
  const out = join(outRoot, 'dusk', dirOf(lang));
  await fresh(out);
  const { ctx, sw, clickIcon, close } = await launch('dusk', lang);
  try {
    const getSettings = () => sw.evaluate(async () => (await chrome.storage.local.get('settings')).settings);
    const putSettings = (s) => sw.evaluate((v) => chrome.storage.local.set({ settings: v }), s);
    let s = null;
    for (let i = 0; i < 50 && !s; i++) {
      s = await getSettings();
      if (!s) await new Promise((r) => setTimeout(r, 100));
    }
    // 설치 직후 background 가 열린 탭에 content script 를 넣는다(injectIntoOpenTabs). 그 전에 페이지를 열면
    // 같은 탭에 두 번 들어가 설정 화면이 겹쳐 뜬다. 설치 처리가 끝나도록 잠깐 기다린다
    await new Promise((r) => setTimeout(r, 1000));
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    const url = `${BASE}/${lang}/sample.html`;

    // 적용 전 → 적용 후
    await putSettings({ ...s, sites: { [HOST]: 'off' } });
    await page.goto(url);
    await page.waitForFunction(() => document.documentElement.dataset.dusk === 'off', null, { timeout: 10000 });
    const before = await page.screenshot();
    await putSettings({ ...s, sites: { [HOST]: 'on' } });
    await page.waitForFunction(() => document.documentElement.dataset.dusk === 'on', null, { timeout: 10000 });
    await page.waitForTimeout(400);
    const after = await page.screenshot();

    // 설정 화면: 툴바 아이콘을 누르면 페이지 오른쪽 위에 뜬다
    await clickIcon(page);
    await page.waitForFunction(() => !!document.querySelector('dusk-panel'), null, { timeout: 5000 });
    let frame = null;
    for (let i = 0; i < 50 && !frame; i++) {
      frame = page.frames().find((f) => f.url().includes('/popup/index.html'));
      if (!frame) await page.waitForTimeout(100);
    }
    // 단축키 안내와 상태 줄("적용 중")까지 찬 뒤에 찍는다
    await frame?.waitForFunction(
      () => (document.querySelector('#keys')?.textContent ?? '').trim().length > 0 && !!document.querySelector('#status.on'),
      null,
      { timeout: 5000 },
    );
    await page.waitForTimeout(500);
    await shot(page, join(out, 'screenshot-2-panel.png'));
    await clickIcon(page);

    // 1번 이미지: 왼쪽 반은 원래 페이지, 오른쪽 반은 Dusk 적용
    const cmp = await ctx.newPage();
    const img = (b) => `data:image/png;base64,${b.toString('base64')}`;
    const labels = [
      [tr('원래 페이지', lang), W / 4, '#111827', '#ffffffee'],
      [tr('Dusk 적용', lang), (W * 3) / 4, '#f5c451', '#1b1d22ee'],
    ];
    await cmp.setContent(`<!doctype html><meta charset="utf-8"><body style="margin:0;width:${W}px;height:${H}px;position:relative;overflow:hidden;font-family:${fontOf(lang)}">
      <img src="${img(before)}" style="position:absolute;inset:0">
      <img src="${img(after)}" style="position:absolute;inset:0;clip-path:inset(0 0 0 ${W / 2}px)">
      <div style="position:absolute;left:${W / 2 - 2}px;top:0;width:4px;height:${H}px;background:#f5c451"></div>
      ${labels
        .map(([t, x, c, b]) => `<div style="position:absolute;bottom:28px;left:${x}px;transform:translateX(-50%);padding:8px 18px;border-radius:99px;
          background:${b};color:${c};font-size:18px;font-weight:700;box-shadow:0 4px 16px #0003">${t}</div>`)
        .join('')}</body>`);
    await cmp.waitForTimeout(200);
    await shot(cmp, join(out, 'screenshot-1-before-after.png'));

    if (lang === langs[0]) {
      await promoTile(ctx, join(outRoot, 'dusk', 'promo-small.png'), {
        icon: join(root, 'dusk/public/icons/icon-128.png'),
        title: 'Dusk',
        tagline: 'Easy-on-the-eyes<br>dark mode for any site',
        bg: 'linear-gradient(135deg,#1b1d22,#2b2f38)',
        fg: '#f5c451',
        sub: '#c9ccd3',
      });
    }
  } finally {
    await close();
  }
}

// ── Inkline ─────────────────────────────────────────────────────
async function inkline(lang) {
  const out = join(outRoot, 'inkline', dirOf(lang));
  await fresh(out);
  const { ctx, clickIcon, close } = await launch('inkline', lang);
  try {
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    const rectOf = (id) =>
      page.evaluate((id) => {
        const r = document.getElementById(id).getClientRects()[0];
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, mid: (r.top + r.bottom) / 2 };
      }, id);
    const drag = async (from, to) => {
      await page.keyboard.down('Shift'); // Shift: 반듯한 수평선
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      for (let i = 1; i <= 16; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 16, from.y + ((to.y - from.y) * i) / 16);
      await page.mouse.up();
      await page.keyboard.up('Shift');
    };
    // 형광펜 끝은 둥글게 굵기 반만큼 나온다. 그만큼 안쪽에서 시작·끝내야 옆 글자를 덮지 않는다
    const CAP = 9;
    const highlight = async (id) => {
      const r = await rectOf(id);
      await drag({ x: r.left + CAP, y: r.mid }, { x: r.right - CAP, y: r.mid });
    };
    const underline = async (id) => {
      const r = await rectOf(id);
      await drag({ x: r.left, y: r.bottom - 1 }, { x: r.right, y: r.bottom - 1 });
    };

    for (const [file, query] of [['screenshot-1-light.png', ''], ['screenshot-2-dark.png', '?dark']]) {
      await page.goto(`${BASE}/${lang}/article.html${query}`);
      await page.waitForTimeout(300);
      await clickIcon(page);
      await page.waitForFunction(() => !!document.querySelector('inkline-ui'), null, { timeout: 5000 });
      await page.waitForTimeout(300);
      await page.keyboard.press('2'); // 형광펜
      await page.keyboard.press('q'); // 노랑
      await highlight('a');
      await highlight('c');
      await page.keyboard.press('w'); // 연두
      await highlight('d');
      await page.keyboard.press('1'); // 펜 (빨강)
      await page.keyboard.press('q');
      await underline('b');
      await page.keyboard.press('2');
      await page.keyboard.press('q'); // 막대에 노랑 형광펜이 골라진 모습으로 찍는다
      await page.mouse.move(W - 10, H - 10);
      await page.waitForTimeout(300);
      await shot(page, join(out, file));
    }

    if (lang === langs[0]) {
      await promoTile(ctx, join(outRoot, 'inkline', 'promo-small.png'), {
        icon: join(root, 'inkline/public/icons/icon-128.png'),
        title: 'Inkline',
        tagline: '<span style="background:linear-gradient(transparent 55%,#ffe14d 55%)">Pen &amp; highlighter</span><br>on any web page',
        bg: '#fbfaf7',
        fg: '#1f2328',
        sub: '#4b5058',
      });
    }
  } finally {
    await close();
  }
}

const shoot = { dusk, inkline }[ext];
for (const lang of langs) await shoot(lang);
server.close();
for (const f of saved) console.log(f.slice(root.length + 1));
