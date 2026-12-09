import { createColorTransformer, type ColorTransformer } from '../../color/transform';
import type { Theme } from '../../shared/settings';
import type { Engine } from '../engine';
import { generateRules, wrapImport, type GenerateEnv } from './generate';
import { clearInline, INLINE_ATTRIBUTES, INLINE_CSS, INLINE_SELECTOR, processInline } from './inline';
import { RemoteSheets } from './remote';

/** 우리가 넣은 <style> 표시 */
const OURS = 'data-dusk-style';
const OWNER_SELECTOR = 'style, link[rel~="stylesheet" i]';
const OWNER_ATTRIBUTES = ['media', 'disabled', 'rel', 'href'];
/** 페이지가 우리 요소를 계속 지우면 무한 반복하지 않도록 다시 넣는 횟수 제한 */
const MAX_RESTORE = 30;
/** 떨어져 나간 shadow root 를 놓아주기까지 기다리는 시간 (같은 작업 안에서 옮기는 요소는 그대로 둔다) */
const PRUNE_DELAY = 500;
/** CSSOM 변경 모으기: 보통은 다음 그리기 직전(requestAnimationFrame), 숨은 탭은 이 시간 뒤 */
const FLUSH_FALLBACK = 100;

type Owner = HTMLStyleElement | HTMLLinkElement | SVGStyleElement;
type Root = Document | ShadowRoot;

/** 페이지 스타일시트 하나(<style>·<link>)에 대한 덮어쓰기 */
interface Override {
  /** 바로 뒤에 넣은 <style>. 바꿀 색이 없으면 null */
  el: HTMLStyleElement | null;
  /** 마지막으로 변환한 원본 규칙 수와 첫·끝 규칙 (규칙이 뒤에 붙기만 했는지 알아본다). -1: 읽을 수 없는 시트 */
  count: number;
  first: CSSRule | null;
  last: CSSRule | null;
  /** 변환할 때의 환경 (테마가 바뀌면 뒤에 붙이기로 이어 가지 않는다) */
  env: GenerateEnv | null;
  /** insertRule 로 규칙을 더해 el.textContent 가 실제 규칙과 다르다 */
  appended: boolean;
}

interface RootState {
  root: Root;
  /** 문서만: 맨 앞 기본 <style>. shadow root 는 DOM 을 건드리지 않고 공유 시트(adoptedStyleSheets)를 쓴다 */
  base: HTMLStyleElement | null;
  overrides: Map<Owner, Override>;
  observer: MutationObserver;
  /** <link>·<style> 의 load/error (버블링하지 않아 root 에 캡처로 하나만 건다) */
  onLoad: (e: Event) => void;
}

/** 생성자 스타일시트(adoptedStyleSheets) 하나의 변환 결과. 같은 시트를 쓰는 모든 root 가 나눠 쓴다 */
interface Converted {
  sheet: CSSStyleSheet | null;
  text: string;
  epoch: number;
}

const isOwner = (n: Node): n is Owner =>
  n instanceof HTMLStyleElement || n instanceof SVGStyleElement || n instanceof HTMLLinkElement;
const isOurs = (el: Element) => el.hasAttribute(OURS);

// ── 엔진을 다시 만들어도 남기는 것 (끄고 다시 켜기를 빠르게) ─────────────
// content script 는 페이지마다 하나라서 페이지가 살아 있는 동안만 남는다.

interface ThemeCache {
  key: string;
  transformer: ColorTransformer;
  /** 규칙 객체별 변환 결과 */
  rules: WeakMap<CSSRule, string>;
  /** 교차 출처 CSS 주소별 변환 결과 */
  remoteText: Map<string, string>;
}
/** 마지막 테마 하나만 둔다 (밝기 슬라이더를 끌 때마다 쌓이지 않게) */
let themeCache: ThemeCache | null = null;

function cacheFor(theme: Theme): ThemeCache {
  const key = JSON.stringify(theme);
  if (themeCache?.key !== key) {
    themeCache = { key, transformer: createColorTransformer(theme), rules: new WeakMap(), remoteText: new Map() };
  }
  return themeCache;
}

/** 교차 출처 CSS 는 한 번만 받아 파싱한다. 규칙 객체가 같아야 위 캐시가 맞는다 */
const remote = new RemoteSheets();

/** shadow root 들이 함께 쓰는 인라인 덮어쓰기 시트 (테마와 무관해 하나면 된다) */
let shadowBaseSheet: CSSStyleSheet | null = null;
function shadowBase(): CSSStyleSheet {
  if (!shadowBaseSheet) {
    shadowBaseSheet = new CSSStyleSheet();
    shadowBaseSheet.replaceSync(INLINE_CSS);
  }
  return shadowBaseSheet;
}

/** 한 번이라도 shadow root 를 따라간 요소. 사용자 정의 요소가 아닌 host(div 등)를 다시 붙이거나
 *  엔진을 새로 만들 때 찾을 수 있게 (요소가 사라지면 같이 사라진다) */
const knownHosts = new WeakSet<Element>();

/** 페이지가 받기 시작한 교차 출처 CSS 를 우리도 같이 받기 시작한다 (다 받은 뒤 받으면 그만큼 늦다).
 *  crossorigin 속성이 있으면 CORS 로 읽을 수 있을 수 있어 받지 않는다 */
function prefetch(link: HTMLLinkElement): void {
  if (link.hasAttribute('crossorigin')) return;
  try {
    const url = new URL(link.href);
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== window.origin) remote.get(url.href, () => {});
  } catch {
    /* 잘못된 주소 */
  }
}

/**
 * 덮개: 켜는 순간부터 변환이 끝날 때까지 페이지를 기본 배경·글자색으로 덮는다 (깜빡임 방지 CSS 와 같은 모양).
 * 큰 사이트는 변환에 1초 넘게 걸려 그동안 흰 화면이 그대로 보였다. 컨트롤러가 <html data-dusk="on"> 을
 * 붙이는 순간(변환 완료) 효력이 없어진다.
 */
function coverCss(t: ColorTransformer): string {
  const border = t.css('#d0d7de', 'bd') ?? t.background;
  const on = 'html:not([data-dusk="on"])';
  return (
    `${on}{background-color:${t.background}!important;color-scheme:dark!important}\n` +
    `${on} body,${on} body :not(iframe,img,video,canvas,svg,svg *){background-color:${t.background}!important;border-color:${border}!important;color:${t.text}!important}`
  );
}

/** 같은 출처 @import 가 아직 받아지지 않았는지 (교차 출처는 cssRules 가 예외라 따로 처리된다) */
function hasPendingImport(sheet: CSSStyleSheet): boolean {
  try {
    for (const rule of Array.from(sheet.cssRules)) {
      if (!(rule instanceof CSSImportRule)) break; // @import 는 맨 앞에만 온다
      const child = rule.styleSheet;
      if (!child) return true;
      try {
        if (child.cssRules.length === 0) return true;
      } catch {
        /* 교차 출처 */
      }
    }
  } catch {
    /* 교차 출처 시트 */
  }
  return false;
}

/**
 * 동적 모드: 페이지의 모든 스타일시트·인라인 스타일·shadow root 를 따라가며
 * 색 선언만 다크 색으로 바꾼 덮어쓰기 스타일을 유지한다.
 */
export class DynamicEngine implements Engine {
  private transformer: ColorTransformer;
  private env: GenerateEnv;
  private remoteText: Map<string, string>;
  /** 문서에 붙어 있는 root 만 둔다. 떨어져 나간 shadow root 는 prune() 이 놓아준다 */
  private roots = new Map<Root, RootState>();
  private remote = remote;
  private cover: HTMLStyleElement | null = null;
  /** 덮개를 그린 뒤 첫 변환을 시작하기 전 */
  private starting = false;
  private remoteVisiting = new Set<string>();
  private loading = new Set<Owner>();
  /** load 가 이미 온 요소 (빈 @import 파일을 계속 '받는 중'으로 보지 않게) */
  private loadFired = new WeakSet<Owner>();
  private restoreCount = new WeakMap<Element, number>();
  /** 페이지 생성자 스타일시트 → 변환 시트. 페이지 시트가 사라지면 같이 사라진다 */
  private converted = new WeakMap<CSSStyleSheet, Converted>();
  /** 우리가 만든 변환 시트 (root 의 adoptedStyleSheets 에서 페이지 것과 가려낸다) */
  private ours = new WeakSet<CSSStyleSheet>();
  /** 테마나 생성자 스타일시트 내용이 바뀌면 올린다. 변환 시트는 epoch 마다 한 번만 다시 만든다 */
  private epoch = 0;
  // 다음 그리기 직전에 한꺼번에 처리할 것
  private dirtyOwners = new Set<Owner>();
  private dirtyAdopted = new Set<RootState>();
  private constructedDirty = false;
  private flushQueued = false;
  private pruneTimer = 0;
  /** 지금 생성 중인 대상 (교차 출처 CSS 가 도착하면 다시 처리할 대상) */
  private current: Owner | null = null;
  private running = false;
  private unlisten: Array<() => void> = [];

  constructor(theme: Theme) {
    const cache = cacheFor(theme);
    this.transformer = cache.transformer;
    this.remoteText = cache.remoteText;
    this.env = this.makeEnv(cache.rules);
  }

  get sheetCount(): number {
    let n = 0;
    for (const s of this.roots.values()) for (const ov of s.overrides.values()) if (ov.el) n++;
    return n + this.ourSheets().size;
  }

  get rootCount(): number {
    return this.roots.size;
  }

  start(): void {
    this.running = true;
    this.listen('dusk:cssom', (e) => {
      const target = e.composedPath()[0];
      if (target instanceof Document) {
        // 생성자 스타일시트가 바뀜: 어느 시트인지 몰라 쓰이는 시트를 모두 다시 본다 (시트마다 한 번, root 수와 무관)
        this.constructedDirty = true;
        this.schedule();
      } else if (target instanceof Node && isOwner(target)) {
        // CSS-in-JS 는 규칙을 하나씩 넣는다: 같은 프레임 안의 변경은 한 번에
        this.dirtyOwners.add(target);
        this.schedule();
      }
      // 그 밖(닫힌 shadow root 안의 <style> 은 host 로 보인다)은 우리가 따라갈 수 없는 곳이라 무시
    });
    this.listen('dusk:adopted', (e) => {
      const target = e.composedPath()[0];
      const state = target instanceof Document || target instanceof ShadowRoot ? this.roots.get(target) : undefined;
      if (state) this.markAdopted(state);
      else if (target instanceof ShadowRoot) {
        knownHosts.add(target.host); // 아직 문서 밖이면 붙을 때 삽입 감시가 찾도록
        this.attachRoot(target);
      }
    });
    this.listen('dusk:shadow', (e) => {
      const host = e.composedPath()[0];
      if (host instanceof Element && host.shadowRoot) this.attachRoot(host.shadowRoot);
    });
    this.showCover();
    // 첫 변환은 무거워(큰 사이트 1초+) 같은 작업 안에서 하면 덮개도 그려지지 않는다. 한 프레임 뒤에 시작한다
    this.starting = true;
    let begun = false;
    const begin = () => {
      if (begun) return;
      begun = true;
      this.starting = false;
      this.attachRoot(document);
    };
    requestAnimationFrame(() => setTimeout(begin));
    setTimeout(begin, 50); // 숨은 탭은 requestAnimationFrame 이 오지 않는다
  }

  update(theme: Theme): void {
    const cache = cacheFor(theme);
    this.transformer = cache.transformer;
    this.remoteText = cache.remoteText;
    this.env = this.makeEnv(cache.rules);
    this.epoch++;
    if (this.cover) this.cover.textContent = coverCss(this.transformer);
    for (const state of this.roots.values()) {
      if (state.base) state.base.textContent = this.baseCss();
      this.scan(state, state.root);
      this.markAdopted(state);
    }
  }

  stop(): void {
    this.running = false;
    this.starting = false;
    this.cover?.remove();
    this.cover = null;
    this.unlisten.splice(0).forEach((fn) => fn());
    clearTimeout(this.pruneTimer);
    this.pruneTimer = 0;
    for (const state of [...this.roots.values()]) this.release(state);
    this.roots.clear();
    this.loading.clear();
    this.dirtyOwners.clear();
    this.dirtyAdopted.clear();
  }

  suspend<T>(fn: () => T): T {
    const styles: HTMLStyleElement[] = this.cover ? [this.cover] : [];
    for (const s of this.roots.values()) {
      if (s.base) styles.push(s.base);
      for (const ov of s.overrides.values()) if (ov.el) styles.push(ov.el);
    }
    const sheets = this.ourSheets();
    const before = styles.map((el) => el.disabled);
    styles.forEach((el) => (el.disabled = true));
    sheets.forEach((sh) => (sh.disabled = true));
    try {
      return fn();
    } finally {
      styles.forEach((el, i) => (el.disabled = before[i]));
      sheets.forEach((sh) => (sh.disabled = false));
    }
  }

  async settled(timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while ((this.starting || this.flushQueued || this.loading.size > 0 || this.remote.pending > 0) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 30));
      for (const link of this.loading) if (!link.isConnected) this.loading.delete(link);
    }
  }

  // ── root(문서·shadow root) ────────────────────────────────

  private attachRoot(root: Root): void {
    if (!this.running || this.roots.has(root)) return;
    if (root instanceof ShadowRoot) {
      if (!root.host.isConnected) return; // 문서 밖 요소: 붙을 때 삽입 감시가 찾는다
      knownHosts.add(root.host);
    }
    let base: HTMLStyleElement | null = null;
    if (root instanceof Document) {
      base = document.createElement('style');
      base.setAttribute(OURS, 'base');
      base.textContent = this.baseCss();
    }
    const state: RootState = {
      root,
      base,
      overrides: new Map(),
      observer: new MutationObserver((records) => this.onMutations(state, records)),
      onLoad: (e) => this.onLoad(e),
    };
    this.roots.set(root, state);
    this.insertBase(state);
    root.addEventListener('load', state.onLoad, true);
    root.addEventListener('error', state.onLoad, true);
    state.observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...INLINE_ATTRIBUTES, ...OWNER_ATTRIBUTES],
    });
    this.scan(state, root);
    // shadow root 는 공유 인라인 시트를 붙여야 해서 늘 처리한다
    if (root instanceof ShadowRoot || root.adoptedStyleSheets.length) this.markAdopted(state);
  }

  /** root 에 넣은 것을 걷고 따라가기를 그만둔다 (끄기, 또는 host 가 문서에서 떨어져 나감) */
  private release(state: RootState): void {
    const { root } = state;
    state.observer.disconnect();
    root.removeEventListener('load', state.onLoad, true);
    root.removeEventListener('error', state.onLoad, true);
    state.base?.remove();
    for (const [owner, ov] of state.overrides) {
      ov.el?.remove();
      this.loading.delete(owner);
    }
    state.overrides.clear();
    const list = root.adoptedStyleSheets;
    if (list.some((s) => this.isOurSheet(s))) root.adoptedStyleSheets = list.filter((s) => !this.isOurSheet(s));
    clearInline(root);
    this.roots.delete(root);
    this.dirtyAdopted.delete(state);
  }

  /** 문서에서 떨어져 나간 shadow root 를 놓아준다 (무한 스크롤에서 지운 컴포넌트를 붙잡고 있지 않게) */
  private schedulePrune(): void {
    if (this.pruneTimer || this.roots.size < 2) return;
    this.pruneTimer = window.setTimeout(() => {
      this.pruneTimer = 0;
      if (!this.running) return;
      for (const state of [...this.roots.values()]) {
        if (state.root instanceof ShadowRoot && !state.root.host.isConnected) this.release(state);
      }
    }, PRUNE_DELAY);
  }

  private showCover(): void {
    this.cover = document.createElement('style');
    this.cover.setAttribute(OURS, 'cover');
    this.cover.textContent = coverCss(this.transformer);
    document.documentElement.append(this.cover);
  }

  private insertBase(state: RootState): void {
    // 기본 스타일은 페이지 스타일보다 앞에 둔다 (페이지 규칙이 이기는 '기본값' 역할)
    const base = state.base;
    const doc = state.root as Document;
    const parent = doc.head ?? doc.documentElement;
    if (base && parent && parent.firstChild !== base) parent.prepend(base);
  }

  private baseCss(): string {
    const t = this.transformer;
    return `@layer dusk-base{html{background-color:${t.background};color:${t.text};color-scheme:dark!important}}\n` + INLINE_CSS;
  }

  private stateFor(node: Node): RootState | undefined {
    return this.roots.get(node.getRootNode() as Root);
  }

  private scan(state: RootState, node: ParentNode): void {
    if (node instanceof Element) {
      if (isOwner(node)) this.processOwner(node, state);
      if (node.matches(INLINE_SELECTOR)) processInline(node, this.env.ctx);
    }
    if (!node.firstChild) {
      // 자식이 없는 컴포넌트를 다시 붙임 (attachShadow 가 다시 불리지 않아 훅이 알려 주지 않는다)
      if (node instanceof Element && node.shadowRoot) this.attachRoot(node.shadowRoot);
      return;
    }
    node.querySelectorAll<Owner>(OWNER_SELECTOR).forEach((el) => this.processOwner(el, state));
    node.querySelectorAll(INLINE_SELECTOR).forEach((el) => processInline(el, this.env.ctx));
    this.scanShadows(node);
  }

  private scanShadows(node: ParentNode): void {
    // shadow root 는 대부분 사용자 정의 요소(이름에 '-')에 붙는다. 나머지는 MAIN world 훅이 알려 주고,
    // 한 번 따라간 host 는 knownHosts 로 다시 찾는다
    if (node instanceof Element && node.shadowRoot) this.attachRoot(node.shadowRoot);
    const walker = document.createTreeWalker(node as Node, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) =>
        ((n as Element).localName.includes('-') || knownHosts.has(n as Element)) && (n as Element).shadowRoot
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP,
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) this.attachRoot((n as Element).shadowRoot!);
  }

  // ── 스타일시트 ────────────────────────────────────────────

  /** <link> 는 파일이, <style> 은 안의 @import 가 다 받아지면 load 가 온다 → 그때 다시 처리 */
  private onLoad(e: Event): void {
    const el = e.target;
    if (!(el instanceof Node) || !isOwner(el) || isOurs(el)) return;
    this.loadFired.add(el);
    this.loading.delete(el);
    const st = this.stateFor(el);
    if (st) this.processOwner(el, st);
  }

  private processOwner(el: Owner, state: RootState): void {
    if (!this.running || isOurs(el)) return;
    if (el instanceof HTMLLinkElement) {
      if (!/\bstylesheet\b/i.test(el.rel) || !el.isConnected) {
        this.removeOverride(state, el);
        return;
      }
      if (!el.sheet) {
        if (el.href) {
          this.loading.add(el);
          prefetch(el);
        }
        return;
      }
    }
    const sheet = el.sheet as CSSStyleSheet | null;
    if (!sheet) {
      this.removeOverride(state, el);
      return;
    }
    if (!this.loadFired.has(el) && hasPendingImport(sheet)) this.loading.add(el);
    else this.loading.delete(el);
    if (this.appendRules(state, el, sheet)) return;
    this.current = el;
    let rules: CSSRuleList | null = null;
    let text: string | null;
    try {
      rules = sheet.cssRules;
      text = generateRules(rules, this.env, sheet.href ?? document.baseURI);
    } catch {
      rules = null;
      text = sheet.href ? this.crossOrigin(sheet.href) : '';
    } finally {
      this.current = null;
    }
    this.writeOverride(state, el, text ?? '', sheet, rules);
  }

  /**
   * 지난번 뒤로 규칙이 덧붙기만 했으면(CSS-in-JS 가 insertRule 로 하나씩 넣는 흔한 경우) 새 규칙만 변환해
   * 덮어쓰기 시트에 insertRule 한다. 전체 텍스트를 다시 만들어 통째로 다시 파싱하지 않는다. 못 하면 false
   */
  private appendRules(state: RootState, owner: Owner, sheet: CSSStyleSheet): boolean {
    const ov = state.overrides.get(owner);
    if (!ov || ov.count < 0 || ov.env !== this.env || !owner.parentNode) return false;
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      return false;
    }
    const n = rules.length;
    if (n <= ov.count) return false; // 지우거나 바꿈: 전체를 다시
    if (ov.count > 0 && (rules[0] !== ov.first || rules[ov.count - 1] !== ov.last)) return false; // 중간에 끼워 넣음
    const target = ov.el ? ov.el.sheet : null;
    if (ov.el && !target) return false;
    const added: string[] = [];
    this.current = owner;
    try {
      for (let i = ov.count; i < n; i++) {
        const text = generateRules([rules[i]], this.env, sheet.href ?? document.baseURI);
        if (text) added.push(text);
      }
    } finally {
      this.current = null;
    }
    if (added.length) {
      if (!target) return false; // 덮어쓰기가 아직 없음: 새로 만든다 (작다)
      ov.appended = true; // 아래에서 실패해도 다음 전체 처리가 textContent 를 다시 쓴다
      try {
        for (const text of added) target.insertRule(text, target.cssRules.length);
      } catch {
        return false;
      }
    }
    ov.count = n;
    ov.first = rules[0];
    ov.last = rules[n - 1];
    if (ov.el) this.placeOverride(ov.el, owner, sheet);
    return true;
  }

  private writeOverride(state: RootState, owner: Owner, text: string, sheet: CSSStyleSheet, rules: CSSRuleList | null): void {
    let ov = state.overrides.get(owner);
    if (!owner.parentNode) {
      this.removeOverride(state, owner);
      return;
    }
    if (!ov) {
      ov = { el: null, count: 0, first: null, last: null, env: null, appended: false };
      state.overrides.set(owner, ov);
    }
    ov.count = rules ? rules.length : -1;
    ov.first = rules?.length ? rules[0] : null;
    ov.last = rules?.length ? rules[rules.length - 1] : null;
    ov.env = this.env;
    if (!text) {
      ov.el?.remove();
      ov.el = null;
      ov.appended = false;
      return;
    }
    if (!ov.el) {
      ov.el = document.createElement('style');
      ov.el.setAttribute(OURS, 'override');
    }
    if (ov.appended || ov.el.textContent !== text) ov.el.textContent = text;
    ov.appended = false;
    this.placeOverride(ov.el, owner, sheet);
  }

  private placeOverride(el: HTMLStyleElement, owner: Owner, sheet: CSSStyleSheet): void {
    const media = owner.getAttribute('media');
    if (media) {
      if (el.getAttribute('media') !== media) el.setAttribute('media', media);
    } else if (el.hasAttribute('media')) el.removeAttribute('media');
    if (owner.nextSibling !== el) owner.after(el);
    el.disabled = sheet.disabled;
  }

  private removeOverride(state: RootState, owner: Owner): void {
    state.overrides.get(owner)?.el?.remove();
    state.overrides.delete(owner);
    this.loading.delete(owner);
  }

  /** 교차 출처 CSS: 준비됐으면 덮어쓰기 텍스트, 아니면 가져오기를 걸고 null */
  private crossOrigin(href: string): string | null {
    const target = this.current;
    const entry = this.remote.get(href, () => this.requeue(target));
    if (entry.state !== 'done' || !entry.sheet) return null;
    const cached = this.remoteText.get(href);
    if (cached !== undefined) return cached;
    if (this.remoteVisiting.has(href)) return '';
    this.remoteVisiting.add(href);
    let complete = true;
    let text = '';
    for (const imp of entry.imports) {
      const inner = this.crossOrigin(imp.href);
      if (inner === null) complete = false;
      text += wrapImport(inner ?? '', imp.condition);
    }
    text += generateRules(entry.sheet.cssRules, this.env, href);
    this.remoteVisiting.delete(href);
    if (complete) this.remoteText.set(href, text);
    return text;
  }

  private requeue(target: Owner | null): void {
    if (!this.running || !target?.isConnected) return;
    const state = this.stateFor(target);
    if (state) this.processOwner(target, state);
  }

  // ── 모아서 처리 ───────────────────────────────────────────

  /** 다음 그리기 직전에 한 번 처리한다 (같은 프레임의 insertRule 수백 번 → 한 번) */
  private schedule(): void {
    if (this.flushQueued) return;
    this.flushQueued = true;
    const run = () => {
      if (this.flushQueued) this.flush();
    };
    requestAnimationFrame(run);
    setTimeout(run, FLUSH_FALLBACK); // 숨은 탭은 requestAnimationFrame 이 오지 않는다
  }

  private flush(): void {
    this.flushQueued = false;
    if (!this.running) return;
    const owners = [...this.dirtyOwners];
    this.dirtyOwners.clear();
    for (const el of owners) {
      const state = el.isConnected ? this.stateFor(el) : undefined;
      if (state) this.processOwner(el, state);
    }
    if (this.constructedDirty) {
      this.constructedDirty = false;
      this.epoch++;
      for (const state of this.roots.values()) if (state.root.adoptedStyleSheets.length) this.dirtyAdopted.add(state);
    }
    const dirty = [...this.dirtyAdopted];
    this.dirtyAdopted.clear();
    dirty.forEach((s) => this.processAdopted(s));
  }

  // ── adoptedStyleSheets ───────────────────────────────────

  private markAdopted(state: RootState): void {
    this.dirtyAdopted.add(state);
    this.schedule();
  }

  private isOurSheet(s: CSSStyleSheet): boolean {
    return s === shadowBaseSheet || this.ours.has(s);
  }

  /** 지금 root 들에 붙어 있는 우리 시트 */
  private ourSheets(): Set<CSSStyleSheet> {
    const out = new Set<CSSStyleSheet>();
    for (const s of this.roots.values()) for (const sh of s.root.adoptedStyleSheets) if (this.isOurSheet(sh)) out.add(sh);
    return out;
  }

  /**
   * root 의 adoptedStyleSheets 를 [페이지 시트, 그 변환 시트, …, (shadow root 면) 공유 인라인 시트] 로 맞춘다.
   * 변환 시트는 페이지 시트마다 하나라, 같은 시트를 쓰는 컴포넌트 천 개도 변환·파싱은 한 번이다
   */
  private processAdopted(state: RootState): void {
    if (!this.running || this.roots.get(state.root) !== state) return;
    const { root } = state;
    const list = root.adoptedStyleSheets;
    const next: CSSStyleSheet[] = [];
    for (const sheet of list) {
      if (this.isOurSheet(sheet)) continue;
      next.push(sheet);
      const conv = this.convertAdopted(sheet);
      if (conv) next.push(conv);
    }
    if (root instanceof ShadowRoot) next.push(shadowBase());
    if (next.length !== list.length || next.some((s, i) => s !== list[i])) root.adoptedStyleSheets = next;
  }

  private convertAdopted(sheet: CSSStyleSheet): CSSStyleSheet | null {
    let entry = this.converted.get(sheet);
    if (entry?.epoch === this.epoch) return entry.sheet;
    let text = '';
    try {
      text = generateRules(sheet.cssRules, this.env, sheet.href ?? document.baseURI);
    } catch {
      /* 읽을 수 없는 시트는 건너뛴다 */
    }
    if (!entry) {
      entry = { sheet: null, text: '', epoch: this.epoch };
      this.converted.set(sheet, entry);
    }
    entry.epoch = this.epoch;
    if (text !== entry.text) {
      if (!entry.sheet) {
        entry.sheet = new CSSStyleSheet();
        this.ours.add(entry.sheet);
      }
      entry.sheet.replaceSync(text);
      entry.text = text;
    }
    return entry.sheet;
  }

  // ── 변이 감시 ─────────────────────────────────────────────

  private onMutations(state: RootState, records: MutationRecord[]): void {
    if (!this.running) return;
    if (!chrome.runtime?.id) {
      // 확장이 다시 로드되어 이 content script 는 고아가 됐다: 흔적을 지우고 물러난다
      this.stop();
      return;
    }
    const owners = new Set<Owner>();
    const inline = new Set<Element>();
    const subtrees = new Set<Element>();
    let removed = false;
    for (const r of records) {
      if (r.type === 'attributes') {
        const el = r.target as Element;
        if (isOwner(el) && OWNER_ATTRIBUTES.includes(r.attributeName!)) owners.add(el);
        else if (!isOurs(el)) inline.add(el);
        continue;
      }
      const parent = r.type === 'characterData' ? r.target.parentNode : r.target;
      if (parent && isOwner(parent) && !isOurs(parent as Element)) owners.add(parent as Owner);
      if (r.type !== 'childList') continue;
      r.addedNodes.forEach((n) => {
        if (n instanceof Element && !isOurs(n)) subtrees.add(n);
      });
      r.removedNodes.forEach((n) => {
        if (!(n instanceof Element)) return;
        if (isOurs(n)) {
          this.restore(state, n);
          return;
        }
        removed = true;
        if (isOwner(n)) this.removeOverride(state, n);
        else if (n.firstElementChild) n.querySelectorAll<Owner>(OWNER_SELECTOR).forEach((o) => this.removeOverride(state, o));
      });
    }
    // <head> 를 통째로 바꾸면 안에 있던 기본 스타일도 같이 빠진다 (직접 지운 것이 아니라 위에서 못 본다)
    if (state.base && !state.base.isConnected) this.restore(state, state.base);
    if (removed) this.schedulePrune();
    for (const el of subtrees) if (el.isConnected) this.scan(state, el);
    for (const el of owners) if (el.isConnected) this.processOwner(el, state);
    for (const el of inline) if (el.isConnected) processInline(el, this.env.ctx);
  }

  /** 페이지가 우리 <style> 을 지웠을 때 (예: SPA 가 head 를 다시 그림) */
  private restore(state: RootState, el: Element): void {
    const n = (this.restoreCount.get(el) ?? 0) + 1;
    this.restoreCount.set(el, n);
    if (n > MAX_RESTORE) return;
    if (el === state.base) {
      this.insertBase(state);
      return;
    }
    for (const [owner, ov] of state.overrides) {
      if (ov.el === el) {
        if (owner.isConnected) owner.after(el);
        else state.overrides.delete(owner);
        return;
      }
    }
  }

  private makeEnv(cache: WeakMap<CSSRule, string>): GenerateEnv {
    return {
      ctx: { transformer: this.transformer },
      cache,
      crossOrigin: (href) => this.crossOrigin(href),
    };
  }

  private listen(type: string, fn: (e: Event) => void): void {
    document.addEventListener(type, fn, true);
    this.unlisten.push(() => document.removeEventListener(type, fn, true));
  }
}
