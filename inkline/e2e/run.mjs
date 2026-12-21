// E2E: 빌드한 확장(dist/)을 Chromium 에 올리고, 툴바 아이콘으로 켠 뒤 마우스로 선을 그어
// SVG 요소와 스크린샷 픽셀로 판정한다.
// headless Chromium 은 CDP 로 보낸 키 입력을 확장 단축키로 처리하지 않는다. 그래서 켜기는
// 아이콘 클릭(CDP Extensions.triggerAction)으로 한다: 단축키와 같은 함수를 부르고 activeTab 도 똑같이 준다.
// 단축키 쪽은 chrome.commands.getAll() 로 키가 실제로 잡혔는지만 확인한다.
// 사용: npm run build && npm run e2e     결과 스크린샷: e2e/out/*.png
import http from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const pagesDir = resolve(import.meta.dirname, 'pages');
const outDir = resolve(import.meta.dirname, 'out');
const SHORTCUT = 'Ctrl+Shift+X';

if (!existsSync(join(dist, 'manifest.json'))) {
  console.error('dist/ 가 없습니다. 먼저 npm run build');
  process.exit(1);
}

// ── 테스트 서버 ────────────────────────────────────────────────
function startServer() {
  const server = http.createServer(async (req, res) => {
    const file = join(pagesDir, new URL(req.url, 'http://x').pathname.replace(/^\/+/, '') || 'light.html');
    if (!file.startsWith(pagesDir) || !existsSync(file)) return void res.writeHead(404).end();
    res.writeHead(200, { 'content-type': { '.html': 'text/html; charset=utf-8', '.png': 'image/png' }[extname(file)] ?? 'text/plain', 'cache-control': 'no-store' });
    res.end(await readFile(file));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, port: server.address().port })));
}

// ── 픽셀 ───────────────────────────────────────────────────────
/** Playwright 스크린샷(PNG, 8bit RGB/RGBA, 비인터레이스) 디코더 */
function decodePng(buf) {
  let pos = 8;
  let width = 0, height = 0, channels = 4;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString('ascii', pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      channels = data[9] === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    pos += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const f = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= channels ? px[y * stride + x - channels] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= channels && y > 0 ? px[(y - 1) * stride + x - channels] : 0;
      let p = 0;
      if (f === 1) p = a;
      else if (f === 2) p = b;
      else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) {
        const q = a + b - c;
        const pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
        p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[y * stride + x] = (v + p) & 255;
    }
  }
  return {
    at(x, y) {
      const i = Math.round(y) * stride + Math.round(x) * channels;
      return { r: px[i], g: px[i + 1], b: px[i + 2] };
    },
  };
}
const shot = async (page, name) => decodePng(await page.screenshot({ path: join(outDir, `${name}.png`) }));
const fmt = (c) => `rgb(${c.r},${c.g},${c.b})`;
const near = (c, hex, tol = 40) => {
  const n = parseInt(hex.slice(1), 16);
  return Math.abs(c.r - (n >> 16)) <= tol && Math.abs(c.g - ((n >> 8) & 255)) <= tol && Math.abs(c.b - (n & 255)) <= tol;
};
const lum = (c) => (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;

// ── 판정 기록 ───────────────────────────────────────────────────
const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}

// ── 페이지 조작 도우미 ──────────────────────────────────────────
// Inkline 은 shadow root 를 닫아 둔다. page.evaluate·Playwright 선택자로는 안이 안 보이므로
// CDP DOM.getDocument({ pierce: true }) 로 닫힌 root 까지 읽고, 누를 위치는 DOM.getBoxModel 로 얻는다.
const sessions = new WeakMap();
async function cdpOf(page) {
  if (!sessions.has(page)) sessions.set(page, await page.context().newCDPSession(page));
  return sessions.get(page);
}
function* walk(n) {
  yield n;
  for (const c of n.children ?? []) yield* walk(c);
  for (const r of n.shadowRoots ?? []) yield* walk(r);
}
const attr = (n, name) => {
  const a = n?.attributes ?? [];
  for (let i = 0; i < a.length; i += 2) if (a[i] === name) return a[i + 1];
  return null;
};
const hasClass = (n, c) => (attr(n, 'class') ?? '').split(' ').includes(c);

/** 닫힌 shadow root 안: 선(path) 목록, 도구 막대 노드 */
async function inspect(page) {
  const cdp = await cdpOf(page);
  // computed() 가 켠 DOM 도메인은 트리를 캐시해 둔다. 닫힌 shadow root 사이로 옮긴 노드(형광펜 층 바꾸기)를 놓치므로 끄고 새로 읽는다
  await cdp.send('DOM.disable').catch(() => {}); // 켜져 있지 않으면 오류: 그대로 읽는다
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const all = [...walk(root)];
  const inside = (host) => (host?.shadowRoots ?? []).flatMap((r) => [...walk(r)]);
  const layer = (name) => inside(all.find((n) => n.localName === 'inkline-ink' && attr(n, 'data-inkline') === name));
  const ink = (name) => layer(name).filter((n) => n.localName === 'path');
  const ui = inside(all.find((n) => n.localName === 'inkline-ui'));
  const find = (pred) => ui.find(pred) ?? null;
  return {
    pens: ink('pen'),
    /** 형광펜: 밝은 바탕(곱하기) 층 + 어두운 바탕(밝게) 층 */
    marks: [...ink('highlighter'), ...ink('highlighterDark')],
    darkMarks: ink('highlighterDark'),
    /** 고른 도형의 손잡이 (펜 층의 rect[data-handle]) */
    handles: layer('pen').filter((n) => n.localName === 'rect' && attr(n, 'data-handle') != null),
    /** 고른 것 둘레 점선 상자 (손잡이가 아닌 rect) */
    frames: layer('pen').filter((n) => n.localName === 'rect' && attr(n, 'data-handle') == null),
    /** 글 (펜 층의 text). lines: 줄마다 글자 */
    texts: layer('pen')
      .filter((n) => n.localName === 'text')
      .map((n) => ({ node: n, lines: (n.children ?? []).map((sp) => (sp.children ?? []).map((c) => c.nodeValue).join('')) })),
    /** 형광펜 층 둘에서 최상위 층에 올라가는 판 (popover). 섞기가 여기 달린다 */
    markTops: ['highlighter', 'highlighterDark'].map((name) => layer(name).find((n) => attr(n, 'popover') === 'manual') ?? null),
    find,
    all: (pred) => ui.filter(pred),
    tool: attr(find((n) => attr(n, 'data-action') && attr(n, 'aria-pressed') === 'true'), 'data-action'),
    color: attr(find((n) => attr(n, 'data-color') && attr(n, 'aria-checked') === 'true'), 'data-color'),
    barDark: hasClass(find((n) => hasClass(n, 'bar')), 'dark'),
  };
}

/** 닫힌 shadow root 안 노드의 계산된 스타일 (CDP) */
async function computed(page, node, ...props) {
  const cdp = await cdpOf(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const { computedStyle } = await cdp.send('CSS.getComputedStyleForNode', { nodeId: node.nodeId });
  return props.map((p) => computedStyle.find((c) => c.name === p)?.value);
}

/** 그리기 화면 상태: 도구 막대가 보이는지, 눌린 도구, 선 개수 (darkMarks: 밝게 섞는 층의 형광펜), 형광펜 두 층 섞기 */
async function state(page) {
  const d = await inspect(page);
  const visible = await page.evaluate(() => {
    const ui = document.querySelector('inkline-ui');
    return !!ui && getComputedStyle(ui).display !== 'none';
  });
  const blend = d.markTops.every(Boolean)
    ? (await Promise.all(d.markTops.map(async (n) => (await computed(page, n, 'mix-blend-mode'))[0]))).join('/')
    : null;
  return { visible, blend, tool: d.tool, pens: d.pens.length, marks: d.marks.length, darkMarks: d.darkMarks.length };
}

/** 도구 막대 안 노드의 화면 위치 */
async function boxOf(page, pred) {
  const node = (await inspect(page)).find(pred);
  if (!node) throw new Error('도구 막대에서 노드를 찾지 못함');
  const { model } = await (await cdpOf(page)).send('DOM.getBoxModel', { nodeId: node.nodeId });
  const [x1, y1, x2, , , y3] = model.border;
  return { x: x1, y: y1, width: x2 - x1, height: y3 - y1 };
}
async function clickUi(page, pred) {
  const b = await boxOf(page, pred);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}
const action = (name) => (n) => attr(n, 'data-action') === name;
const swatch = (id) => (n) => hasClass(n, 'swatch') && attr(n, 'data-color') === id;
/** 도구 막대 크기 − 값 + 의 값 글자 (예: 2pt) */
const sizeText = async (page) => textOf((await inspect(page)).find((n) => hasClass(n, 'value')));
/** 버튼을 ms 동안 누르고 있다 (− + 반복) */
async function holdUi(page, pred, ms) {
  const b = await boxOf(page, pred);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(ms);
  await page.mouse.up();
}
const isBar = (n) => hasClass(n, 'bar');
const textOf = (n) => (n?.children ?? []).map((c) => c.nodeValue ?? textOf(c)).join('');
/** 색 목록을 열고 색을 고른다 */
async function pickSwatch(page, id) {
  await clickUi(page, action('color'));
  await clickUi(page, swatch(id));
}
/** 색 드롭다운 목록이 열려 있는지 */
const menuOpen = async (page, name) => attr((await inspect(page)).find(action(name)), 'aria-expanded') === 'true';
/** 색 고르기: 브라우저의 색 선택 창은 headless 에서 다룰 수 없어, 고른 값을 넣고 창을 닫을 때처럼 change 를 보낸다 */
async function choosePicked(page, hex) {
  const input = (await inspect(page)).find((n) => n.localName === 'input' && attr(n, 'type') === 'color');
  const cdp = await cdpOf(page);
  const { object } = await cdp.send('DOM.resolveNode', { nodeId: input.nodeId });
  await cdp.send('Runtime.callFunctionOn', {
    objectId: object.objectId,
    functionDeclaration: 'function (v) { this.value = v; this.dispatchEvent(new Event("change", { bubbles: true })); }',
    arguments: [{ value: hex }],
  });
}

async function waitFor(page, pred, ms = 3000) {
  const end = Date.now() + ms;
  let s = await state(page);
  while (!pred(s) && Date.now() < end) {
    await page.waitForTimeout(50);
    s = await state(page);
  }
  return s;
}

async function drag(page, from, to, { steps = 20, shift = false, wobble = 0, button = 'left' } = {}) {
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button });
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const dy = wobble ? Math.sin(t * Math.PI * 4) * wobble : 0;
    await page.mouse.move(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t + dy);
  }
  await page.mouse.up({ button });
  if (shift) await page.keyboard.up('Shift');
}

/** 한 단락 글자 줄의 화면 위치 (첫 줄 가운데 높이) */
const lineOf = (page, id) =>
  page.evaluate((id) => {
    const r = document.getElementById(id).getClientRects()[0];
    const range = document.createRange();
    range.selectNodeContents(document.getElementById(id));
    const first = range.getClientRects()[0];
    return { left: r.left, right: r.right, top: first.top, bottom: first.bottom, mid: (first.top + first.bottom) / 2 };
  }, id);

// ── 실행 ────────────────────────────────────────────────────────
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
const { server, port } = await startServer();
const BASE = `http://127.0.0.1:${port}`;

// WSL 에 없는 Chromium 라이브러리 (Dusk E2E 와 같은 곳, CLAUDE.md 참고)
const libDir = join(homedir(), '.cache/dusk-e2e-libs/root/usr/lib/x86_64-linux-gnu');
// 확장 화면 언어는 LANGUAGE 로 정한다 (Linux Chromium 은 --lang 을 무시한다). 판정 문구가 한국어라 ko 로 띄운다
const env = {
  ...process.env,
  LANGUAGE: 'ko',
  ...(existsSync(libDir) ? { LD_LIBRARY_PATH: [libDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':') } : {}),
};
const userDataDir = await mkdtemp(join(tmpdir(), 'inkline-e2e-'));
// 최근 Chromium 은 --load-extension 을 무시한다. DevTools 프로토콜(Extensions.loadUnpacked)로 올린다
const ctx = await chromium.launchPersistentContext(userDataDir, {
  channel: 'chromium', // 새 headless: 확장 지원
  headless: true,
  env,
  colorScheme: 'light',
  viewport: { width: 1100, height: 700 },
  ignoreDefaultArgs: ['--disable-extensions'],
  args: ['--enable-unsafe-extension-debugging'],
});

try {
  const cdp = await ctx.browser().newBrowserCDPSession();
  await cdp.send('Extensions.loadUnpacked', { path: dist });
  let [sw] = ctx.serviceWorkers();
  sw ??= await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const extId = new URL(sw.url()).host;
  check('확장이 오류 없이 로드된다', true, extId);
  /** 툴바 아이콘 클릭 = 단축키와 같은 동작 */
  const clickIcon = async (page) => {
    const { targetInfos } = await cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
    const tab = targetInfos.find((t) => t.url === page.url());
    await cdp.send('Extensions.triggerAction', { id: extId, targetId: tab.targetId });
  };

  const shortcut = await sw.evaluate(async () => (await chrome.commands.getAll()).find((c) => c.name === 'toggle-ink')?.shortcut);
  check(`단축키가 ${SHORTCUT} 로 잡힌다`, shortcut === SHORTCUT, shortcut || '없음');

  // ── 밝은 페이지 ──────────────────────────────────────────────
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  await page.goto(`${BASE}/light.html`);
  await page.waitForTimeout(300);
  check('켜기 전에는 아무것도 넣지 않는다 (activeTab: 누른 탭에만)', (await page.$('inkline-ui')) === null);

  await clickIcon(page);
  // state() 는 도구 버튼(CDP DOM)을 먼저, 보이는지(evaluate)를 나중에 읽는다. 그 사이에 켜지면 '보임·도구 없음'으로
  // 읽히므로 둘 다 찰 때까지 기다린다 (확장은 도구를 정한 뒤 막대를 보여 준다)
  let s = await waitFor(page, (x) => x.visible && !!x.tool);
  check('아이콘(단축키)을 누르면 도구 막대가 뜬다', s.visible, JSON.stringify(s));
  check('처음 도구는 펜', s.tool === 'pen', s.tool);
  let ui = await inspect(page);
  const titles = [attr(ui.find(action('pen')), 'title'), attr(ui.find(action('eraser')), 'title'), attr(ui.find(swatch('red')), 'title')];
  check(
    '도구·색 버튼에 마우스를 올리면 키 설명이 보인다',
    titles[0]?.includes('도구 변경 (1)') && titles[1]?.includes('도구 변경 (3)') && titles[2] === '펜 빨강 · 색 변경 (Q)',
    titles.join(' | '),
  );
  const iconTitle = await sw.evaluate(() => chrome.action.getTitle({}));
  check(
    '아이콘에 마우스를 올리면 단축키와 그리기 키가 보인다',
    iconTitle === `Inkline 펜·형광펜 켜기/끄기 (${SHORTCUT}) · 도구 변경 1~8 · 색 변경 Q~T · 크기 - +`,
    iconTitle,
  );
  check('형광펜 층: 밝은 바탕은 곱하기, 어두운 바탕은 밝게', s.blend === 'multiply/lighten', s.blend);

  // 펜: 왼쪽 빈 곳에 가로선
  await drag(page, { x: 60, y: 200 }, { x: 320, y: 200 });
  s = await state(page);
  check('펜으로 그으면 선이 하나 생긴다', s.pens === 1, `pens=${s.pens}`);
  // 페이지 스크립트가 만든 가짜 키(Esc 두 번 = 모두 지우고 닫기, 3 = 지우개)는 무시한다
  await page.evaluate(() => {
    for (const key of ['Escape', 'Escape', '3']) {
      dispatchEvent(new KeyboardEvent('keydown', { key, code: key === '3' ? 'Digit3' : key, bubbles: true }));
    }
  });
  s = await state(page);
  check('페이지가 만든 가짜 키는 무시한다 (선·도구 그대로)', s.visible && s.pens === 1 && s.tool === 'pen', JSON.stringify(s));

  // 후원 링크: 막대 끝 커피 아이콘 → 새 탭. 외부 사이트는 실제로 받지 않는다
  await ctx.route('https://buymeacoffee.com/**', (r) => r.fulfill({ contentType: 'text/html', body: 'coffee' }));
  const coffeeTitle = attr((await inspect(page)).find(action('coffee')), 'title');
  const [coffeeTab] = await Promise.all([ctx.waitForEvent('page'), clickUi(page, action('coffee'))]);
  await coffeeTab.waitForLoadState().catch(() => {});
  const coffeeUrl = coffeeTab.url();
  await coffeeTab.close();
  await page.bringToFront();
  await page.mouse.move(600, 400); // 아이콘 위에 머문 마우스가 다음 스크린샷에 남지 않게
  s = await state(page);
  check(
    '커피 아이콘: 후원 페이지를 새 탭으로 열고 막대·선은 그대로',
    coffeeTitle === '커피 한 잔 사 주기' && coffeeUrl === 'https://buymeacoffee.com/joel.w' && s.visible && s.pens === 1,
    `${coffeeTitle} ${coffeeUrl} ${JSON.stringify(s)}`,
  );
  let img = await shot(page, 'light-1-pen');
  const penPx = img.at(190, 200);
  check('펜 선 픽셀이 빨강', near(penPx, '#e5484d'), fmt(penPx));
  check('펜 선 밖은 그대로 흰색', near(img.at(190, 215), '#ffffff', 6), fmt(img.at(190, 215)));

  // 오른쪽 버튼은 어느 도구든 모두 지우기: 그리지 않고 선을 모두 지운다. 판 위에서는 오른쪽 메뉴를 막는다
  await page.evaluate(() => {
    window.__menus = [];
    addEventListener('contextmenu', (e) => window.__menus.push(e.defaultPrevented));
  });
  await page.mouse.click(600, 500, { button: 'right' });
  s = await state(page);
  const menus = await page.evaluate(() => window.__menus);
  check('펜 도구에서 오른쪽 버튼을 누르면 선이 모두 지워진다 (도구는 펜 그대로)', s.pens === 0 && s.tool === 'pen', `pens=${s.pens} tool=${s.tool}`);
  check('판 위의 오른쪽 메뉴는 막는다', menus.length > 0 && menus.every(Boolean), JSON.stringify(menus));
  await page.keyboard.press('Control+z');
  s = await state(page);
  check('오른쪽 버튼으로 지운 선도 Ctrl+Z 로 돌아온다', s.pens === 1, `pens=${s.pens}`);
  await drag(page, { x: 60, y: 260 }, { x: 320, y: 266 }, { button: 'right' });
  await page.keyboard.press('Control+z');
  s = await state(page);
  check('오른쪽 버튼으로 끌어도 그리지 않는다', s.pens === 1, `pens=${s.pens}`);

  // 고른 펜을 한 번 더 누르면(1 키) 직선 고정: 아이콘 아래 선, Shift 없이 떨려도 반듯한 직선. 저장된다. 다시 누르면 풀린다
  await page.keyboard.press('1');
  ui = await inspect(page);
  check('펜을 한 번 더 누르면 직선 고정 (도구는 펜 그대로)', attr(ui.find(action('pen')), 'data-locked') === 'true' && ui.tool === 'pen', attr(ui.find(action('pen')), 'data-locked'));
  img = await shot(page, 'light-1b-locked');
  const pb = await boxOf(page, action('pen'));
  const underline = img.at(Math.round(pb.x + pb.width / 2), Math.round(pb.y + pb.height - 4));
  check('직선 고정한 펜 버튼은 아이콘 아래에 파란 선', near(underline, '#2f6feb', 60), fmt(underline));
  await drag(page, { x: 60, y: 260 }, { x: 320, y: 266 }, { wobble: 5 });
  s = await state(page);
  const pens = (await inspect(page)).pens;
  const ld = attr(pens[pens.length - 1], 'd');
  const lys = [...ld.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]));
  check('직선 고정이면 Shift 없이 떨려도 반듯한 수평선', s.pens === 2 && /^M[\d. ]+L[\d. ]+$/.test(ld) && new Set(lys).size === 1, ld);
  const saved = await sw.evaluate(async () => (await chrome.storage.local.get('inkline')).inkline?.locked);
  check('직선 고정은 도구마다 저장된다', saved?.pen === true && saved?.highlighter === false, JSON.stringify(saved));
  await page.keyboard.press('Control+z');
  await clickUi(page, action('pen'));
  await drag(page, { x: 60, y: 260 }, { x: 320, y: 266 }, { wobble: 5 });
  s = await state(page);
  const fd = attr((await inspect(page)).pens.at(-1), 'd');
  check('펜 버튼을 다시 누르면 풀려서 손 떨림대로', attr((await inspect(page)).find(action('pen')), 'data-locked') === 'false' && s.pens === 2 && !/^M[\d. ]+L[\d. ]+$/.test(fd), fd);
  await page.keyboard.press('Control+z');

  // 형광펜: 2 키로 바꾸고 첫 단락 첫 줄 위를 Shift 직선으로 (손 떨림 섞어서)
  await page.keyboard.press('2');
  s = await state(page);
  check('2 키로 형광펜', s.tool === 'highlighter', s.tool);
  const line = await lineOf(page, 'p0');
  await drag(page, { x: line.left + 4, y: line.mid }, { x: line.left + 300, y: line.mid + 6 }, { shift: true, wobble: 5 });
  s = await state(page);
  check('형광펜 선이 하나 생긴다', s.marks === 1, `marks=${s.marks}`);
  const d = attr((await inspect(page)).marks[0], 'd');
  const ys = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => Number(m[2]));
  check('Shift 를 누르고 그으면 떨려도 반듯한 수평선', /^M[\d. ]+L[\d. ]+$/.test(d) && new Set(ys).size === 1, d);
  img = await shot(page, 'light-2-highlighter');
  // 줄 높이 안에서 글자 없는 곳(가장 밝은 픽셀)은 노랑, 글자(가장 어두운 픽셀)는 여전히 어둡다
  let brightest = null, darkest = null;
  for (let x = line.left + 20; x < line.left + 280; x += 2) {
    for (const y of [line.mid - 4, line.mid, line.mid + 4]) {
      const c = img.at(x, y);
      if (!brightest || lum(c) > lum(brightest)) brightest = c;
      if (!darkest || lum(c) < lum(darkest)) darkest = c;
    }
  }
  check('형광펜 아래 바탕이 노랑', near(brightest, '#ffe14d', 30), fmt(brightest));
  check('형광펜 아래 글자가 그대로 보인다 (곱하기)', lum(darkest) < 0.25, fmt(darkest));

  // 스크롤해도 선이 문서에 붙어 따라간다
  await page.evaluate(() => scrollTo(0, 120));
  await page.waitForTimeout(100);
  img = await shot(page, 'light-3-scrolled');
  check('스크롤하면 펜 선이 함께 올라간다', near(img.at(190, 80), '#e5484d') && near(img.at(190, 200), '#ffffff', 6), `${fmt(img.at(190, 80))} / ${fmt(img.at(190, 200))}`);
  await page.keyboard.press('1');
  s = await state(page);
  check('1 키로 펜', s.tool === 'pen', s.tool);
  await drag(page, { x: 60, y: 300 }, { x: 320, y: 300 }); // 스크롤한 상태에서 그은 선은 문서 y=420
  await page.evaluate(() => scrollTo(0, 0));
  await page.waitForTimeout(100);
  img = await shot(page, 'light-4-scrolled-back');
  check('스크롤한 상태에서 그은 선도 문서 위치에 남는다', near(img.at(190, 420), '#e5484d'), fmt(img.at(190, 420)));

  // 지우개·되돌리기·모두 지우기
  await page.keyboard.press('3');
  s = await state(page);
  check('3 키로 지우개', s.tool === 'eraser', s.tool);
  await drag(page, { x: 190, y: 170 }, { x: 190, y: 230 }, { steps: 4 }); // 첫 펜 선을 세로로 가로지른다
  s = await state(page);
  check('지우개로 가로지른 펜 선만 지워진다', s.pens === 1 && s.marks === 1, JSON.stringify(s));
  await page.keyboard.press('Control+z');
  s = await state(page);
  check('Ctrl+Z 로 지운 선이 돌아온다', s.pens === 2, `pens=${s.pens}`);
  await clickUi(page, action('clear'));
  s = await state(page);
  check('모두 지우기', s.pens === 0 && s.marks === 0, JSON.stringify(s));
  await page.keyboard.press('Control+z');
  s = await state(page);
  check('모두 지우기도 되돌린다', s.pens === 2 && s.marks === 1, JSON.stringify(s));

  // 색 목록: 펜 파랑
  await clickUi(page, action('pen'));
  await pickSwatch(page, 'blue');
  await drag(page, { x: 60, y: 560 }, { x: 320, y: 560 });
  img = await shot(page, 'light-5-blue');
  check('색 목록에서 고른 펜 색 (파랑)', near(img.at(190, 560), '#2f6feb'), fmt(img.at(190, 560)));

  // 도구 막대 끌어 옮기기
  const before = await boxOf(page, isBar);
  const g = await boxOf(page, (n) => hasClass(n, 'grip'));
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + 200, g.y + 400, { steps: 5 });
  await page.mouse.up();
  const after = await boxOf(page, isBar);
  check('손잡이로 도구 막대를 옮긴다', Math.abs(after.y - before.y - 400 + g.height / 2) < 30, `${Math.round(before.y)} → ${Math.round(after.y)}`);
  s = await state(page);
  check('막대를 옮기는 동안에는 선이 생기지 않는다', s.pens === 3, `pens=${s.pens}`);
  // 옮긴 막대는 창을 줄여도 화면 안에 남는다 (막대 폭 674px 보다 조금 넓게)
  await page.setViewportSize({ width: 700, height: 380 });
  await page.waitForTimeout(150);
  const shrunk = await boxOf(page, isBar);
  check(
    '창을 줄이면 옮긴 막대가 화면 안으로 돌아온다',
    shrunk.x >= 0 && shrunk.y >= 0 && shrunk.x + shrunk.width <= 700 && shrunk.y + shrunk.height <= 380,
    `${Math.round(shrunk.x)},${Math.round(shrunk.y)} ${Math.round(shrunk.width)}x${Math.round(shrunk.height)}`,
  );
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.waitForTimeout(100);

  // Esc 한 번: 선이 있으면 모두 지우기 (막대는 남는다), Ctrl+Z 로 되돌린다
  await page.keyboard.press('Escape');
  s = await state(page);
  check('선이 있을 때 Esc 는 모두 지우기, 막대는 남는다', s.visible && s.pens === 0 && s.marks === 0, JSON.stringify(s));
  await page.keyboard.press('Control+z');
  s = await state(page);
  check('Esc 로 지운 것도 Ctrl+Z 로 돌아온다', s.pens === 3 && s.marks === 1, JSON.stringify(s));

  // 가운데 버튼: 페이지 조작 모드. 판이 포인터를 받지 않아 페이지 버튼이 진짜 클릭으로 눌리고, 키도 페이지 몫. 막대·선은 그대로
  const counterBox = await page.locator('#counter').boundingBox();
  const counterAt = { x: counterBox.x + counterBox.width / 2, y: counterBox.y + counterBox.height / 2 };
  await page.evaluate(() => {
    window.__middle = 0;
    for (const type of ['mousedown', 'mouseup', 'auxclick']) addEventListener(type, (e) => e.button === 1 && window.__middle++);
  });
  await page.mouse.click(counterAt.x, counterAt.y, { button: 'middle' });
  s = await state(page);
  ui = await inspect(page);
  const passBox = ui.find((n) => hasClass(n, 'toast'));
  const passToast = attr(passBox, 'hidden') === null ? textOf(passBox?.children?.[0]) : '';
  check(
    '가운데 버튼: 조작 모드 (막대·선 그대로, 눌린 도구 없음, 알림)',
    s.visible && s.pens === 3 && s.tool === null && passToast.startsWith('페이지를 누를 수 있습니다'),
    `${JSON.stringify(s)} ${passToast}`,
  );
  check('가운데 클릭은 페이지로 보내지 않는다 (버튼이 눌리지 않음)', (await page.textContent('#counter')) === '0' && (await page.evaluate(() => window.__middle)) === 0);
  await page.click('#counter', { timeout: 2000 });
  check('조작 모드에서는 페이지 버튼을 누를 수 있다', (await page.textContent('#counter')) === '1');
  const passKeys0 = await page.evaluate(() => window.pageKeys);
  await page.keyboard.press('2');
  const passKeys1 = await page.evaluate(() => window.pageKeys);
  check('조작 모드에서 키는 페이지 몫 (도구가 바뀌지 않음)', passKeys1 > passKeys0 && (await state(page)).tool === null, `${passKeys0}→${passKeys1}`);
  await page.mouse.click(600, 500, { button: 'middle' });
  s = await state(page);
  check('가운데 버튼을 한 번 더 누르면 그리기로 (도구 펜 그대로)', s.tool === 'pen', JSON.stringify(s));
  await drag(page, { x: 60, y: 600 }, { x: 320, y: 606 });
  s = await state(page);
  check('돌아오면 다시 그려진다', s.pens === 4, `pens=${s.pens}`);
  await page.keyboard.press('Control+z');
  const lockedBefore = attr((await inspect(page)).find(action('pen')), 'data-locked');
  await page.mouse.click(600, 500, { button: 'middle' });
  await clickUi(page, action('pen'));
  ui = await inspect(page);
  s = await state(page);
  check(
    '조작 모드에서 도구 버튼을 누르면 그 도구로 그리기 (고정은 그대로)',
    ui.tool === 'pen' && attr(ui.find(action('pen')), 'data-locked') === lockedBefore && s.pens === 3,
    `${ui.tool} ${lockedBefore} ${JSON.stringify(s)}`,
  );
  await page.mouse.click(600, 500, { button: 'middle' });

  // 닫기 버튼: 선은 남기고 끄기 → 페이지를 다시 쓸 수 있다
  await clickUi(page, action('close'));
  s = await state(page);
  check('닫기 버튼으로 도구 막대가 사라진다', !s.visible);
  check('닫기로 끈 뒤에도 그린 선은 남는다', s.pens === 3 && s.marks === 1, JSON.stringify(s));
  await page.click('#counter');
  check('끈 뒤에는 페이지를 클릭할 수 있다', (await page.textContent('#counter')) === '2');
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible);
  check('다시 누르면 이어서 그린다', s.visible && s.pens === 3, JSON.stringify(s));
  check('조작 모드에서 닫았어도 다시 켜면 그리기부터', s.tool === 'pen', JSON.stringify(s));
  await clickIcon(page);
  s = await waitFor(page, (x) => !x.visible);
  check('그리기 중 한 번 더 누르면 끝난다', !s.visible);

  // 마지막 도구·색 기억 (새로고침 뒤)
  await page.reload();
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  const blue = (await inspect(page)).color;
  check('새로고침 뒤 마지막 도구·색이 그대로 (펜·파랑)', s.tool === 'pen' && blue === 'blue', `${s.tool}/${blue}`);
  check('새로고침하면 그린 선은 사라진다 (저장하지 않음)', s.pens === 0 && s.marks === 0);

  // ── 어두운 페이지 ────────────────────────────────────────────
  await page.goto(`${BASE}/dark.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool && !!x.blend);
  check('어두운 페이지: 도구 막대도 어두운 색', (await inspect(page)).barDark);
  check('shadow root 가 닫혀 있다 (페이지·다른 확장이 선 색을 못 바꾼다)', await page.evaluate(() =>
    [...document.querySelectorAll('inkline-ink, inkline-ui')].every((h) => h.shadowRoot === null)));
  await page.keyboard.press('2');
  const dl = await lineOf(page, 'p1');
  await drag(page, { x: dl.left + 4, y: dl.mid }, { x: dl.left + 300, y: dl.mid }, { shift: true });
  s = await state(page);
  check('어두운 페이지: 형광펜은 밝게(lighten) 섞는 층', s.marks === 1 && s.darkMarks === 1, JSON.stringify(s));
  await page.keyboard.press('1');
  await page.keyboard.press('t'); // 5번째 색 (흰색)
  check('T 키로 5번째 색 (흰색)', (await inspect(page)).color === 'white', (await inspect(page)).color);
  await drag(page, { x: 60, y: 260 }, { x: 320, y: 260 });
  img = await shot(page, 'dark-1');
  brightest = null;
  let tinted = null;
  for (let x = dl.left + 20; x < dl.left + 280; x += 2) {
    const c = img.at(x, dl.mid);
    if (!brightest || lum(c) > lum(brightest)) brightest = c;
    if (!tinted || lum(c) < lum(tinted)) tinted = c;
  }
  check('어두운 페이지: 형광펜 바탕이 어두운 노랑', tinted.r > 80 && tinted.r < 160 && tinted.b < 70 && tinted.r > tinted.b + 40, fmt(tinted));
  check('어두운 페이지: 형광펜 아래 글자가 밝게 보인다', lum(brightest) > 0.6, fmt(brightest));
  // 반투명으로 덮던 때는 글자가 노랗게 물들었다. 밝게 섞으면 글자 색(#e6e6e6)이 그대로 남는다
  check('어두운 페이지: 형광펜 아래 글자 색이 바뀌지 않는다', near(brightest, '#e6e6e6', 10), fmt(brightest));
  check('어두운 페이지: 흰색 펜', near(img.at(190, 260), '#ffffff', 20), fmt(img.at(190, 260)));
  await page.keyboard.press('r');
  const inkDot = (await inspect(page)).find(swatch('ink'));
  check('어두운 페이지: 검정은 검정 그대로 (흰색과 따로)', attr(inkDot, 'style')?.includes('#1f2328'), attr(inkDot, 'style'));
  await page.keyboard.press('q');
  check('Q 키로 1번째 색', (await inspect(page)).color === 'red', (await inspect(page)).color);
  check('어두운 페이지: 형광펜 선은 짙은 노랑', attr((await inspect(page)).marks[0], 'stroke') === '#5c4c00', attr((await inspect(page)).marks[0], 'stroke'));
  // 끈 사이 페이지가 밝아지면(사이트 테마 전환·다크 모드 끄기) 다시 켤 때 남은 선도 밝은 페이지 색으로 (짙은 색을 곱하면 글자를 가린다)
  await clickUi(page, action('close'));
  await waitFor(page, (x) => !x.visible);
  await page.evaluate(() => {
    for (const el of [document.documentElement, document.body]) el.style.cssText = 'background:#ffffff;color:#1f2328';
  });
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible);
  const relit = attr((await inspect(page)).marks[0], 'stroke');
  check('밝아진 뒤 다시 켜면 남은 형광펜도 밝은 색 + 곱하기 층', s.marks === 1 && s.darkMarks === 0 && relit === '#ffe14d', `${JSON.stringify(s)} ${relit}`);

  // Esc 두 번: 모두 지우고 → 끄기
  await page.keyboard.press('Escape');
  s = await state(page);
  check('Esc 1번: 모두 지우기', s.visible && s.pens === 0 && s.marks === 0, JSON.stringify(s));
  await page.keyboard.press('Escape');
  s = await state(page);
  check('Esc 2번: 지울 선이 없으면 끈다', !s.visible, JSON.stringify(s));

  // ── 필터 방식 다크 모드로 뒤집힌 페이지 ───────────────────────
  // 선·막대는 최상위 층이라 html filter 를 받지 않는다: 화면에 보이는 대로(검은 바탕) 어두운 페이지처럼 칠해야 한다
  await page.goto(`${BASE}/inverted.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  check('뒤집힌 페이지: 도구 막대도 어두운 색', (await inspect(page)).barDark);
  await page.keyboard.press('2');
  const il = await lineOf(page, 'p1');
  await drag(page, { x: il.left + 4, y: il.mid }, { x: il.left + 300, y: il.mid }, { shift: true });
  s = await state(page);
  check('뒤집힌 페이지: 어두운 바탕으로 본다 (형광펜 밝게)', s.darkMarks === 1, JSON.stringify(s));
  await page.keyboard.press('1');
  await page.keyboard.press('q');
  await drag(page, { x: 60, y: 260 }, { x: 320, y: 260 });
  img = await shot(page, 'inverted-1');
  check('뒤집힌 페이지: 바탕이 검게 보인다 (필터 적용 확인)', near(img.at(190, 300), '#000000', 10), fmt(img.at(190, 300)));
  check('뒤집힌 페이지: 빨강 펜이 빨강으로 보인다 (청록 아님)', near(img.at(190, 260), '#ff6b70', 30), fmt(img.at(190, 260)));
  tinted = null;
  for (let x = il.left + 20; x < il.left + 280; x += 2) {
    const c = img.at(x, il.mid);
    if (!tinted || lum(c) < lum(tinted)) tinted = c;
  }
  check('뒤집힌 페이지: 형광펜 바탕이 어두운 노랑 (파랑 아님)', tinted.r > 80 && tinted.r < 160 && tinted.b < 70 && tinted.r > tinted.b + 40, fmt(tinted));
  await clickUi(page, action('close'));
  await waitFor(page, (x) => !x.visible);
  img = await shot(page, 'inverted-2-closed');
  check('뒤집힌 페이지: 끈 뒤에도 선 색이 그대로', near(img.at(190, 260), '#ff6b70', 30), fmt(img.at(190, 260)));

  // ── 어두운 페이지 속 밝은 이미지 (첨부 미리보기 창) ──────────────
  // 페이지는 어둡게 보지만 형광펜은 획이 지나간 바탕의 다수결로 정한다: 흰 이미지 위는 곱하기, 어두운 바탕 위는 밝게.
  // 이미지 왼쪽에 검은 배지가 있고 획은 그 위에서 시작한다: 시작점만 보면 어두운 방식이 되어 흰 바탕에서 사라진다.
  // 같은 출처 이미지는 캔버스로 둘레 픽셀을 읽고, 다른 출처 이미지는 화면을 찍어 줄인 밝기 격자로 본다
  await page.goto(`${BASE}/mixed.html`);
  await page.waitForFunction(() => [...document.images].every((i) => i.complete && i.naturalWidth));
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  check('밝은 이미지가 있는 어두운 페이지: 페이지는 어둡게 본다 (막대 어두운 색)', (await inspect(page)).barDark);
  await page.keyboard.press('2');
  await page.keyboard.press('q');
  await page.mouse.move(40, 180);
  await page.mouse.down();
  await page.mouse.move(44, 180);
  s = await state(page);
  check('검은 배지 위에서 시작: 처음에는 어두운 바탕 방식', s.marks === 1 && s.darkMarks === 1, JSON.stringify(s));
  for (let x = 60; x <= 300; x += 12) await page.mouse.move(x, 180);
  s = await state(page);
  check('끄는 동안 흰 바탕이 많아지면 떼기 전에 곱하기 층으로 바뀐다', s.marks === 1 && s.darkMarks === 0, JSON.stringify(s));
  await page.mouse.up();
  s = await state(page);
  const sameMark = (await inspect(page)).marks[0];
  check('같은 출처 흰 이미지 위 형광펜: 곱하기 층, 밝은 노랑', s.marks === 1 && s.darkMarks === 0 && attr(sameMark, 'stroke') === '#ffe14d', `${JSON.stringify(s)} ${attr(sameMark, 'stroke')}`);
  await drag(page, { x: 420, y: 450 }, { x: 700, y: 450 }, { shift: true });
  s = await state(page);
  check('같은 페이지의 어두운 바탕 위 형광펜: 밝게 층', s.marks === 2 && s.darkMarks === 1, JSON.stringify(s));
  await drag(page, { x: 40, y: 360 }, { x: 300, y: 360 }, { shift: true });
  s = await waitFor(page, (x) => x.marks === 3 && x.darkMarks === 1);
  check('다른 출처 흰 이미지 위 형광펜: 화면을 찍어 보고 곱하기 층으로', s.marks === 3 && s.darkMarks === 1, JSON.stringify(s));
  await page.mouse.move(600, 600);
  await page.waitForTimeout(100);
  img = await shot(page, 'mixed-1-highlight');
  check('흰 이미지 위 형광펜이 노랗게 보인다 (같은 출처)', near(img.at(170, 180), '#ffe14d', 30), fmt(img.at(170, 180)));
  check('흰 이미지 위 형광펜이 노랗게 보인다 (다른 출처)', near(img.at(170, 360), '#ffe14d', 30), fmt(img.at(170, 360)));
  check('검은 배지 위는 검게 남는다 (곱하기, 진짜 형광펜처럼)', near(img.at(50, 180), '#000000', 10), fmt(img.at(50, 180)));
  // 밝게 섞기: 채널마다 밝은 쪽 = max(#5c4c00, 바탕 #22272e) = #5c4c2e
  check('어두운 바탕 위 형광펜은 어두운 노랑', near(img.at(560, 450), '#5c4c2e', 12), fmt(img.at(560, 450)));

  // 포커스를 가두는 미리보기 창 위에서 글: 입력란으로 간 포커스를 페이지가 알아채지 못해 되가져가지 않는다
  await page.keyboard.press('Escape'); // 선 모두 지우기
  await page.evaluate(() => window.openTrap());
  await page.keyboard.press('7');
  await page.mouse.click(500, 500);
  await page.keyboard.type('abc 가나다');
  await page.keyboard.press('Enter');
  const trapText = (await inspect(page)).texts;
  const trapped = await page.evaluate(() => window.trapped);
  check('포커스를 가두는 창 위에서도 친 글자가 모두 남는다', trapText.length === 1 && trapText[0].lines.join('|') === 'abc 가나다', JSON.stringify(trapText.map((x) => x.lines)));
  check('글을 쓰는 동안 페이지가 포커스 이동을 모른다 (되가져가지 않음)', trapped === 0, `trapped=${trapped}`);
  await page.keyboard.press('Escape');
  await clickUi(page, action('close'));
  await waitFor(page, (x) => !x.visible);

  // ── 모달 대화상자·전체 화면 ────────────────────────────────────
  // overlay.html 은 열리자마자 모달(쿠키 배너)을 띄운다. 모달 밖은 inert 라 그냥 올라가면 눌리지 않는다
  const cookieOpen = () => page.evaluate(() => document.getElementById('cookie').open);
  await page.goto(`${BASE}/overlay.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  await clickUi(page, action('highlighter'));
  s = await state(page);
  check('모달이 열린 페이지: 도구 막대 버튼이 눌린다', s.tool === 'highlighter', s.tool);
  await page.keyboard.press('1');
  const cb = await page.evaluate(() => document.getElementById('cookie').getBoundingClientRect().toJSON());
  const cy = cb.top + cb.height - 30;
  await drag(page, { x: 60, y: cy }, { x: cb.left + 200, y: cy });
  s = await state(page);
  img = await shot(page, 'overlay-1-modal');
  check('모달이 열린 페이지: 선이 그어진다', s.pens === 1, `pens=${s.pens}`);
  check('모달 배경 위에 선이 보인다', near(img.at(190, cy), '#e5484d'), fmt(img.at(190, cy)));
  check('모달 대화상자 위에도 선이 보인다', near(img.at(cb.left + 100, cy), '#e5484d'), fmt(img.at(cb.left + 100, cy)));
  await page.keyboard.press('Escape');
  s = await state(page);
  check('모달 위에서 Esc 1번: 선만 지우고 대화상자는 그대로', s.visible && s.pens === 0 && (await cookieOpen()), JSON.stringify(s));
  await page.keyboard.press('Escape');
  s = await state(page);
  check('Esc 2번: 그리기를 끄고 대화상자는 그대로', !s.visible && (await cookieOpen()), JSON.stringify(s));
  await page.keyboard.press('Escape');
  check('끈 뒤 Esc 는 페이지 대화상자를 닫는다', !(await cookieOpen()));

  // 켜 있는 동안 모달이 열려도(toggle 이벤트) 다시 그 위로 올라간다
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  await page.evaluate(() => document.getElementById('cookie').showModal());
  await page.waitForTimeout(150);
  await clickUi(page, action('eraser'));
  s = await state(page);
  check('켜 있는 동안 열린 모달 위에서도 막대가 눌린다', s.tool === 'eraser', s.tool);
  await page.keyboard.press('1');
  await page.evaluate(() => document.getElementById('cookie').close());

  // 다시 올리지 못하는 모달(페이지 shadow root 안: toggle 이 문서까지 오지 않는다)이 덮으면 Esc 는 그 모달 몫
  await drag(page, { x: 60, y: 200 }, { x: 320, y: 200 });
  await page.evaluate(() => openShadowDialog());
  await page.waitForTimeout(100);
  await page.keyboard.press('Escape');
  const shadowOpen = await page.evaluate(() => shadowDialog.open);
  s = await state(page);
  check('덮은 모달이 있으면 Esc 를 가로채지 않는다 (모달이 닫히고 선은 그대로)', !shadowOpen && s.visible && s.pens === 1, `open=${shadowOpen} ${JSON.stringify(s)}`);

  // 전체 화면 요소 위에도 막대·선이 올라온다
  await page.evaluate(() => document.getElementById('slide').requestFullscreen());
  await page.waitForTimeout(300);
  await clickUi(page, action('highlighter'));
  s = await state(page);
  check('전체 화면에서도 막대가 눌린다', s.tool === 'highlighter', s.tool);
  await page.keyboard.press('1');
  await drag(page, { x: 60, y: 300 }, { x: 320, y: 300 });
  img = await shot(page, 'overlay-2-fullscreen');
  const fsOn = await page.evaluate(() => document.fullscreenElement?.id);
  check('전체 화면 요소 위에 선이 보인다', fsOn === 'slide' && near(img.at(190, 300), '#e5484d'), `${fsOn} ${fmt(img.at(190, 300))}`);
  await page.evaluate(() => document.exitFullscreen());
  await page.waitForTimeout(200);
  await clickUi(page, action('close'));

  // ── SPA 주소 바뀜 ─────────────────────────────────────────────
  // 같은 문서에서 주소만 바뀌면(history.pushState) 옛 화면 좌표의 선을 지운다. # 만 바뀐 것은 그대로
  await page.goto(`${BASE}/light.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  await drag(page, { x: 60, y: 200 }, { x: 320, y: 200 });
  await page.evaluate(() => history.pushState(null, '', '#part2'));
  await page.waitForTimeout(100);
  s = await state(page);
  check('SPA: # 만 바뀌면 선은 그대로', s.pens === 1, `pens=${s.pens}`);
  await page.evaluate(() => history.pushState(null, '', '/light.html?route=2'));
  await page.waitForTimeout(100);
  s = await state(page);
  check('SPA: 다른 주소로 가면 선을 지운다', s.visible && s.pens === 0, JSON.stringify(s));
  await page.keyboard.press('Control+z');
  s = await state(page);
  check('SPA: 지운 선은 Ctrl+Z 로 돌아온다', s.pens === 1, `pens=${s.pens}`);
  await clickUi(page, action('close'));
  await page.evaluate(() => history.pushState(null, '', '/light.html?route=3'));
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool && x.pens === 0);
  check('SPA: 꺼 둔 사이 주소가 바뀌었으면 켤 때 지운다', s.pens === 0, `pens=${s.pens}`);
  await clickUi(page, action('close'));

  // ── 도형 ─────────────────────────────────────────────────────
  // 4·5·6 = 사각형·원·화살표. 펜 색으로 펜 층에 테두리만 그린다 (안쪽 바탕·글자는 그대로)
  await page.goto(`${BASE}/light.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  const rectTitle = attr((await inspect(page)).find(action('rect')), 'title');
  check('사각형 버튼에 마우스를 올리면 키 설명이 보인다', rectTitle?.startsWith('사각형 · 도구 변경 (4)'), rectTitle);
  await page.keyboard.press('4');
  await page.keyboard.press('w');
  let sh = await inspect(page);
  check('4 키로 사각형, 색 키(W)는 도구를 그대로 두고 색만 바꾼다', sh.tool === 'rect' && sh.color === 'blue', `${sh.tool}/${sh.color}`);
  await page.keyboard.press('q');
  await page.mouse.click(200, 300);
  s = await state(page);
  check('도형 도구로 누르기만 하면 아무것도 생기지 않는다', s.pens === 0, `pens=${s.pens}`);
  const lastD = async () => {
    const p = (await inspect(page)).pens;
    return attr(p[p.length - 1], 'd');
  };
  await drag(page, { x: 60, y: 160 }, { x: 320, y: 260 });
  s = await state(page);
  const rectD = await lastD();
  check('사각형: 끈 상자대로 그려진다', s.pens === 1 && rectD === 'M60 160L320 160L320 260L60 260Z', rectD);
  await drag(page, { x: 60, y: 300 }, { x: 160, y: 340 }, { shift: true });
  check('Shift 를 누르고 끌면 정사각형', (await lastD()) === 'M60 300L160 300L160 400L60 400Z', await lastD());
  // 사각형 버튼을 한 번 더 누르면 정사각형 고정, 4 키로 다시 누르면 풀린다
  const lockedOf = async (name) => attr((await inspect(page)).find(action(name)), 'data-locked');
  await clickUi(page, action('rect'));
  check('사각형을 한 번 더 누르면 정사각형 고정', (await lockedOf('rect')) === 'true' && (await lockedOf('pen')) === 'false', await lockedOf('rect'));
  await drag(page, { x: 400, y: 300 }, { x: 500, y: 340 });
  check('정사각형 고정이면 Shift 없이 끌어도 정사각형', (await lastD()) === 'M400 300L500 300L500 400L400 400Z', await lastD());
  await page.keyboard.press('Control+z');
  await page.keyboard.press('4');
  check('4 키로 다시 누르면 풀린다', (await lockedOf('rect')) === 'false', await lockedOf('rect'));
  await clickUi(page, action('ellipse'));
  await drag(page, { x: 60, y: 440 }, { x: 320, y: 540 });
  const ellD = await lastD();
  check('원 버튼으로 바꿔 끌면 상자에 내접하는 타원', ellD === 'M60 490A130 50 0 1 0 320 490A130 50 0 1 0 60 490Z', ellD);
  await page.keyboard.press('6');
  await drag(page, { x: 40, y: 600 }, { x: 340, y: 680 });
  const arrD = await lastD();
  check('6 키로 화살표: 몸통과 열린 화살촉', /^M40 600L340 680M[\d.]+ [\d.]+L340 680L[\d.]+ [\d.]+$/.test(arrD), arrD);
  img = await shot(page, 'shapes-1');
  const red = (x, y) => near(img.at(x, y), '#e5484d');
  check('사각형 테두리는 빨강, 안쪽은 그대로 흰색', red(190, 160) && red(60, 210) && near(img.at(190, 210), '#ffffff', 6),
    `${fmt(img.at(190, 160))} ${fmt(img.at(60, 210))} ${fmt(img.at(190, 210))}`);
  check('타원 테두리는 빨강, 가운데는 흰색', red(60, 490) && red(320, 490) && near(img.at(190, 490), '#ffffff', 6),
    `${fmt(img.at(60, 490))} ${fmt(img.at(320, 490))} ${fmt(img.at(190, 490))}`);
  check('화살표 몸통이 빨강', red(190, 640), fmt(img.at(190, 640)));
  // 지우개는 테두리에 닿은 도형만 지운다
  await page.keyboard.press('3');
  await drag(page, { x: 150, y: 200 }, { x: 230, y: 220 }, { steps: 4 });
  s = await state(page);
  check('지우개로 사각형 안쪽을 문지르면 지우지 않는다', s.pens === 4, `pens=${s.pens}`);
  await drag(page, { x: 310, y: 210 }, { x: 330, y: 210 }, { steps: 4 });
  s = await state(page);
  const gone = !(await inspect(page)).pens.some((n) => attr(n, 'd') === rectD);
  check('지우개가 테두리에 닿으면 그 도형만 지운다', s.pens === 3 && gone, `pens=${s.pens}`);
  await page.keyboard.press('Control+z');
  s = await state(page);
  check('지운 도형도 Ctrl+Z 로 돌아온다', s.pens === 4, `pens=${s.pens}`);
  await page.keyboard.press('Control+z');
  s = await state(page);
  const arrowGone = !(await inspect(page)).pens.some((n) => attr(n, 'd') === arrD);
  check('그린 도형도 Ctrl+Z 로 하나씩 되돌린다 (마지막 화살표부터)', s.pens === 3 && arrowGone, `pens=${s.pens}`);
  await page.keyboard.press('1');
  await clickUi(page, action('close'));

  // ── 글 ──────────────────────────────────────────────────────
  // 7 = 텍스트. 누른 곳에 입력란, Enter 로 끝내기·Shift+Enter 줄바꿈. 쓰는 동안 키는 입력란 몫
  await page.goto(`${BASE}/light.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  const textTitle = attr((await inspect(page)).find(action('text')), 'title');
  check('텍스트 버튼에 마우스를 올리면 키 설명이 보인다', textTitle?.startsWith('텍스트 · 도구 변경 (7)'), textTitle);
  await page.keyboard.press('7');
  check('7 키로 텍스트', (await state(page)).tool === 'text', (await state(page)).tool);
  await page.mouse.click(60, 200);
  await page.keyboard.press('Enter');
  check('아무것도 안 쓰고 Enter 면 글이 생기지 않는다', (await inspect(page)).texts.length === 0);
  await page.mouse.click(60, 200);
  const keysBefore = await page.evaluate(() => pageKeys);
  await page.keyboard.type('메모 123 qwer');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('둘째 줄');
  const keysAfter = await page.evaluate(() => pageKeys);
  let tx = await inspect(page);
  check('쓰는 동안 숫자·Q~T 는 글자로 들어간다 (도구·색 그대로)', tx.tool === 'text' && tx.color === 'red' && tx.texts.length === 0, `${tx.tool}/${tx.color}`);
  check('쓰는 동안 키가 페이지로 새지 않는다 (페이지 단축키 보호)', keysAfter === keysBefore, `${keysBefore} → ${keysAfter}`);
  img = await shot(page, 'text-1-editing');
  await page.keyboard.press('Enter');
  tx = await inspect(page);
  check('Enter 로 끝내면 두 줄 글이 남는다', tx.texts.length === 1 && tx.texts[0].lines.join('|') === '메모 123 qwer|둘째 줄', JSON.stringify(tx.texts.map((x) => x.lines)));
  check('글은 펜 색 (빨강)', attr(tx.texts[0].node, 'fill') === '#e5484d', attr(tx.texts[0].node, 'fill'));
  img = await shot(page, 'text-2-done');
  let redPx = 0;
  for (let x = 60; x < 220; x += 1) for (let y = 188; y < 238; y += 2) if (near(img.at(x, y), '#e5484d', 50)) redPx++;
  check('누른 자리에 빨간 글자가 보인다', redPx > 40, `빨간 픽셀 ${redPx}`);
  // 쓰는 중에 다른 곳을 누르면 끝내기만 한다 (새 입력란을 열지 않는다)
  await page.mouse.click(60, 400);
  await page.keyboard.type('abc');
  await page.mouse.click(60, 500);
  await page.keyboard.press('1');
  tx = await inspect(page);
  check('쓰는 중 다른 곳을 누르면 글을 남기고 입력란을 닫는다', tx.texts.length === 2 && tx.tool === 'pen', `texts=${tx.texts.length} tool=${tx.tool}`);
  // Esc 도 쓴 글을 남기고 끝낸다 (막대는 그대로)
  await page.keyboard.press('7');
  await page.mouse.click(60, 600);
  await page.keyboard.type('esc');
  await page.keyboard.press('Escape');
  s = await state(page);
  tx = await inspect(page);
  check('쓰는 중 Esc 는 글을 남기고 끝낸다 (모두 지우기 아님)', s.visible && tx.texts.length === 3, `texts=${tx.texts.length}`);
  await page.mouse.click(60, 650);
  await page.keyboard.type('x');
  await clickUi(page, action('undo'));
  await page.keyboard.press('1');
  tx = await inspect(page);
  check('쓰는 중 되돌리기 버튼은 쓰던 글만 버린다', tx.texts.length === 3 && tx.tool === 'pen', `texts=${tx.texts.length} tool=${tx.tool}`);
  // 지우개: 글 상자 안을 지나가면 지운다, Ctrl+Z 로 돌아온다
  await page.keyboard.press('3');
  await drag(page, { x: 100, y: 205 }, { x: 110, y: 215 }, { steps: 2 });
  tx = await inspect(page);
  const firstGone = !tx.texts.some((x) => x.lines[0] === '메모 123 qwer');
  check('지우개가 글 상자에 닿으면 그 글을 지운다', tx.texts.length === 2 && firstGone, `texts=${tx.texts.length}`);
  await page.keyboard.press('Control+z');
  check('지운 글도 Ctrl+Z 로 돌아온다', (await inspect(page)).texts.length === 3);
  await page.keyboard.press('Escape');
  check('Esc 로 모두 지우면 글도 지운다', (await inspect(page)).texts.length === 0);
  await page.keyboard.press('1');
  await clickUi(page, action('close'));

  // ── 손 (옮기기) ──────────────────────────────────────────────
  // 8 = 손. 누른 곳의 맨 위 항목 하나를 끌어 옮긴다 (도형은 테두리, 글은 상자 안). Shift 면 가로·세로 한 방향만. Ctrl+Z 로 제자리
  await page.goto(`${BASE}/light.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  const handTitle = attr((await inspect(page)).find(action('hand')), 'title');
  check('손 버튼에 마우스를 올리면 키 설명이 보인다', handTitle?.startsWith('손 · 도구 변경 (8)'), handTitle);
  await page.keyboard.press('q');
  await page.keyboard.press('4');
  await drag(page, { x: 60, y: 160 }, { x: 320, y: 260 });
  await page.keyboard.press('7');
  await page.mouse.click(420, 200);
  await page.keyboard.type('옮길 글');
  await page.keyboard.press('Enter');
  await page.keyboard.press('1');
  await drag(page, { x: 60, y: 420 }, { x: 320, y: 420 }, { shift: true });
  await page.keyboard.press('8');
  let hd = await inspect(page);
  check(
    '8 키로 손, 색 목록과 크기 − + 는 흐리게 (고른 것이 없으면 바꿀 크기가 없다)',
    hd.tool === 'hand' && hasClass(hd.find((n) => hasClass(n, 'drop') && (n.children ?? []).some(action('color'))), 'dim') &&
      hasClass(hd.find(action('size')), 'dim') && attr(hd.find(action('size-up')), 'disabled') != null,
    hd.tool,
  );
  const surfaceCursor = async () => (await computed(page, (await inspect(page)).find((n) => hasClass(n, 'surface')), 'cursor'))[0];
  await page.mouse.move(700, 600);
  const idleCursor = await surfaceCursor();
  await page.mouse.move(190, 161);
  const overCursor = await surfaceCursor();
  check('손: 빈 곳은 기본 커서, 집을 수 있는 것 위에서는 grab', idleCursor === 'default' && overCursor === 'grab', `${idleCursor} / ${overCursor}`);
  const rectNode = () => inspect(page).then((x) => x.pens.find((n) => attr(n, 'd')?.startsWith('M60 160')));
  const rectD0 = attr(await rectNode(), 'd');
  await drag(page, { x: 190, y: 160 }, { x: 290, y: 210 });
  let rn = await rectNode();
  check('손: 사각형 테두리를 끌면 끈 만큼 옮겨진다 (모양 그대로)', attr(rn, 'transform') === 'translate(100 50)' && attr(rn, 'd') === rectD0, `${attr(rn, 'transform')} ${attr(rn, 'd')}`);
  img = await shot(page, 'hand-1-moved');
  check('손: 옮긴 자리에 빨간 테두리, 옛 자리는 흰색', near(img.at(290, 210), '#e5484d') && near(img.at(190, 160), '#ffffff', 6), `${fmt(img.at(290, 210))} / ${fmt(img.at(190, 160))}`);
  s = await state(page);
  check('손: 옮겨도 선 수는 그대로', s.pens === 2 && (await inspect(page)).texts.length === 1, `pens=${s.pens}`);
  await drag(page, { x: 290, y: 260 }, { x: 340, y: 300 }); // 옮긴 사각형 안쪽 (테두리 아님)
  await drag(page, { x: 700, y: 600 }, { x: 760, y: 650 }); // 빈 곳
  rn = await rectNode();
  check('손: 도형 안쪽·빈 곳을 끌면 아무것도 옮기지 않는다', attr(rn, 'transform') === 'translate(100 50)', attr(rn, 'transform'));
  await drag(page, { x: 440, y: 200 }, { x: 452, y: 300 }, { shift: true, wobble: 6 });
  hd = await inspect(page);
  check('손: 글 상자 안을 Shift 로 끌면 세로로만 옮겨진다', attr(hd.texts[0].node, 'transform') === 'translate(0 100)', attr(hd.texts[0].node, 'transform'));
  img = await shot(page, 'hand-2-text');
  let movedRed = 0;
  for (let x = 420; x < 520; x += 1) for (let y = 290; y < 312; y += 2) if (near(img.at(x, y), '#e5484d', 50)) movedRed++;
  check('손: 옮긴 글이 새 자리에 보인다', movedRed > 20, `빨간 픽셀 ${movedRed}`);
  await page.keyboard.press('Control+z');
  hd = await inspect(page);
  check('손: Ctrl+Z 로 마지막에 옮긴 글이 제자리로', attr(hd.texts[0].node, 'transform') == null && attr(await rectNode(), 'transform') === 'translate(100 50)', attr(hd.texts[0].node, 'transform'));
  await page.keyboard.press('Control+z');
  check('손: 한 번 더 Ctrl+Z 면 사각형도 제자리로', attr(await rectNode(), 'transform') == null, attr(await rectNode(), 'transform'));
  // 옮긴 뒤에는 새 자리에서 지우개가 닿는다 (판정 좌표도 함께 옮긴다)
  await drag(page, { x: 190, y: 420 }, { x: 190, y: 520 });
  await page.keyboard.press('3');
  await drag(page, { x: 150, y: 400 }, { x: 230, y: 440 }, { steps: 4 });
  s = await state(page);
  check('손: 옛 자리를 지우개로 문질러도 옮긴 선은 남는다', s.pens === 2, `pens=${s.pens}`);
  await drag(page, { x: 150, y: 500 }, { x: 230, y: 540 }, { steps: 4 });
  s = await state(page);
  check('손: 옮긴 자리를 지우개로 문지르면 지워진다', s.pens === 1, `pens=${s.pens}`);
  await page.keyboard.press('Control+z');
  await page.keyboard.press('8');
  // 겹치면 맨 위(나중에 놓은 것)를 집고, 옮긴 것은 맨 위로 올라온다
  await page.keyboard.press('1');
  await drag(page, { x: 60, y: 600 }, { x: 320, y: 600 }, { shift: true });
  await drag(page, { x: 60, y: 602 }, { x: 320, y: 602 }, { shift: true });
  await page.keyboard.press('8');
  const lineAt = (y) => inspect(page).then((x) => x.pens.find((n) => attr(n, 'd')?.startsWith(`M60 ${y}`)));
  await drag(page, { x: 190, y: 601 }, { x: 190, y: 661 });
  check('손: 겹친 선은 나중에 그은 것을 집는다', attr(await lineAt(602), 'transform') === 'translate(0 60)' && attr(await lineAt(600), 'transform') == null,
    `${attr(await lineAt(602), 'transform')} / ${attr(await lineAt(600), 'transform')}`);
  await page.keyboard.press('Escape');
  s = await state(page);
  check('손: 고른 것이 있으면 Esc 1번은 고르기만 푼다', s.pens === 4 && (await inspect(page)).texts.length === 1, `pens=${s.pens}`);
  await page.keyboard.press('Escape');
  check('손: Esc 2번이면 모두 지우기', (await state(page)).pens === 0 && (await inspect(page)).texts.length === 0);
  await page.keyboard.press('1');
  await clickUi(page, action('close'));

  // ── 손: 도형 크기 조절 ───────────────────────────────────────
  // 손으로 도형을 누르면 골라지고 손잡이가 보인다 (사각형·원 네 모서리, 화살표 양 끝). 손잡이를 끌면 크기가 바뀐다
  await page.goto(`${BASE}/light.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  await page.keyboard.press('q');
  await page.keyboard.press('4');
  await drag(page, { x: 60, y: 160 }, { x: 320, y: 260 });
  await page.keyboard.press('8');
  const handleCount = async () => (await inspect(page)).handles.length;
  check('크기: 고르기 전에는 손잡이가 없다', (await handleCount()) === 0);
  await page.mouse.click(190, 160);
  let rz = await inspect(page);
  check('크기: 사각형을 누르면 네 모서리 손잡이 (선 수에는 섞이지 않는다)', rz.handles.length === 4 && rz.pens.length === 1, `handles=${rz.handles.length} pens=${rz.pens.length}`);
  img = await shot(page, 'resize-1-selected');
  const firstD = () => inspect(page).then((x) => attr(x.pens[0], 'd'));
  await page.mouse.move(320, 260);
  check('크기: 손잡이 위에서는 크기 조절 커서', (await surfaceCursor()) === 'nwse-resize', await surfaceCursor());
  await drag(page, { x: 320, y: 260 }, { x: 420, y: 330 });
  check('크기: 오른쪽 아래 손잡이를 끌면 왼쪽 위는 그대로 커진다', (await firstD()) === 'M60 160L420 160L420 330L60 330Z', await firstD());
  img = await shot(page, 'resize-2-bigger');
  check('크기: 커진 테두리가 보인다', near(img.at(240, 330), '#e5484d') && near(img.at(420, 300), '#e5484d'), `${fmt(img.at(240, 330))} ${fmt(img.at(420, 300))}`);
  await drag(page, { x: 60, y: 160 }, { x: 300, y: 200 }, { shift: true });
  check('크기: Shift 로 끌면 정사각형 (맞은편 모서리 고정)', (await firstD()) === 'M420 330L290 330L290 200L420 200Z', await firstD());
  await page.keyboard.press('Control+z');
  check('크기: Ctrl+Z 로 바로 전 크기', (await firstD()) === 'M60 160L420 160L420 330L60 330Z', await firstD());
  await page.keyboard.press('Control+z');
  check('크기: 한 번 더 Ctrl+Z 면 처음 크기, 손잡이는 그대로', (await firstD()) === 'M60 160L320 160L320 260L60 260Z' && (await handleCount()) === 4, `${await firstD()} handles=${await handleCount()}`);
  // 옮긴 뒤에도 손잡이가 따라오고, 새 자리에서 크기를 바꾼다
  await drag(page, { x: 190, y: 160 }, { x: 190, y: 260 });
  await drag(page, { x: 320, y: 360 }, { x: 360, y: 380 });
  rz = await inspect(page);
  check('크기: 옮긴 도형도 새 자리 손잡이로 크기 조절', attr(rz.pens[0], 'd') === 'M60 260L360 260L360 380L60 380Z' && attr(rz.pens[0], 'transform') == null,
    `${attr(rz.pens[0], 'd')} ${attr(rz.pens[0], 'transform')}`);
  await page.keyboard.press('3');
  await drag(page, { x: 340, y: 370 }, { x: 380, y: 390 }, { steps: 4 });
  check('크기: 바뀐 크기대로 지우개가 닿는다 (다른 도구로 바꾸면 손잡이도 사라진다)', (await state(page)).pens === 0 && (await handleCount()) === 0, `pens=${(await state(page)).pens} handles=${await handleCount()}`);
  await page.keyboard.press('Control+z');
  // 화살표: 양 끝 손잡이
  await page.keyboard.press('6');
  await drag(page, { x: 60, y: 520 }, { x: 300, y: 520 });
  await page.keyboard.press('8');
  await page.mouse.click(180, 520);
  await page.keyboard.press('5');
  await drag(page, { x: 450, y: 420 }, { x: 650, y: 520 });
  await page.keyboard.press('8');
  await page.mouse.click(450, 470);
  const frames = (await inspect(page)).handles.length;
  img = await shot(page, 'resize-4-ellipse');
  check('크기: 원을 누르면 네 모서리 손잡이와 점선 상자 (닿는 곳에서도 테두리 색 그대로)', frames === 4 && img.at(478, 420).b > img.at(478, 420).r + 60 && near(img.at(550, 420), '#e5484d'),
    `handles=${frames} ${fmt(img.at(478, 420))} ${fmt(img.at(550, 420))}`);
  await page.mouse.click(180, 520);
  check('크기: 화살표를 누르면 양 끝 손잡이 둘', (await handleCount()) === 2, `handles=${await handleCount()}`);
  await drag(page, { x: 300, y: 520 }, { x: 300, y: 620 });
  const arrowD = attr((await inspect(page)).pens.at(-1), 'd');
  check('크기: 화살표 끝 손잡이를 끌면 꼬리는 그대로 끝만 옮겨진다', arrowD.startsWith('M60 520L300 620'), arrowD);
  await page.mouse.click(700, 650);
  check('크기: 빈 곳을 누르면 고르기를 푼다', (await handleCount()) === 0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('1');
  await clickUi(page, action('close'));

  // ── 손: 고른 것의 굵기·글자 크기 (− +·- + 키), 방향키로 옮기기 ─────
  // 손으로 선·글도 고른다 (둘레에 점선 상자). 고른 것이 있으면 막대 − +·- + 키가 그것의 크기를 1pt 씩 바꾸고,
  // 방향키는 1px(Shift 10px) 씩 옮긴다. 고른 것이 없으면 방향키는 페이지 스크롤
  await page.goto(`${BASE}/light.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  await page.keyboard.press('1');
  await page.keyboard.press('q');
  await drag(page, { x: 60, y: 200 }, { x: 320, y: 200 }, { shift: true });
  await page.keyboard.press('8');
  await page.mouse.click(190, 200);
  const frameCount = async () => (await inspect(page)).frames.length;
  const penWidth = async () => attr((await inspect(page)).pens[0], 'stroke-width');
  const penMove = async () => attr((await inspect(page)).pens[0], 'transform');
  check('굵기: 선을 누르면 둘레에 점선 상자 (손잡이는 없다)', (await frameCount()) === 1 && (await handleCount()) === 0, `frames=${await frameCount()} handles=${await handleCount()}`);
  check('굵기: 고르면 막대 크기가 고른 선의 굵기 (2pt), − + 가 켜진다', (await sizeText(page)) === '2pt' && attr((await inspect(page)).find(action('size-up')), 'disabled') == null, await sizeText(page));
  await page.keyboard.press('=');
  const w1 = await penWidth();
  await clickUi(page, action('size-up'));
  const w2 = await penWidth();
  await clickUi(page, action('size-down'));
  const w3 = await penWidth();
  check('굵기: + 키와 + 버튼은 1pt 굵게, − 버튼은 1pt 가늘게 (2 → 3 → 4 → 3pt = 4·5.33·4px)', `${w1},${w2},${w3}` === '4,5.33,4' && (await sizeText(page)) === '3pt', `${w1},${w2},${w3} ${await sizeText(page)}`);
  await page.keyboard.press('Control+z');
  const u1 = await penWidth();
  await page.keyboard.press('Control+z');
  await page.keyboard.press('Control+z');
  check('굵기: 누를 때마다 Ctrl+Z 한 단위 (5.33 → … → 2.67)', u1 === '5.33' && (await penWidth()) === '2.67', `${u1} → ${await penWidth()}`);
  await holdUi(page, action('size-up'), 800);
  const held = Number(await penWidth());
  await page.keyboard.press('Control+z');
  check('굵기: + 버튼을 누르고 있으면 계속 굵어지고, Ctrl+Z 한 번에 누르기 전으로', held >= 8 && (await penWidth()) === '2.67', `${held} → ${await penWidth()}`);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  const m1 = await penMove();
  img = await shot(page, 'size-4-nudge');
  await page.keyboard.press('Control+z');
  const m2 = await penMove();
  check('옮기기: 방향키 1px, Shift+방향키 10px, Ctrl+Z 는 한 번 누른 만큼', m1 === 'translate(3 10)' && m2 === 'translate(3 0)', `${m1} → ${m2}`);
  await page.keyboard.press('ArrowUp');
  check('옮기기: ↑ 는 위로 옮길 뿐 굵기는 그대로', (await penMove()) === 'translate(3 -1)' && (await penWidth()) === '2.67', `${await penMove()} ${await penWidth()}`);
  await page.keyboard.press('7');
  await page.mouse.click(420, 300);
  await page.keyboard.type('크기 Size');
  await page.keyboard.press('Enter');
  await page.keyboard.press('8');
  await page.mouse.click(440, 300);
  const fontSize = async () => attr((await inspect(page)).texts[0].node, 'font-size');
  check('굵기: 글을 고르면 막대 크기가 글자 크기 (15pt)', (await sizeText(page)) === '15pt', await sizeText(page));
  await page.keyboard.press('=');
  const f1 = await fontSize();
  img = await shot(page, 'size-3-text-bigger');
  check('굵기: 고른 글은 + 로 글자 크기 1pt (15 → 16pt = 21.33px), 점선 상자도 따라 커진다', f1 === '21.33' && (await frameCount()) === 1, `${f1} frames=${await frameCount()}`);
  await clickUi(page, action('size-down'));
  await page.keyboard.press('-');
  check('굵기: − 버튼·- 키로 작게 (16 → 14pt = 18.67px)', (await fontSize()) === '18.67' && (await sizeText(page)) === '14pt', `${await fontSize()} ${await sizeText(page)}`);
  // 커진 글도 새 크기 기준으로 집는다 (상자를 새로 잰다)
  for (let i = 0; i < 27; i++) await page.keyboard.press('=');
  await page.mouse.click(700, 650);
  await page.mouse.click(600, 300);
  check('굵기: 커진 글은 넓어진 상자 안을 눌러도 집힌다', (await frameCount()) === 1 && (await fontSize()) === '54.67', `frames=${await frameCount()} ${await fontSize()}`);
  await page.keyboard.press('2');
  await drag(page, { x: 60, y: 480 }, { x: 320, y: 480 }, { shift: true });
  await page.keyboard.press('8');
  await page.mouse.click(190, 480);
  await page.keyboard.press('=');
  check('굵기: 형광펜도 1pt 굵게 (14 → 15pt = 20px)', attr((await inspect(page)).marks[0], 'stroke-width') === '20', attr((await inspect(page)).marks[0], 'stroke-width'));
  await page.keyboard.press('Escape');
  s = await state(page);
  check('굵기: 고른 것이 있을 때 Esc 는 고르기만 푼다 (선은 그대로, 크기는 다시 흐리게)', (await frameCount()) === 0 && s.pens === 1 && s.marks === 1 && hasClass((await inspect(page)).find(action('size')), 'dim'), `frames=${await frameCount()} ${JSON.stringify(s)}`);
  await page.mouse.move(700, 600);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(300);
  const keyY = await page.evaluate(() => scrollY);
  check('옮기기: 고른 것이 없으면 ↓ 는 페이지를 스크롤한다', keyY > 0 && (await penMove()) === 'translate(3 -1)', `scrollY=${keyY}`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('1');
  await clickUi(page, action('close'));

  // ── 색 목록·크기 ─────────────────────────────────────────────
  // 색은 드롭다운: 기본색(줄 끝에 Q~T), 고른 색, 맨 아래 색 고르기. 크기는 − 2pt + 와 - + 키 (1pt 씩), 도구 묶음마다 따로
  await page.goto(`${BASE}/light.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  await page.keyboard.press('1');
  await page.keyboard.press('q');
  check('색 목록은 닫혀 있다가 버튼을 누르면 열린다', !(await menuOpen(page, 'color')));
  await clickUi(page, action('color'));
  let cm = await inspect(page);
  const rows = cm.all((n) => hasClass(n, 'swatch'));
  const rowKeys = rows.map((r) => textOf((r.children ?? []).find((c) => c.localName === 'kbd'))).join(',');
  check(
    '색 목록: 펜 기본색 다섯 (검정·흰색 포함), 줄마다 키 Q~T',
    (await menuOpen(page, 'color')) && rows.map((r) => attr(r, 'data-color')).join(',') === 'red,blue,green,ink,white' && rowKeys === 'Q,W,E,R,T',
    `${rows.map((r) => attr(r, 'data-color'))} / ${rowKeys}`,
  );
  const menu = cm.find((n) => hasClass(n, 'menu') && (n.children ?? []).some(swatch('red')));
  const last = menu.children[menu.children.length - 1];
  check('색 목록 맨 아래는 색 고르기', hasClass(last, 'pick') && (last.children ?? []).some((c) => attr(c, 'type') === 'color'), attr(last, 'class'));
  img = await shot(page, 'menu-1-colors');
  await clickUi(page, swatch('white'));
  check('색을 고르면 목록이 닫힌다', !(await menuOpen(page, 'color')));
  await drag(page, { x: 60, y: 200 }, { x: 320, y: 200 });
  cm = await inspect(page);
  check('흰색 펜', attr(cm.pens[0], 'stroke') === '#ffffff', attr(cm.pens[0], 'stroke'));
  await clickUi(page, action('color'));
  await page.keyboard.press('Escape');
  s = await state(page);
  check('목록이 열려 있으면 Esc 는 닫기만 (선은 그대로)', !(await menuOpen(page, 'color')) && s.visible && s.pens === 1, JSON.stringify(s));
  await clickUi(page, action('color'));
  await page.mouse.click(600, 400);
  s = await state(page);
  check('목록이 열려 있을 때 페이지를 누르면 닫기만 (점이 찍히지 않는다)', !(await menuOpen(page, 'color')) && s.pens === 1, `pens=${s.pens}`);
  await clickUi(page, action('color'));
  await clickUi(page, action('size-up'));
  check('막대의 다른 버튼(+)을 누르면 열린 목록은 닫힌다', !(await menuOpen(page, 'color')) && (await sizeText(page)) === '3pt', await sizeText(page));
  await clickUi(page, action('size-down'));

  // 색 고르기
  await clickUi(page, action('color'));
  await choosePicked(page, '#FF8800');
  cm = await inspect(page);
  check('색 고르기로 고른 색이 지금 색이 되고 목록이 닫힌다', cm.color === 'custom' && !(await menuOpen(page, 'color')), cm.color);
  await drag(page, { x: 60, y: 240 }, { x: 320, y: 240 });
  cm = await inspect(page);
  check('고른 색으로 그린다', attr(cm.pens[1], 'stroke') === '#ff8800', attr(cm.pens[1], 'stroke'));
  await page.keyboard.press('q');
  await pickSwatch(page, 'custom');
  check('고른 색은 목록에 남아 다시 고를 수 있다', (await inspect(page)).color === 'custom', (await inspect(page)).color);
  await page.keyboard.press('2');
  cm = await inspect(page);
  check('형광펜 목록에는 펜의 고른 색이 없다 (묶음마다 따로)', !cm.find(swatch('custom')) && cm.color === 'yellow', cm.color);
  await page.keyboard.press('1');

  // 크기: − 2pt + 와 - + 키 (1pt 씩, 1pt = 4/3 px, + 는 = 키·숫자 키패드로도). [ ] 는 크기 키가 아니다
  await page.keyboard.press('q');
  const widthOf = async (kind) => {
    const list = (await inspect(page))[kind];
    return Number(attr(list[list.length - 1], 'stroke-width'));
  };
  await drag(page, { x: 60, y: 280 }, { x: 320, y: 280 });
  check('처음 펜 굵기는 2pt (2.67px)', (await widthOf('pens')) === 2.67 && (await sizeText(page)) === '2pt', `${await widthOf('pens')} ${await sizeText(page)}`);
  await page.keyboard.press('=');
  await drag(page, { x: 60, y: 310 }, { x: 320, y: 310 });
  check('= 키로 1pt 굵게 (3pt = 4px)', (await widthOf('pens')) === 4, String(await widthOf('pens')));
  await page.keyboard.press(']');
  await page.keyboard.press('[');
  await page.keyboard.press('[');
  check('[ ] 키는 크기를 바꾸지 않는다', (await sizeText(page)) === '3pt', await sizeText(page));
  cm = await inspect(page);
  const stepTitles = [attr(cm.find(action('size')), 'title'), attr(cm.find(action('size-down')), 'title'), attr(cm.find(action('size-up')), 'title')].join(' | ');
  check('크기는 − 3pt +, 버튼 설명에 - + 키', (await sizeText(page)) === '3pt' && stepTitles === '크기 · - 작게 · + 크게 | 작게 (-) | 크게 (+)', `${await sizeText(page)} ${stepTitles}`);
  img = await shot(page, 'menu-2-sizes');
  await holdUi(page, action('size-up'), 2500);
  await drag(page, { x: 60, y: 350 }, { x: 320, y: 350 });
  check('+ 버튼을 누르고 있으면 가장 굵은 20pt (26.67px) 에서 멈추고 + 버튼은 꺼진다',
    (await widthOf('pens')) === 26.67 && attr((await inspect(page)).find(action('size-up')), 'disabled') != null, `${await widthOf('pens')} ${await sizeText(page)}`);
  for (let i = 0; i < 24; i++) await page.keyboard.press('-');
  await page.keyboard.press('NumpadSubtract');
  await drag(page, { x: 60, y: 390 }, { x: 320, y: 390 });
  check('- 키(숫자 키패드 포함)는 가장 가는 1pt (1.33px) 에서 멈춘다', (await widthOf('pens')) === 1.33 && attr((await inspect(page)).find(action('size-down')), 'disabled') != null, String(await widthOf('pens')));
  await page.keyboard.press('4');
  await page.keyboard.press('+');
  await page.keyboard.press('NumpadAdd');
  await drag(page, { x: 400, y: 160 }, { x: 600, y: 260 });
  check('도형은 펜 굵기를 함께 쓴다 (3pt → 4px)', (await widthOf('pens')) === 4, String(await widthOf('pens')));
  await page.keyboard.press('2');
  await page.keyboard.press('=');
  await drag(page, { x: 400, y: 320 }, { x: 600, y: 320 });
  check('형광펜 크기는 따로 (14 → 15pt = 20px)', (await widthOf('marks')) === 20, String(await widthOf('marks')));
  img = await shot(page, 'size-1-lines');

  // 글자 크기와 색 (글자 둘레에 테두리는 두르지 않는다)
  await page.keyboard.press('7');
  for (let i = 0; i < 15; i++) await clickUi(page, action('size-up'));
  await page.keyboard.press('t');
  await page.mouse.click(400, 420);
  await page.keyboard.type('Big');
  await page.keyboard.press('Enter');
  cm = await inspect(page);
  let big = cm.texts[cm.texts.length - 1]?.node;
  check('+ 버튼으로 키운 글자 크기 (30pt = 40px)', attr(big, 'font-size') === '40', attr(big, 'font-size'));
  check('흰 글자는 흰색 그대로, 테두리 없음', attr(big, 'fill') === '#ffffff' && attr(big, 'stroke') == null, `${attr(big, 'fill')} ${attr(big, 'stroke')}`);
  await page.keyboard.press('q');
  await page.mouse.click(400, 500);
  await page.keyboard.type('red');
  await page.keyboard.press('Enter');
  big = (await inspect(page)).texts.at(-1).node;
  check('빨간 글자도 테두리 없음', attr(big, 'fill') === '#e5484d' && attr(big, 'stroke') == null, `${attr(big, 'fill')} ${attr(big, 'stroke')}`);
  img = await shot(page, 'size-2-text');

  // 지우개 크기: 선(3pt = 4px)에서 25px 떨어진 곳을 문지르면 반지름 8pt(10.67px) 는 못 닿고 27pt(36px) 는 닿는다
  await page.keyboard.press('1');
  await drag(page, { x: 60, y: 620 }, { x: 320, y: 620 });
  const before2 = (await state(page)).pens;
  await page.keyboard.press('3');
  await drag(page, { x: 100, y: 645 }, { x: 280, y: 645 }, { steps: 6 });
  check('지우개 반지름 8pt: 25px 떨어진 선은 남는다', (await state(page)).pens === before2, `pens=${(await state(page)).pens}`);
  for (let i = 0; i < 19; i++) await page.keyboard.press('=');
  await drag(page, { x: 100, y: 645 }, { x: 280, y: 645 }, { steps: 6 });
  check('지우개를 키우면(27pt) 닿아서 지운다', (await state(page)).pens === before2 - 1, `pens=${(await state(page)).pens}`);

  // 새로고침 뒤에도 고른 색·크기를 기억한다
  await page.reload();
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  await page.keyboard.press('1');
  cm = await inspect(page);
  check('새로고침 뒤에도 고른 색이 목록에 남는다', !!cm.find(swatch('custom')));
  check('새로고침 뒤에도 펜 크기를 기억한다 (3pt)', (await sizeText(page)) === '3pt', await sizeText(page));
  // 뒤 시험을 위해 처음 크기로 (펜 2, 형광펜 14, 글 15, 지우개 8 pt)
  await page.keyboard.press('3');
  for (let i = 0; i < 19; i++) await page.keyboard.press('-');
  await page.keyboard.press('7');
  for (let i = 0; i < 15; i++) await page.keyboard.press('-');
  await page.keyboard.press('1');
  await page.keyboard.press('-');
  await page.keyboard.press('2');
  await page.keyboard.press('-');
  await page.keyboard.press('1');
  await clickUi(page, action('close'));

  // ── 휠 스크롤 ────────────────────────────────────────────────
  // 판이 화면을 덮어도 휠은 그 아래 스크롤 상자로 (앱 형태 사이트는 문서가 아니라 본문 상자가 스크롤된다)
  await page.goto(`${BASE}/inner-scroll.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible);
  const boxTop = () => page.evaluate(() => document.getElementById('box').scrollTop);
  await page.mouse.move(800, 400);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(300);
  const down = await boxTop();
  check('안쪽 상자 사이트: 켠 채로 휠을 굴리면 본문 상자가 스크롤된다', down >= 300, `scrollTop=${down}`);
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(300);
  const up = await boxTop();
  check('안쪽 상자 사이트: 위로 굴리면 다시 올라간다', up < down && up > 0, `scrollTop=${up}`);
  check('안쪽 상자 사이트: 휠을 굴려도 그리기 모드는 그대로', (await state(page)).visible);
  await clickUi(page, action('close'));

  await page.goto(`${BASE}/light.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible);
  await page.mouse.move(700, 400);
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(300);
  const docY = await page.evaluate(() => scrollY);
  check('문서 스크롤 사이트: 켠 채로 휠을 굴리면 문서가 스크롤된다', docY >= 300, `scrollY=${docY}`);
  await clickUi(page, action('close'));

  /** 켠 채로 (x, y) 에서 휠을 400px 굴린 뒤 페이지에서 read(arg) 값 */
  const wheelOn = async (file, x, y, read, arg) => {
    await page.goto(`${BASE}/${file}`);
    await page.waitForTimeout(200);
    await clickIcon(page);
    await waitFor(page, (st) => st.visible);
    await page.mouse.move(x, y);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(300);
    const v = await page.evaluate(read, arg);
    await clickUi(page, action('close'));
    return v;
  };
  // html 이 overflow 를 막고 body 가 스크롤 상자
  const bodyY = await wheelOn('body-scroll.html', 700, 400, () => document.body.scrollTop);
  check('body 스크롤 사이트: 켠 채로 휠을 굴리면 body 가 스크롤된다', bodyY >= 300, `scrollTop=${bodyY}`);
  // 웹 컴포넌트: shadow root 안의 글, slot 으로 꽂힌 문서의 글
  const paneY = (id) => document.querySelector('x-app').shadowRoot.getElementById(id).scrollTop;
  const shadowIn = await wheelOn('shadow-scroll.html', 275, 400, paneY, 'inner');
  check('웹 컴포넌트: shadow root 안의 상자가 스크롤된다', shadowIn >= 300, `scrollTop=${shadowIn}`);
  const shadowSlot = await wheelOn('shadow-scroll.html', 825, 400, paneY, 'outer');
  check('웹 컴포넌트: slot 으로 꽂힌 글을 감싼 상자가 스크롤된다', shadowSlot >= 300, `scrollTop=${shadowSlot}`);
  // 본문이 같은 출처 iframe
  const frameY = await wheelOn('frame-scroll.html', 700, 400, () => document.querySelector('iframe').contentWindow.scrollY);
  check('본문 iframe 사이트: 켠 채로 휠을 굴리면 iframe 문서가 스크롤된다', frameY >= 300, `scrollY=${frameY}`);

  // ── 따로 스크롤되는 영역에 그은 선 ──────────────────────────────
  // 영역 안에 통째로 그은 선은 그 영역의 글자를 따라가고, 영역 밖(머리말)으로 나가면 잘려 안 보인다.
  // 영역에 걸친 선은 문서에 붙어 화면에 남는다
  const RED = '#e5484d';
  const isRed = (c) => near(c, RED);
  await page.goto(`${BASE}/pin-scroll.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  await waitFor(page, (x) => x.visible);
  await page.keyboard.press('1');
  await page.keyboard.press('q');
  await drag(page, { x: 300, y: 400 }, { x: 700, y: 400 }, { shift: true }); // 본문 상자 안
  await drag(page, { x: 900, y: 80 }, { x: 900, y: 300 }, { shift: true }); // 머리말 → 본문 상자에 걸침
  s = await state(page);
  check('영역: 선 두 개가 생긴다', s.pens === 2, `pens=${s.pens}`);
  const boxTo = async (y) => {
    await page.evaluate((v) => (document.getElementById('box').scrollTop = v), y);
    await page.waitForTimeout(150);
  };
  await boxTo(120);
  img = await shot(page, 'pin-1-scrolled');
  check('영역: 본문 상자를 스크롤하면 그 안에 그은 선이 글자를 따라 올라간다', isRed(img.at(500, 280)) && !isRed(img.at(500, 400)), `${fmt(img.at(500, 280))} / ${fmt(img.at(500, 400))}`);
  check('영역: 영역에 걸친 선은 화면에 그대로 남는다', isRed(img.at(900, 200)), fmt(img.at(900, 200)));
  await boxTo(300);
  img = await shot(page, 'pin-2-clipped');
  check('영역: 영역 밖으로 나간 선은 머리말 위에 보이지 않는다', near(img.at(500, 100), '#dfe3e8', 10), fmt(img.at(500, 100)));
  await boxTo(120);
  await page.keyboard.press('3'); // 지우개
  await drag(page, { x: 500, y: 260 }, { x: 500, y: 300 });
  s = await state(page);
  check('영역: 스크롤한 뒤 지금 보이는 자리에서 지우개로 지운다', s.pens === 1, `pens=${s.pens}`);
  await page.keyboard.press('Control+z');
  await boxTo(0);
  s = await state(page);
  img = await shot(page, 'pin-3-undo');
  check('영역: 되돌린 선도 영역을 따라간다', s.pens === 2 && isRed(img.at(500, 400)), `pens=${s.pens} ${fmt(img.at(500, 400))}`);
  await page.keyboard.press('2'); // 형광펜 (첫 색 노랑)
  await page.keyboard.press('q');
  await drag(page, { x: 300, y: 500 }, { x: 700, y: 500 }, { shift: true });
  await boxTo(120);
  img = await shot(page, 'pin-3-highlighter');
  check('영역: 형광펜도 영역을 따라가고 곱하기로 섞인다', near(img.at(500, 380), '#ffe14d', 30) && !near(img.at(500, 500), '#ffe14d', 30), `${fmt(img.at(500, 380))} / ${fmt(img.at(500, 500))}`);
  await clickUi(page, action('close'));
  await boxTo(120);
  img = await shot(page, 'pin-4-closed');
  check('영역: 도구를 닫은 뒤에도 선이 영역을 따라간다', isRed(img.at(500, 280)), fmt(img.at(500, 280)));

  // 본문이 같은 출처 iframe: iframe 문서를 스크롤하면 그 안에 그은 선이 따라간다
  await page.goto(`${BASE}/frame-scroll.html`);
  await page.waitForTimeout(300);
  await clickIcon(page);
  await waitFor(page, (x) => x.visible);
  await page.keyboard.press('1');
  await drag(page, { x: 500, y: 300 }, { x: 800, y: 300 }, { shift: true });
  await page.evaluate(() => document.querySelector('iframe').contentWindow.scrollTo(0, 100));
  await page.waitForTimeout(150);
  img = await shot(page, 'pin-5-frame');
  check('영역: iframe 문서를 스크롤하면 그 안에 그은 선이 따라간다', isRed(img.at(650, 200)) && !isRed(img.at(650, 300)), `${fmt(img.at(650, 200))} / ${fmt(img.at(650, 300))}`);
  await clickUi(page, action('close'));

  // 손: 영역에 붙은 선을 옮기면 놓은 자리 기준으로 다시 붙는다 (영역 안 → 영역 안, 영역 → 머리말, 머리말 → 영역)
  await page.goto(`${BASE}/pin-scroll.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  await waitFor(page, (x) => x.visible);
  await page.keyboard.press('1');
  await page.keyboard.press('q');
  await drag(page, { x: 300, y: 400 }, { x: 700, y: 400 }, { shift: true }); // 본문 상자 안
  await drag(page, { x: 300, y: 600 }, { x: 700, y: 600 }, { shift: true }); // 본문 상자 안 (머리말로 꺼낼 선)
  await drag(page, { x: 800, y: 60 }, { x: 1000, y: 60 }, { shift: true }); // 머리말 (상자로 넣을 선)
  await page.keyboard.press('8');
  await boxTo(100);
  await drag(page, { x: 500, y: 300 }, { x: 500, y: 350 }); // 스크롤한 뒤 지금 보이는 자리에서 집는다
  await drag(page, { x: 500, y: 500 }, { x: 500, y: 80 }); // 상자 → 머리말
  await drag(page, { x: 900, y: 60 }, { x: 900, y: 500 }); // 머리말 → 상자
  await boxTo(200);
  img = await shot(page, 'hand-3-pin');
  check('손: 영역 안에서 옮긴 선은 영역을 따라간다', isRed(img.at(500, 250)) && !isRed(img.at(500, 350)), `${fmt(img.at(500, 250))} / ${fmt(img.at(500, 350))}`);
  check('손: 영역 밖(머리말)으로 꺼낸 선은 영역을 스크롤해도 그대로', isRed(img.at(500, 80)), fmt(img.at(500, 80)));
  check('손: 머리말에서 영역 안으로 넣은 선은 영역을 따라간다', isRed(img.at(900, 400)) && !isRed(img.at(900, 500)), `${fmt(img.at(900, 400))} / ${fmt(img.at(900, 500))}`);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+z');
  await boxTo(0);
  img = await shot(page, 'hand-4-pin-undo');
  check('손: 영역 선 옮기기도 Ctrl+Z 로 제자리 (영역에 붙은 채)', isRed(img.at(500, 400)) && isRed(img.at(500, 600)) && isRed(img.at(900, 60)) && !isRed(img.at(500, 80)),
    `${fmt(img.at(500, 400))} ${fmt(img.at(500, 600))} ${fmt(img.at(900, 60))} ${fmt(img.at(500, 80))}`);
  await page.keyboard.press('1');
  await clickUi(page, action('close'));

  // 크기: 영역에 붙은 도형도 지금 보이는 손잡이로 크기를 바꾸고, 바꾼 뒤에도 영역을 따라간다
  await page.goto(`${BASE}/pin-scroll.html`);
  await page.waitForTimeout(200);
  await clickIcon(page);
  await waitFor(page, (x) => x.visible);
  await page.keyboard.press('q');
  await page.keyboard.press('4');
  await drag(page, { x: 300, y: 400 }, { x: 500, y: 500 }); // 본문 상자 안
  await page.keyboard.press('8');
  await boxTo(100);
  await page.mouse.click(400, 300);
  await drag(page, { x: 500, y: 400 }, { x: 600, y: 450 });
  await boxTo(200);
  img = await shot(page, 'resize-3-pin');
  check('크기: 영역에 붙은 도형도 손잡이로 크기를 바꾸고 영역을 따라간다', isRed(img.at(600, 300)) && !isRed(img.at(600, 420)) && isRed(img.at(450, 350)),
    `${fmt(img.at(600, 300))} / ${fmt(img.at(600, 420))} / ${fmt(img.at(450, 350))}`);
  await page.keyboard.press('Escape');
  await page.keyboard.press('1');
  await clickUi(page, action('close'));

  // ── 영역 캡처 ────────────────────────────────────────────────
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await page.goto(`${BASE}/light.html`);
  await page.waitForTimeout(200);
  await page.bringToFront();
  await clickIcon(page);
  s = await waitFor(page, (x) => x.visible && !!x.tool);
  if (s.tool !== 'pen') await page.keyboard.press('1');
  await page.keyboard.press('q');
  await drag(page, { x: 60, y: 200 }, { x: 320, y: 200 });
  const capturePressed = async () => attr((await inspect(page)).find(action('capture')), 'aria-pressed') === 'true';
  await clickUi(page, action('capture'));
  check('캡처: 버튼을 누르면 고르기 상태 (버튼 눌림)', await capturePressed());
  const capCursor = await surfaceCursor();
  check('캡처: 커서는 흰 테두리를 두른 검은 십자 (OS crosshair 는 회색 바탕에서 사라진다)',
    capCursor.startsWith('url("data:image/svg+xml') && decodeURIComponent(capCursor).includes('stroke="#fff"') && decodeURIComponent(capCursor).includes('stroke="#000"'),
    capCursor.slice(0, 40));
  // 확대 창: 고르기를 시작할 때 찍어 둔 화면에서 커서 주변을 8배로 (가운데 칸이 커서 아래 픽셀)
  const bareDone = async () => {
    for (let i = 0; i < 60; i++) {
      if (!hasClass((await inspect(page)).find((n) => hasClass(n, 'top')), 'bare')) return true;
      await page.waitForTimeout(50);
    }
    return false;
  };
  const isLoupe = (n) => hasClass(n, 'loupe');
  const loupeBox = async () => (attr((await inspect(page)).find(isLoupe), 'hidden') === null ? boxOf(page, isLoupe) : null);
  const waitLoupe = async () => {
    for (let i = 0; i < 60; i++) {
      const b = await loupeBox();
      if (b) return b;
      await page.waitForTimeout(50);
    }
    return null;
  };
  check('캡처: 확대 창에 쓸 화면을 찍고 나서 어둡게 덮는다', await bareDone());
  check('캡처: 커서가 도구 막대 위에 있으면 확대 창이 없다', !(await loupeBox()));
  await page.mouse.move(150, 200); // 빨간 선 위
  let lb = await waitLoupe();
  check('캡처: 확대 창이 커서 오른쪽 아래에 뜬다', !!lb && Math.round(lb.x) === 168 && Math.round(lb.y) === 218 && Math.round(lb.width) === 124,
    JSON.stringify(lb));
  img = await shot(page, 'capture-1-loupe');
  check('캡처: 확대 창 가운데 칸은 커서 아래 픽셀 (빨간 선)', near(img.at(230, 280), '#e5484d'), fmt(img.at(230, 280)));
  check('캡처: 확대 창은 어둡게 덮기 전 화면 (구석 칸은 밝은 페이지 바탕)', lum(img.at(174, 224)) > 0.85, fmt(img.at(174, 224)));
  await page.mouse.move(1090, 690);
  lb = await loupeBox();
  check('캡처: 창 오른쪽 아래 구석에서는 확대 창이 커서 왼쪽 위로 (창 안에)',
    !!lb && lb.x + lb.width <= 1090 && lb.y + lb.height <= 690 && lb.x >= 0 && lb.y >= 0, JSON.stringify(lb));
  // 스크롤하면 찍어 둔 화면이 맞지 않는다: 숨겼다가 멈추면 다시 찍는다 (선은 문서에 붙어 함께 올라간다)
  await page.mouse.move(150, 200);
  await waitLoupe();
  await page.mouse.wheel(0, 150);
  await page.waitForTimeout(100);
  const scrolledY = await page.evaluate(() => scrollY);
  const hiddenWhileStale = !(await loupeBox());
  await page.mouse.move(150, 201);
  lb = await waitLoupe();
  img = await shot(page, 'capture-1-scrolled');
  check('캡처: 스크롤하면 확대 창을 숨겼다가 다시 찍어 띄운다 (빨간 선이 올라가 가운데는 바탕색)',
    scrolledY > 0 && hiddenWhileStale && !!lb && !near(img.at(230, 281), '#e5484d'), `scrollY ${scrolledY} / ${hiddenWhileStale} / ${fmt(img.at(230, 281))}`);
  await page.mouse.wheel(0, -scrolledY);
  await page.waitForTimeout(100);
  await page.mouse.move(150, 200);
  await waitLoupe();
  const capBox = await boxOf(page, action('capture'));
  const chevBox = await boxOf(page, action('history'));
  check('캡처: 기록 꺾쇠가 캡처 버튼 바로 오른쪽에 붙어 있다', Math.abs(capBox.x + capBox.width - chevBox.x) < 1 && Math.abs(capBox.y - chevBox.y) < 1,
    `${Math.round(capBox.x + capBox.width)} / ${Math.round(chevBox.x)}`);
  img = await shot(page, 'capture-1-dim');
  check('캡처: 고르기 전에는 화면이 어두워진다', lum(img.at(600, 400)) < 0.85, fmt(img.at(600, 400)));
  await page.mouse.click(600, 400);
  check('캡처: 누르기만 하면 찍지 않고 계속 고른다', await capturePressed());
  await page.keyboard.press('Escape');
  s = await state(page);
  check('캡처: Esc 는 캡처만 취소 (선·도구 막대 그대로)', !(await capturePressed()) && s.visible && s.pens === 1, JSON.stringify(s));
  check('캡처: 취소하면 확대 창도 사라진다', !(await loupeBox()));

  // 오른쪽 아래에서 왼쪽 위로 끈다: 확대 창은 끄는 방향 쪽(고른 사각형 바깥)에 뜬다
  await clickUi(page, action('capture'));
  await page.mouse.move(360, 260);
  check('캡처: 다시 고르면 확대 창이 다시 뜬다', !!(await waitLoupe()));
  await page.mouse.down();
  await page.mouse.move(200, 200, { steps: 5 });
  await page.mouse.move(40, 150, { steps: 5 });
  lb = await loupeBox();
  // 커서 (40,150) 은 창 왼쪽에 가까워 왼쪽엔 자리가 없다: 가로는 오른쪽, 세로는 끄는 방향(위)으로 → 고른 사각형 위 바깥
  check('캡처: 끄는 동안 확대 창은 끄는 방향 쪽 (고른 사각형·크기 표시를 가리지 않게)', !!lb && Math.round(lb.x) === 58 && Math.round(lb.y) === 8, JSON.stringify(lb));
  img = await shot(page, 'capture-2-drag');
  check('캡처: 끄는 동안 고른 사각형 안은 밝고 밖은 어둡다', lum(img.at(300, 240)) > lum(img.at(600, 400)) + 0.1,
    `${fmt(img.at(300, 240))} / ${fmt(img.at(600, 400))}`);
  await page.mouse.up();
  check('캡처: 놓자마자 확대 창을 숨긴다 (찍는 화면에 들어가지 않게)', !(await loupeBox()));
  const toastText = async () => {
    const d = await inspect(page);
    const box = d.find((n) => hasClass(n, 'toast'));
    return attr(box, 'hidden') === null ? textOf(box?.children?.[0]) : '';
  };
  let toast = '';
  for (let i = 0; i < 40 && !toast; i++) {
    await page.waitForTimeout(50);
    toast = await toastText();
  }
  check('캡처: 놓으면 찍어서 클립보드에 복사했다고 알린다', toast === '클립보드에 복사했습니다', toast || '알림 없음');
  check('캡처: 찍은 뒤 고르기가 끝나고 도구는 그대로', !(await capturePressed()) && (await state(page)).tool === 'pen');
  const shotAfter = await shot(page, 'capture-3-after');
  const clip = await page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const bmp = await createImageBitmap(await item.getType('image/png'));
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    const g = c.getContext('2d');
    g.drawImage(bmp, 0, 0);
    const px = (x, y) => { const [r, gg, b] = g.getImageData(x, y, 1, 1).data; return { r, g: gg, b }; };
    return { width: bmp.width, height: bmp.height, line: px(150, 50), corner: px(5, 5) };
  }).catch((e) => ({ error: String(e) }));
  check('캡처: 클립보드 PNG 크기가 고른 사각형과 같다 (320×110)', clip.width === 320 && clip.height === 110, JSON.stringify(clip));
  check('캡처: 그린 선도 함께 찍힌다', !!clip.line && near(clip.line, '#e5484d'), clip.line && fmt(clip.line));
  const bg = shotAfter.at(45, 155); // 캡처 상자 (5,5) 자리의 페이지 색
  const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('');
  check('캡처: 어둡게 덮은 판·사각형은 찍히지 않는다 (페이지 그대로의 색)', !!clip.corner && near(clip.corner, hex(bg), 6),
    `${clip.corner && fmt(clip.corner)} / ${fmt(bg)}`);
  check('캡처: 찍은 뒤 확대 창이 사라진다', !(await loupeBox()));
  const [shotFile] = await Promise.all([page.waitForEvent('download', { timeout: 3000 }).catch(() => null), clickUi(page, action('toast'))]);
  const fileName = shotFile?.suggestedFilename() ?? '';
  check('캡처: 알림의 "파일로 저장" 으로 PNG 파일을 받는다', /^inkline-\d{4}-\d{2}-\d{2}-\d{6}\.png$/.test(fileName), fileName || '다운로드 없음');

  // 캡처 기록: 목록을 열면 방금 찍은 것이 작은 그림·크기와 함께 있다
  const shotRows = async () => (await inspect(page)).all(action('shot'));
  /** 안쪽 요소까지 모든 글자 (textOf 는 바로 아래 글자만) */
  const deepText = (n) => (n.nodeType === 3 ? n.nodeValue : (n.children ?? []).map(deepText).join(' '));
  const openHistory = async () => {
    await clickUi(page, action('history'));
    for (let i = 0; i < 40; i++) {
      const d = await inspect(page);
      if (d.all(action('shot')).length || d.find((n) => hasClass(n, 'empty'))) return;
      await page.waitForTimeout(50);
    }
  };
  await openHistory();
  const histRows = await shotRows();
  check('캡처 기록: 목록에 방금 찍은 것 한 장, 크기 320 × 110', histRows.length === 1 && deepText(histRows[0]).includes('320 × 110'), histRows.map(deepText).join(' | '));
  await page.waitForTimeout(200); // 작은 그림 그리기
  const thumbBox = await boxOf(page, (n) => n.localName === 'canvas' && !isLoupe(n));
  img = await shot(page, 'history-1-list');
  let thumbRed = false;
  for (let y = thumbBox.y; y < thumbBox.y + thumbBox.height && !thumbRed; y++) {
    for (let x = thumbBox.x; x < thumbBox.x + thumbBox.width && !thumbRed; x++) thumbRed = near(img.at(x, y), '#e5484d', 60);
  }
  check('캡처 기록: 작은 그림에 그린 선이 보인다', thumbRed);
  const head = (await inspect(page)).find((n) => hasClass(n, 'head'));
  check('캡처 기록: 목록 맨 위에 제목', textOf(head) === '캡처 기록 · 최근 10장', textOf(head));
  await page.evaluate(() => navigator.clipboard.writeText('비움'));
  await clickUi(page, action('shot-copy'));
  await page.waitForTimeout(500);
  /** 클립보드의 PNG 크기 (그림이 아니면 types) */
  const clipSize = () => page.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    if (!item.types.includes('image/png')) return { types: item.types };
    const bmp = await createImageBitmap(await item.getType('image/png'));
    return { width: bmp.width, height: bmp.height };
  }).catch((e) => ({ error: String(e) }));
  const again = await clipSize();
  check('캡처 기록: 복사 버튼으로 원본이 클립보드에 다시 복사된다 (320×110)', again.width === 320 && again.height === 110, JSON.stringify(again));
  check('캡처 기록: 다시 복사해도 알림', (await toastText()) === '클립보드에 복사했습니다', await toastText());
  await openHistory();
  const [againFile] = await Promise.all([page.waitForEvent('download', { timeout: 3000 }).catch(() => null), clickUi(page, action('shot-save'))]);
  check('캡처 기록: 저장 버튼으로 파일을 받는다', /^inkline-.*\.png$/.test(againFile?.suggestedFilename() ?? ''), againFile?.suggestedFilename() ?? '다운로드 없음');
  await page.waitForTimeout(200);
  // 직접 누른 저장은 Chrome 이 폴더 창·다운로드 표시로 알린다. 우리 알림은 띄우지 않는다
  check('캡처 기록: 저장 버튼은 "저장" 알림을 띄우지 않는다', !(await toastText()).includes('저장'), await toastText() || '알림 없음');
  // 크게 보기: 원본 크기(배율 1 이면 320×110 CSS px)로 가운데에, 선이 보인다. 안에서 복사, Esc 로 닫기
  const viewerOpen = async () => {
    const v = (await inspect(page)).find((n) => hasClass(n, 'viewer'));
    return !!v && attr(v, 'hidden') === null;
  };
  await openHistory();
  await clickUi(page, action('shot')); // 사진(줄)을 누르면 크게 보기
  await page.waitForTimeout(300);
  // 크게 보기 canvas 는 원본 픽셀 크기 (목록의 작은 그림은 192)
  const viewBox = await boxOf(page, (n) => n.localName === 'canvas' && attr(n, 'width') === '320');
  img = await shot(page, 'history-2-view');
  const vMid = img.at(viewBox.x + 150, viewBox.y + 50);
  check('크게 보기: 열린다 (원본 크기 320×110, 가운데)', (await viewerOpen()) && Math.round(viewBox.width) === 320 && Math.round(viewBox.height) === 110
    && Math.abs(viewBox.x + viewBox.width / 2 - 550) < 2, `${Math.round(viewBox.x)},${Math.round(viewBox.y)} ${Math.round(viewBox.width)}x${Math.round(viewBox.height)}`);
  check('크게 보기: 원본이 그려지고 선이 보인다', near(vMid, '#e5484d'), fmt(vMid));
  check('크게 보기: 바탕이 어둡다', lum(img.at(30, 650)) < 0.4, fmt(img.at(30, 650)));
  await page.evaluate(() => navigator.clipboard.writeText('비움'));
  await clickUi(page, action('view-copy'));
  await page.waitForTimeout(500);
  const fromView = await clipSize();
  check('크게 보기: 복사 버튼', fromView.width === 320 && fromView.height === 110, JSON.stringify(fromView));
  const [viewFile] = await Promise.all([page.waitForEvent('download', { timeout: 3000 }).catch(() => null), clickUi(page, action('view-save'))]);
  await page.waitForTimeout(200);
  check('크게 보기: 저장 버튼으로 파일을 받고 "저장" 알림은 없다', /^inkline-.*\.png$/.test(viewFile?.suggestedFilename() ?? '') && !(await toastText()).includes('저장'),
    `${viewFile?.suggestedFilename() ?? '다운로드 없음'} / ${await toastText() || '알림 없음'}`);
  await page.keyboard.press('Escape');
  s = await state(page);
  check('크게 보기: Esc 는 크게 보기만 닫는다 (선·막대 그대로)', !(await viewerOpen()) && s.visible && s.pens === 1, JSON.stringify(s));

  // 삭제: 한 장 더 찍어 두 장에서 하나 지우기 (목록은 열린 채)
  await clickUi(page, action('capture'));
  await drag(page, { x: 450, y: 300 }, { x: 650, y: 400 }, { steps: 5 });
  await page.waitForTimeout(800);
  await openHistory();
  let listed = (await shotRows()).map(deepText);
  check('캡처 기록: 두 장, 최근 것(200 × 100)이 위', listed.length === 2 && listed[0].includes('200 × 100') && listed[1].includes('320 × 110'), listed.join(' | '));
  await clickUi(page, action('shot-delete'));
  await page.waitForTimeout(400);
  listed = (await shotRows()).map(deepText);
  check('캡처 기록: 삭제 버튼으로 그 한 장만 지운다 (목록은 열린 채)', listed.length === 1 && listed[0].includes('320 × 110') && (await menuOpen(page, 'history')), listed.join(' | '));
  await clickUi(page, action('shot'));
  await page.waitForTimeout(300);
  await clickUi(page, action('view-delete'));
  await page.waitForTimeout(300);
  await openHistory();
  check('크게 보기: 삭제 버튼으로 지우고 닫힌다', !(await viewerOpen()) && (await shotRows()).length === 0);
  await page.keyboard.press('Escape');

  await clickUi(page, action('capture'));
  await drag(page, { x: 450, y: 300 }, { x: 650, y: 400 }, { steps: 5 });
  await page.waitForTimeout(800);
  await openHistory();
  await clickUi(page, action('shots-clear'));
  await page.waitForTimeout(300);
  let emptyNode = (await inspect(page)).find((n) => hasClass(n, 'empty'));
  check('캡처 기록: 기록 지우기 → 빈 목록', (await shotRows()).length === 0 && textOf(emptyNode) === '캡처 기록이 없습니다', textOf(emptyNode));
  await page.keyboard.press('Escape'); // 목록 닫기
  await openHistory();
  emptyNode = (await inspect(page)).find((n) => hasClass(n, 'empty'));
  check('캡처 기록: 다시 열어도 비어 있다 (저장소에서 지워짐)', (await shotRows()).length === 0 && !!emptyNode);
  await page.keyboard.press('Escape');
  await clickUi(page, action('close'));

  // ── 들어갈 수 없는 페이지 ────────────────────────────────────
  await page.goto('chrome://version');
  await clickIcon(page);
  await page.waitForTimeout(500);
  const badge = await sw.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return chrome.action.getBadgeText({ tabId: tab.id });
  });
  check('chrome:// 페이지에서는 아이콘에 ! 표시', badge === '!', JSON.stringify(badge));
} catch (err) {
  check(`예외: ${err.message.split('\n')[0]}`, false);
} finally {
  await ctx.close();
  server.close();
  await rm(userDataDir, { recursive: true, force: true });
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} passed. 스크린샷: e2e/out/`);
process.exit(failed.length ? 1 : 0);
