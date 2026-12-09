import { MAX_CSS_BYTES, type FetchCssResponse, type Message, type PanelRequest } from '../shared/messages';
import {
  decide,
  hostPatterns,
  loadSettings,
  normalizeSettings,
  saveSettings,
  setSiteActive,
  siteKeyFromUrl,
  STORAGE_KEY,
  updateSettings,
  type Settings,
} from '../shared/settings';
import { cssFetchBlock, isPrivateHost } from '../shared/net';
import { t } from '../shared/i18n';

// ── 깜빡임 방지 CSS 등록 ─────────────────────────────────────
// content script(JS)는 설정을 비동기로 읽어 첫 화면에 늦을 수 있다. 그래서 설정에 맞는
// 사이트에만 document_start 에 정적 CSS 를 등록해 브라우저가 첫 프레임부터 어둡게 그리게 한다.
// CSS 는 <html data-dusk> 가 없을 때만 효력이 있어 content script 가 준비되면 꺼진다.

const FALLBACK_ID = 'dusk-fallback';
let syncChain: Promise<void> = Promise.resolve();

function fallbackScript(s: Settings): chrome.scripting.RegisteredContentScript | null {
  if (!s.enabled) return null;
  const off = Object.entries(s.sites).filter(([, v]) => v === 'off').flatMap(([k]) => hostPatterns(k));
  const on = Object.entries(s.sites).filter(([, v]) => v === 'on').flatMap(([k]) => hostPatterns(k));
  const matches = s.applyByDefault ? ['<all_urls>'] : on;
  if (!matches.length) return null;
  return {
    id: FALLBACK_ID,
    matches,
    excludeMatches: off.length ? off : undefined,
    css: [s.automation === 'system' ? 'fallback-system.css' : 'fallback.css'],
    runAt: 'document_start',
    allFrames: true,
    matchOriginAsFallback: true,
    persistAcrossSessions: true,
  };
}

function syncFallback(s: Settings): Promise<void> {
  // 등록·해제가 겹치면 'Duplicate script ID' 가 나므로 순서대로
  syncChain = syncChain.then(async () => {
    try {
      const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [FALLBACK_ID] });
      if (existing.length) await chrome.scripting.unregisterContentScripts({ ids: [FALLBACK_ID] });
      const script = fallbackScript(s);
      if (script) await chrome.scripting.registerContentScripts([script]);
    } catch (err) {
      console.warn('[dusk] fallback css 등록 실패', err);
    }
  });
  return syncChain;
}

// ── 설정 화면: 툴바 아이콘·단축키(_execute_action) ─────────────────
// 이 탭의 content script 가 설정 화면을 페이지 오른쪽 위에 띄운다 (다시 누르면 닫힘, content/panel.ts).
// 팝업은 새 창이라 새 창이 느린 PC 에서 10초 넘게 걸렸고, 사이드 패널은 페이지 폭을 줄인다.
// content script 가 못 들어가는 페이지(chrome://, 웹 스토어, 로컬 파일 등)만 사이드 패널로 연다.
// sidePanel.open 은 클릭 순간에만 허용되고 await 뒤에는 거부되므로 주소만 보고 먼저 가른다.


const WEB_STORE = /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)\//;
const canOverlay = (url: string | undefined) => !!url && /^https?:\/\//.test(url) && !WEB_STORE.test(url);

chrome.action.onClicked.addListener((tab) => {
  if (tab.id === undefined) return;
  if (!canOverlay(tab.url)) {
    chrome.sidePanel.open({ windowId: tab.windowId }).catch((err) => console.warn('[dusk] 사이드 패널 열기 실패', err));
    return;
  }
  void togglePanel(tab, tab.id);
});

async function togglePanel(tab: chrome.tabs.Tab, tabId: number): Promise<void> {
  const req: PanelRequest = { type: 'dusk:panel', tabId };
  const send = () => chrome.tabs.sendMessage(tabId, req, { frameId: 0 });
  try {
    await send();
    return;
  } catch {
    /* content script 없음: 확장을 설치·재로드하기 전에 열린 탭이면 넣고 다시 */
  }
  try {
    await injectTab(tabId);
    await send();
    return;
  } catch {
    /* PDF 뷰어처럼 페이지에 못 들어가는 경우 */
  }
  // 클릭 순간이 지나 사이드 패널은 열 수 없다. 탭은 이 PC 에서도 빠르게 열린다
  await chrome.tabs.create({ url: chrome.runtime.getURL(`popup/index.html?tab=${tabId}`), index: tab.index + 1, openerTabId: tabId });
}

/** 툴바 아이콘에 마우스를 올리면 보이는 설명. 기본 단축키는 '이 사이트' 하나이고, 나머지는 사용자가
 *  chrome://extensions/shortcuts 에서 지정했을 때만 붙는다 (다른 확장과 겹치면 Chrome 이 비워 둔다) */
const TITLE_KEYS = [
  ['toggle-site', 'titleSite'],
  ['toggle-global', 'toggleAll'],
  ['_execute_action', 'titleSettings'],
] as const;

async function updateTitle(): Promise<void> {
  const cmds = await chrome.commands.getAll();
  const parts = TITLE_KEYS.flatMap(([name, label]) => {
    const key = cmds.find((c) => c.name === name)?.shortcut;
    return key ? [`${t(label)} (${key})`] : [];
  });
  await chrome.action.setTitle({
    title: parts.length
      ? `${t('extName')} · ${parts.join(' · ')}`
      : `${t('extName')} (${t('noShortcut')})`,
  });
}

// ── 툴바 아이콘: 이 탭에 적용 안 되면 회색 ─────────────────────

// setIcon 에 path 를 주면 부를 때마다 PNG 를 읽고 디코딩한다(크기마다 한 번씩 요청). 그래서
// 1) 이미지는 service worker 가 뜬 뒤 처음 한 번만 ImageData 로 만들어 두고
// 2) 탭마다 마지막으로 그린 상태를 기억해 같으면 건너뛰고
// 3) 설정이 바뀌어도 아이콘 판정에 쓰는 값이 그대로면 다시 그리지 않는다

/** 툴바는 16dp 라 16·32(고해상도)면 된다 */
const ICON_SIZES = [16, 32] as const;
type IconImages = Record<'on' | 'off', Record<number, ImageData>>;
let iconImages: Promise<IconImages> | null = null;

async function loadIconImage(name: string, size: number): Promise<ImageData> {
  const blob = await (await fetch(chrome.runtime.getURL(`icons/${name}-${size}.png`))).blob();
  const bitmap = await createImageBitmap(blob);
  const ctx = new OffscreenCanvas(size, size).getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0, size, size);
  bitmap.close();
  return ctx.getImageData(0, 0, size, size);
}

function iconImageData(): Promise<IconImages> {
  iconImages ??= (async () => {
    const set = async (name: string) =>
      Object.fromEntries(await Promise.all(ICON_SIZES.map(async (n) => [n, await loadIconImage(name, n)] as const)));
    const [on, off] = await Promise.all([set('icon'), set('icon-off')]);
    return { on, off };
  })().catch((err) => {
    iconImages = null; // 다음에 다시 시도
    throw err;
  });
  return iconImages;
}

/** 탭별로 마지막에 그린 아이콘 (true = 켜짐). 페이지를 새로 불러오면 Chrome 이 탭별 아이콘을 되돌릴 수 있어 지운다 */
const drawnIcon = new Map<number, boolean>();

/** 아이콘 판정(decide)에 쓰는 설정 값만 */
const iconKey = (s: Settings) => JSON.stringify([s.enabled, s.applyByDefault, s.automation, s.sites]);

async function updateIcon(tab: chrome.tabs.Tab, s: Settings): Promise<void> {
  const tabId = tab.id;
  if (tabId === undefined) return;
  const host = siteKeyFromUrl(tab.url);
  // service worker 에서는 시스템 다크 여부를 알 수 없어 '시스템 따르기'는 켜진 것으로 본다
  const on = host !== null && decide(s, host, true).active;
  if (drawnIcon.get(tabId) === on) return;
  const images = await iconImageData();
  // 탭 정보를 받은 뒤 설정을 읽는 사이 탭이 닫히면 실패한다. setIcon 은 promise 로 불러도 이 오류를 reject 로
  // 넘기지 않고 "Unchecked runtime.lastError" 로 확장 오류 목록에 쌓는다. 콜백에서 lastError 를 읽어야 조용히 넘어간다
  await new Promise<void>((resolve) =>
    chrome.action.setIcon({ tabId, imageData: on ? images.on : images.off }, () => {
      if (chrome.runtime.lastError) drawnIcon.delete(tabId); // 닫힌 탭
      else drawnIcon.set(tabId, on);
      resolve();
    }),
  );
}

async function updateAllIcons(s: Settings): Promise<void> {
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.map((t) => updateIcon(t, s)));
}

// ── 교차 출처 CSS 가져오기 ─────────────────────────────────────
// 쿠키를 보내지 않고(credentials: omit), CSS 응답만 돌려준다. 페이지가 아닌 확장 권한으로
// 임의 주소를 읽어 주는 통로가 되지 않도록 http(s) 와 text/css 만 허용한다.

const cssCache = new Map<string, string>();
const CSS_CACHE_LIMIT = 64;

/** 응답을 limit 바이트까지만 읽는다. 넘으면 읽기를 멈추고 null (끝없는·거대한 응답으로 service worker 메모리가 터지지 않게) */
async function readCapped(res: Response, limit: number): Promise<string | null> {
  const declared = Number(res.headers.get('content-length'));
  if (declared > limit) {
    void res.body?.cancel();
    return null;
  }
  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      void reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

async function fetchCss(url: string, pageUrl: string | undefined): Promise<FetchCssResponse> {
  try {
    let pageHost = '';
    try {
      pageHost = pageUrl ? new URL(pageUrl).hostname : '';
    } catch {
      /* about:blank 등 */
    }
    const blocked = cssFetchBlock(url, pageHost);
    if (blocked) return { ok: false, error: blocked };
    // 사설 주소 페이지에만 허용한 결과가 공개 페이지에 캐시로 새지 않게 따로 둔다
    const cacheKey = pageHost && isPrivateHost(pageHost) ? `private ${url}` : url;
    const hit = cssCache.get(cacheKey);
    if (hit !== undefined) return { ok: true, text: hit };
    // 리다이렉트는 따라가되(CDN 이 흔히 쓴다) 최종 주소를 다시 검사한다. 공개 주소가 127.0.0.1·사내 IP 로
    // 302 하면 원래 주소 검사만으로는 못 막는다. 서비스 워커에서는 redirect: 'manual' 이 Location 을
    // 가려 직접 따라갈 수 없다. 그 GET 이 내부 주소에 닿는 것까지는 페이지도 no-cors 로 할 수 있는 일이라
    // 두고, 응답을 읽어 돌려주는 것만 막는다 (본문은 읽지 않고 버린다)
    // cache 는 기본값: force-cache 는 사이트가 같은 주소의 CSS 를 바꿔도 오래된 것을 계속 쓴다. 반복 요청은 cssCache 가 막는다
    const res = await fetch(url, { credentials: 'omit', redirect: 'follow' });
    const finalBlocked = cssFetchBlock(res.url, pageHost);
    if (finalBlocked) {
      void res.body?.cancel();
      return { ok: false, error: `redirect ${finalBlocked}` };
    }
    if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
    const type = res.headers.get('content-type') ?? '';
    const path = new URL(res.url).pathname;
    const looksCss = /text\/css/i.test(type) || ((type === '' || /text\/plain/i.test(type)) && /\.css$/i.test(path));
    if (!looksCss) return { ok: false, error: `content-type ${type}` };
    const text = await readCapped(res, MAX_CSS_BYTES);
    if (text === null) return { ok: false, error: 'too large' };
    if (cssCache.size >= CSS_CACHE_LIMIT) cssCache.delete(cssCache.keys().next().value!);
    cssCache.set(cacheKey, text);
    return { ok: true, text };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

chrome.runtime.onMessage.addListener((msg: Message, sender, sendResponse) => {
  if (msg?.type === 'dusk:fetch-css') {
    void fetchCss(msg.url, sender.url ?? sender.tab?.url).then(sendResponse);
    return true; // 비동기 응답
  }
  return false;
});

// ── 단축키 ─────────────────────────────────────────────────

async function toggleSite(tab: chrome.tabs.Tab | undefined): Promise<void> {
  const host = siteKeyFromUrl(tab?.url);
  if (!host) return;
  await updateSettings((s) => setSiteActive(s, host, !decide(s, host, true).active));
}

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'toggle-global') void updateSettings((s) => void (s.enabled = !s.enabled));
  else if (command === 'toggle-site') void toggleSite(tab);
});

// ── 설치·시작·설정 변경 ─────────────────────────────────────

/** 설치 직후 이미 열려 있던 탭에도 바로 적용 (새로고침 없이) */
async function injectIntoOpenTabs(): Promise<void> {
  const tabs = await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] });
  await Promise.all(
    tabs.map((tab) =>
      tab.id === undefined || tab.discarded
        ? undefined
        : injectTab(tab.id).catch(() => {
            /* 스토어 등 주입이 막힌 페이지 */
          }),
    ),
  );
}

async function injectTab(tabId: number): Promise<void> {
  const target = { tabId, allFrames: true };
  await chrome.scripting.executeScript({ target, files: ['hook.js'], world: 'MAIN' });
  await chrome.scripting.executeScript({ target, files: ['content.js'] });
}

// service worker 가 깨어날 때(아이콘 클릭 등)는 아무것도 하지 않는다. 깨어나자마자 할 일이 있으면 그만큼
// 설정 화면이 늦게 뜬다. 툴팁·패널 설정은 설치·업데이트와 브라우저 시작 때만 한다

chrome.runtime.onInstalled.addListener(async () => {
  // 아이콘 클릭이 사이드 패널을 바로 열던 설정(이전 버전)은 확장이 기억하므로 끈다
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  void updateTitle();
  const s = await loadSettings();
  await saveSettings(s); // 기본값을 저장해 둔다
  await syncFallback(s);
  await updateAllIcons(s);
  await injectIntoOpenTabs();
});

chrome.runtime.onStartup.addListener(async () => {
  const s = await loadSettings();
  await syncFallback(s);
  await updateTitle();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[STORAGE_KEY]) return;
  const s = normalizeSettings(changes[STORAGE_KEY].newValue);
  // 밝기·대비 같은 테마 값만 바뀌었으면 아이콘도 깜빡임 방지 CSS 도 그대로다. 슬라이더를 끄는 동안
  // 매번 등록을 풀었다 다시 하면 그 사이에 열린 페이지가 하얗게 번쩍일 수 있다
  const old = changes[STORAGE_KEY].oldValue;
  if (old && iconKey(normalizeSettings(old)) === iconKey(s)) return;
  void syncFallback(s);
  void updateAllIcons(s);
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  const tab = await chrome.tabs.get(tabId).catch(() => undefined);
  if (tab) await updateIcon(tab, await loadSettings());
});

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status === 'loading') drawnIcon.delete(tabId); // 새로 불러오면 탭별 아이콘이 초기화될 수 있다
  if (info.url || info.status === 'loading') await updateIcon(tab, await loadSettings());
});

chrome.tabs.onRemoved.addListener((tabId) => drawnIcon.delete(tabId));
