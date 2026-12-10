import type { Message, PageState, PanelResponse, StatusResponse } from '../shared/messages';
import {
  decide,
  loadSettings,
  normalizeSettings,
  siteKeyFromUrl,
  STORAGE_KEY,
  themeFor,
  type Mode,
  type Settings,
} from '../shared/settings';
import { measureDarkness, rootIsDark } from './detector';
import { DynamicEngine } from './dynamic/engine';
import type { Engine } from './engine';
import { FilterEngine } from './filter';
import { PanelOverlay } from './panel';

/**
 * <html data-dusk="…">
 * - 없음: 아직 준비 중. background 가 등록한 대체 CSS(fallback.css)가 화면을 어둡게 덮어 흰 화면 깜빡임을 막는다
 * - on:  테마 적용 완료 (대체 CSS 꺼짐)
 * - off: 적용하지 않음 (대체 CSS 꺼짐)
 */
const ATTR = 'data-dusk';
/** 사이트가 자기 테마를 바꿀 때 흔히 쓰는 속성 (<html>·<body>). class·style 은 아래처럼 테마와 관련된 변화만 본다 */
const THEME_ATTRS = ['class', 'style', 'data-theme', 'data-color-mode', 'data-bs-theme', 'data-mode', 'theme', 'dark'];
/** class 에 이런 이름이 들어오거나 빠지면 테마를 바꾼 것으로 본다 (스크롤로 붙는 'scrolled' 같은 class 는 무시) */
const THEME_CLASS = /dark|light|night|theme/i;

const colorSchemeOf = (style: string | null) => /(?:^|;)\s*color-scheme\s*:\s*([^;]*)/i.exec(style ?? '')?.[1].trim() ?? '';

/** <html>·<body> 속성 변화 중 사이트가 테마를 바꿨다는 신호가 있는지. 우리가 다는 인라인 변수(--dusk-i-*)는 해당하지 않는다 */
function isThemeSignal(r: MutationRecord): boolean {
  const el = r.target as Element;
  const now = el.getAttribute(r.attributeName!);
  if (r.attributeName === 'style') return colorSchemeOf(r.oldValue) !== colorSchemeOf(now);
  if (r.attributeName === 'class') {
    const before = new Set((r.oldValue ?? '').split(/\s+/).filter(Boolean));
    const after = new Set((now ?? '').split(/\s+/).filter(Boolean));
    for (const c of before) if (!after.has(c) && THEME_CLASS.test(c)) return true;
    for (const c of after) if (!before.has(c) && THEME_CLASS.test(c)) return true;
    return false;
  }
  return r.oldValue !== now;
}

const prefersDark = () => matchMedia('(prefers-color-scheme: dark)').matches;

function domReady(): Promise<void> {
  return document.readyState === 'loading'
    ? new Promise((r) => document.addEventListener('DOMContentLoaded', () => r(), { once: true }))
    : Promise.resolve();
}

/** iframe 은 최상위 페이지의 사이트 설정을 따른다 */
function topSiteKey(): string | null {
  if (window === window.top) return siteKeyFromUrl(location.href);
  const origins = location.ancestorOrigins;
  if (origins?.length) return siteKeyFromUrl(origins[origins.length - 1]);
  try {
    return siteKeyFromUrl(window.top!.location.href);
  } catch {
    return null;
  }
}

class PageController {
  private settings: Settings | null = null;
  private engine: Engine | null = null;
  private mode: Mode | null = null;
  private state: PageState = 'starting';
  private darkSite = false;
  private readyToken = 0;
  private wantAttr: 'on' | 'off' | null = null;
  private measuring = false;
  private disposed = false;
  private detectArmed = false;
  private armToken = 0;
  private detectTimer = 0;
  /** <html>·<body> 의 테마 신호 감시 (문서를 새로 쓰면 다시 건다) */
  private themeWatch: MutationObserver | null = null;
  private html: HTMLElement | null = document.documentElement;
  private readonly guard: MutationObserver;
  private observers: MutationObserver[] = [];

  constructor(private readonly host: string | null) {
    this.guard = new MutationObserver(() => {
      // 페이지가 <html> 속성을 다시 쓰며 우리 표시를 지우면 되살린다 (지우면 대체 CSS 가 다시 켜진다)
      const html = document.documentElement;
      if (html && !this.measuring && this.wantAttr && html.getAttribute(ATTR) !== this.wantAttr) html.setAttribute(ATTR, this.wantAttr);
    });
    this.guardHtml();
    // document.open()/write() 로 문서를 새로 쓰면 <html> 이 바뀐다 (광고 iframe 등). 문서 바로 아래만 보아 가볍다
    const doc = new MutationObserver(() => {
      if (document.documentElement && document.documentElement !== this.html) this.onDocumentReplaced();
    });
    doc.observe(document, { childList: true });
    this.observers.push(this.guard, doc);
  }

  apply(settings: Settings): void {
    if (this.disposed) return;
    this.settings = settings;
    const decision = decide(settings, this.host, prefersDark());
    if (!decision.active) {
      this.teardown();
      this.state = 'off';
      this.setAttr('off');
      return;
    }
    const detect = settings.detectDarkSites && !decision.forced;
    if (detect) this.armDetection();
    if (detect && this.darkSite) {
      this.teardown();
      this.state = 'dark-site';
      this.setAttr('off');
      return;
    }
    const theme = themeFor(settings, this.host);
    if (this.engine && this.mode === theme.mode) {
      this.engine.update(theme);
    } else {
      this.teardown();
      this.engine = theme.mode === 'filter' ? new FilterEngine(theme) : new DynamicEngine(theme);
      this.mode = theme.mode;
      this.engine.start();
    }
    this.state = 'on';
    this.markReady();
  }

  /** 필터 모드로 <html> 을 반전하고 있는지 (설정 화면을 한 번 더 반전해야 한다) */
  get filterOn(): boolean {
    return this.state === 'on' && this.mode === 'filter';
  }

  status(): StatusResponse {
    return {
      state: this.state,
      mode: this.settings ? themeFor(this.settings, this.host).mode : 'dynamic',
      host: this.host,
      sheets: this.engine?.sheetCount ?? 0,
      roots: this.engine?.rootCount ?? 0,
    };
  }

  /** 새 content script 가 들어왔을 때 (확장 재로드) 이전 것은 물러난다 */
  dispose(): void {
    this.disposed = true;
    this.teardown();
    this.observers.forEach((o) => o.disconnect());
    this.themeWatch?.disconnect();
    clearTimeout(this.detectTimer);
  }

  private guardHtml(): void {
    this.guard.disconnect();
    this.html = document.documentElement;
    if (this.html) this.guard.observe(this.html, { attributes: true, attributeFilter: [ATTR] });
  }

  /**
   * 문서를 새로 씀: 새 <html> 에는 data-dusk 가 없어 대체 CSS 가 계속 덮고, 엔진이 넣은 기본 스타일도 옛 <html> 과
   * 함께 사라졌다. document.open() 은 문서의 이벤트 리스너도 지우므로 엔진을 새로 시작한다 (드문 일이라 전체를 다시 해도 된다)
   */
  private onDocumentReplaced(): void {
    if (this.disposed) return;
    this.guardHtml();
    this.themeWatch?.disconnect();
    this.themeWatch = null;
    this.detectArmed = false;
    this.armToken++;
    clearTimeout(this.detectTimer);
    if (!this.settings) return;
    if (this.engine) {
      this.teardown();
      // 새 문서의 스타일을 다 바꿀 때까지는 대체 CSS 가 덮게 둔다 (markReady 가 다시 data-dusk="on")
      if (this.wantAttr === 'on') this.wantAttr = null;
    }
    this.apply(this.settings);
    if (this.wantAttr && document.documentElement.getAttribute(ATTR) !== this.wantAttr) {
      document.documentElement.setAttribute(ATTR, this.wantAttr);
    }
  }

  private teardown(): void {
    this.engine?.stop();
    this.engine = null;
    this.mode = null;
  }

  private setAttr(value: 'on' | 'off'): void {
    this.wantAttr = value;
    if (document.documentElement.getAttribute(ATTR) !== value) document.documentElement.setAttribute(ATTR, value);
  }

  /** DOMContentLoaded 와 불러오던 CSS 처리가 끝나면 대체 CSS 를 걷는다 */
  private markReady(): void {
    if (this.wantAttr === 'on') return;
    const token = ++this.readyToken;
    const finish = () => {
      if (token === this.readyToken && this.state === 'on') this.setAttr('on');
    };
    void domReady()
      .then(() => this.engine?.settled(1500))
      .then(finish);
    setTimeout(finish, 3000); // 안전장치: 무슨 일이 있어도 3초 뒤에는 걷는다
  }

  // ── 원래 어두운 사이트 감지 ─────────────────────────────────

  /**
   * 판정은 불러올 때(DOMContentLoaded, load) 하고, 그 뒤에는 사이트가 테마를 바꿨다는 신호가 있을 때만 다시 한다.
   * 스크롤하다 어두운 배너·푸터가 화면을 채운 순간 재면 밝은 사이트를 어둡다고 보고 테마를 걷어 버리기 때문이다
   */
  private armDetection(): void {
    if (this.detectArmed) return;
    this.detectArmed = true;
    const token = ++this.armToken;
    void domReady().then(() => {
      if (this.disposed || token !== this.armToken) return; // 그 사이 문서를 새로 씀
      this.detect(false);
      this.themeWatch = new MutationObserver((records) => {
        if (records.some(isThemeSignal)) this.scheduleDetect(true);
      });
      const opts = { attributes: true, attributeOldValue: true, attributeFilter: THEME_ATTRS };
      this.themeWatch.observe(document.documentElement, opts);
      if (document.body) this.themeWatch.observe(document.body, opts);
    });
    if (document.readyState !== 'complete') window.addEventListener('load', () => this.scheduleDetect(false), { once: true });
  }

  private scheduleDetect(signal: boolean): void {
    clearTimeout(this.detectTimer);
    this.detectTimer = window.setTimeout(() => this.detect(signal), 250);
  }

  /** signal: 불러온 뒤 테마 신호로 다시 잼. 이때 켜진 테마를 걷으려면 <html>·<body> 배경 자체도 어두워야 한다 */
  private detect(signal: boolean): void {
    const s = this.settings;
    if (!s || this.disposed) return;
    const decision = decide(s, this.host, prefersDark());
    if (!decision.active || decision.forced || !s.detectDarkSites) return;
    const measure = () => {
      const html = document.documentElement;
      const prev = html.getAttribute(ATTR);
      this.measuring = true;
      html.setAttribute(ATTR, 'off');
      try {
        const dark = measureDarkness().dark;
        return dark && signal && !this.darkSite ? rootIsDark() : dark;
      } finally {
        if (prev === null) html.removeAttribute(ATTR);
        else html.setAttribute(ATTR, prev);
        this.measuring = false;
      }
    };
    const dark = this.engine ? this.engine.suspend(measure) : measure();
    if (dark !== this.darkSite) {
      this.darkSite = dark;
      this.apply(s);
    }
  }
}

async function main(): Promise<void> {
  const html = document.documentElement;
  if (!html || !(html instanceof HTMLHtmlElement)) return; // XML·SVG 문서

  // 같은 페이지에 이전 버전(확장 재로드 전)의 content script 가 있으면 물러나게 한다
  document.dispatchEvent(new CustomEvent('dusk:takeover'));
  const controller = new PageController(topSiteKey());
  // 설정 화면(툴바 아이콘·단축키). background 가 최상위 프레임에만 보낸다
  const panel = new PanelOverlay(() => controller.filterOn);
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  let retired = false;

  const onMessage = (msg: Message, _sender: chrome.runtime.MessageSender, sendResponse: (r: unknown) => void) => {
    if (msg?.type === 'dusk:status') sendResponse(controller.status());
    else if (msg?.type === 'dusk:panel') sendResponse({ open: panel.toggle(msg.tabId) } satisfies PanelResponse);
    else if (msg?.type === 'dusk:panel-event') panel.handle(msg);
    return false;
  };
  const onStorage = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area !== 'local' || !changes[STORAGE_KEY]) return;
    settings = normalizeSettings(changes[STORAGE_KEY].newValue);
    apply();
  };
  const apply = () => {
    controller.apply(settings);
    panel.sync();
  };

  // 물러날 때 리스너도 모두 뗀다. 남겨 두면 같은 탭의 새 content script 와 함께 메시지에 답해
  // 설정 화면이 두 개 뜨거나 상태가 "준비 중…"에 멈춘다 (설치 직후 두 번 들어간 경우)
  document.addEventListener(
    'dusk:takeover',
    () => {
      retired = true;
      controller.dispose();
      panel.close();
      scheme.removeEventListener('change', apply);
      try {
        chrome.runtime.onMessage.removeListener(onMessage);
        chrome.storage.onChanged.removeListener(onStorage);
      } catch {
        // 확장을 다시 불러와 이전 컨텍스트가 무효가 된 경우: 리스너는 이미 죽었다
      }
    },
    { once: true },
  );

  chrome.runtime.onMessage.addListener(onMessage);

  let settings = await loadSettings();
  if (retired) return; // 설정을 읽는 사이 새 content script 가 들어왔다
  apply();
  chrome.storage.onChanged.addListener(onStorage);
  scheme.addEventListener('change', apply);
}

void main();
