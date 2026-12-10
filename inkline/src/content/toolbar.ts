// 그리기 모드 화면: 페이지 전체를 덮어 포인터를 받는 투명 판(surface)과 도구 막대, 글 입력란.
// 닫힌 shadow DOM 안에 두어 페이지 CSS·스크립트, 다른 확장의 색 바꾸기와 섞이지 않는다. DOM 은 문자열(innerHTML) 없이 만든다
// (Trusted Types 를 쓰는 페이지에서도 동작).
// 켜 있는 동안 판과 막대는 최상위 층(top layer)에 올린다: 모달 <dialog>·전체 화면 요소 위에서도 보이고 눌린다.
// 보통은 popover 로 올리고, 페이지의 모달 대화상자가 열려 있어 막혔으면(모달 밖은 inert) 감싼 <dialog> 를 모달로 띄워
// 그 위로 간다. popover 를 <dialog> 에 바로 달지 않는 까닭: dialog 는 popover 로 열어도 초점을 가져가 페이지 입력란의 초점을 뺏는다.
import { ERASER_RADIUS, PALETTE, TEXT, TOOLS, WIDTH, colorOf, haloOf, isShape, swatchOf, type InkTool, type Tool } from '../ink/palette';
import { setHostStyle } from './layer';
import { t, type MessageKey } from '../shared/i18n';

export interface ToolbarState {
  tool: Tool;
  inkTool: InkTool;
  colorId: string;
  dark: boolean;
  canUndo: boolean;
  hasInk: boolean;
}

export interface ToolbarHandlers {
  tool(t: Tool): void;
  color(tool: InkTool, id: string): void;
  undo(): void;
  clear(): void;
  close(): void;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** 색 버튼 순서대로의 키 (app.ts KEY_COLORS 와 같다) */
const SWATCH_KEYS = ['Q', 'W', 'E', 'R'];
const TOOL_TITLES: Record<Tool, MessageKey> = {
  pen: 'toolPen',
  highlighter: 'toolHighlighter',
  eraser: 'toolEraser',
  rect: 'toolRect',
  ellipse: 'toolEllipse',
  arrow: 'toolArrow',
  text: 'toolText',
};
/** 펜·형광펜·지우개 | 도형·글 */
const isMarkTool = (x: Tool) => x === 'pen' || x === 'highlighter' || x === 'eraser';
/** 글 입력란 안쪽 여백 (CSS px). 입력란 글자와 남긴 글이 같은 자리에 오게 위치를 이만큼 당긴다 */
const EDITOR_PAD = { x: 4, y: 2 };

// 24x24, 선 아이콘 (stroke=currentColor)
const ICONS = {
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  pen: 'M4 20l1.2-4.6L15.6 5a2.1 2.1 0 0 1 3 3L8.2 18.4zM13.5 7l3 3',
  highlighter: 'M14.5 4.5l5 5-7.5 7.5-5-5zM7 12l-2.5 2.5V18h3.5l2.5-2.5M4 21h7',
  eraser: 'M9 20h11M5.4 15.6l8.5-8.5a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 20H8.8zM9.5 11.5l5 5',
  rect: 'M4 6h16v12H4z',
  ellipse: 'M3 12a9 6.5 0 1 0 18 0a9 6.5 0 1 0-18 0',
  arrow: 'M5 19L19 5M10 5h9v9',
  text: 'M5 7V5h14v2M12 5v14M9 19h6',
  undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  clear: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  close: 'M6 6l12 12M18 6L6 18',
};

function icon(d: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

function button(name: string, title: string, iconPath: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.action = name;
  b.title = title;
  b.setAttribute('aria-label', title);
  b.append(icon(iconPath));
  b.addEventListener('click', onClick);
  return b;
}

/** 커서: 펜·형광펜은 실제 굵기와 색의 점, 도형은 그 색의 십자, 글은 I 자, 지우개는 지우는 범위의 원 */
function cursorFor(state: ToolbarState): string {
  const enc = (svg: string, half: number) =>
    `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${half} ${half}, crosshair`;
  if (state.tool === 'eraser') {
    const s = ERASER_RADIUS * 2 + 4;
    const c = s / 2;
    return enc(
      `<svg xmlns="${SVG_NS}" width="${s}" height="${s}"><circle cx="${c}" cy="${c}" r="${ERASER_RADIUS}" fill="rgba(255,255,255,.5)" stroke="#555" stroke-width="1.5"/></svg>`,
      c,
    );
  }
  if (state.tool === 'text') return 'text';
  const color = colorOf(swatchOf(state.inkTool, state.colorId), state.dark);
  if (isShape(state.tool)) {
    // 가운데를 비운 십자: 누를 곳이 가려지지 않는다. 흰 테두리로 어느 바탕에서나 보인다
    const lines = 'M11 2v6M11 14v6M2 11h6M14 11h6';
    return enc(
      `<svg xmlns="${SVG_NS}" width="22" height="22" fill="none" stroke-linecap="round"><path d="${lines}" stroke="#fff" stroke-width="4"/><path d="${lines}" stroke="${color}" stroke-width="2"/></svg>`,
      11,
    );
  }
  const r = Math.max(WIDTH[state.tool] / 2, 3);
  const s = Math.ceil(r * 2 + 4);
  const c = s / 2;
  const fillOpacity = state.tool === 'highlighter' ? 0.55 : 1;
  return enc(
    `<svg xmlns="${SVG_NS}" width="${s}" height="${s}"><circle cx="${c}" cy="${c}" r="${r}" fill="${color}" fill-opacity="${fillOpacity}" stroke="#fff" stroke-width="1"/></svg>`,
    c,
  );
}

const CSS = `
:host { all: initial; }
/* 최상위 층에 올라가는 판(.top popover)과 막혔을 때만 모달로 여는 감싸개(.modal dialog).
   popover·dialog 기본 스타일(inset·margin·border·background·overflow·크기 제한, 닫힌 dialog 의 display:none)을 지운다 */
.top, .modal { all: unset; display: block; position: fixed; inset: 0; pointer-events: none; }
.modal::backdrop { background: transparent; }
.surface {
  position: fixed; inset: 0; pointer-events: auto; touch-action: none;
  background: transparent; cursor: crosshair;
}
.bar {
  position: fixed; top: 12px; left: 50%; transform: translateX(-50%);
  display: flex; align-items: center; gap: 2px; padding: 4px;
  border-radius: 12px; pointer-events: auto; user-select: none;
  background: #ffffff; color: #1f2328;
  box-shadow: 0 6px 24px rgba(0,0,0,.18), 0 0 0 1px rgba(0,0,0,.08);
  font: 12px/1 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.bar.dark {
  background: #26282c; color: #e6e6e6;
  box-shadow: 0 6px 24px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.12);
}
.bar.moved { transform: none; }
button {
  all: unset; box-sizing: border-box; width: 32px; height: 32px; border-radius: 8px;
  display: grid; place-items: center; cursor: pointer; color: inherit;
}
button:hover { background: rgba(128,128,128,.16); }
button:focus-visible { outline: 2px solid #2f6feb; outline-offset: -2px; }
button[aria-pressed="true"] { background: rgba(47,111,235,.16); color: #2f6feb; }
.dark button[aria-pressed="true"] { background: rgba(106,161,255,.2); color: #8db8ff; }
button:disabled { opacity: .35; cursor: default; background: none; }
svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.grip { width: 18px; cursor: grab; display: grid; place-items: center; opacity: .55; }
.grip svg { stroke-width: 2.6; }
.grip:active { cursor: grabbing; }
.sep { width: 1px; height: 20px; margin: 0 4px; background: rgba(128,128,128,.3); }
.swatch span {
  width: 16px; height: 16px; border-radius: 50%; background: var(--c);
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.18);
}
.swatch[aria-pressed="true"] { background: none; }
.swatch[aria-pressed="true"] span { outline: 2px solid currentColor; outline-offset: 2px; }
.dark .swatch[aria-pressed="true"] span { outline-color: #e6e6e6; }
.swatches.dim { opacity: .5; }
/* 글 입력란: 쓴 만큼 늘어난다 (fit). 남길 글과 같은 글꼴·색, 둘레는 바탕색 그림자 */
.editor {
  position: fixed; box-sizing: border-box; margin: 0; border: 0; border-radius: 4px;
  padding: ${EDITOR_PAD.y}px ${EDITOR_PAD.x}px; resize: none; overflow: hidden; white-space: pre;
  pointer-events: auto; background: transparent; color: var(--c); caret-color: var(--c);
  outline: 1.5px dashed var(--c); outline-offset: 1px;
  font: ${TEXT.weight} ${TEXT.size}px/${TEXT.line}px ${TEXT.font};
  text-shadow: 0 0 2px var(--h), 0 0 2px var(--h), 0 0 2px var(--h);
}
`;

export class Toolbar {
  readonly host: HTMLElement;
  readonly surface: HTMLDivElement;
  /** 최상위 층에 올리는 판 (popover) */
  private readonly top: HTMLDivElement;
  /** 모달 대화상자에 막혔을 때만 모달로 여는 감싸개. 그 안의 popover 는 inert 가 되지 않는다 */
  private readonly modal: HTMLDialogElement;
  private readonly bar: HTMLDivElement;
  private readonly toolButtons = new Map<Tool, HTMLButtonElement>();
  private readonly swatchBox: HTMLDivElement;
  private readonly undoButton: HTMLButtonElement;
  private readonly clearButton: HTMLButtonElement;
  private swatchTool: InkTool | null = null;
  /** 글 입력란. 쓰는 동안만 보인다 */
  private readonly editor: HTMLTextAreaElement;

  constructor(private readonly on: ToolbarHandlers) {
    this.host = document.createElement('inkline-ui');
    setHostStyle(this.host, { display: 'none', position: 'fixed', inset: '0', 'z-index': '2147483647', 'pointer-events': 'none' });
    const root = this.host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS); // <style> 대신 constructable stylesheet: 페이지 CSP 와 무관
    root.adoptedStyleSheets = [sheet];

    this.top = document.createElement('div');
    this.top.className = 'top';
    this.top.setAttribute('popover', 'manual');
    this.modal = document.createElement('dialog');
    this.modal.className = 'modal';
    // 모달로 띄울 때 첫 버튼 대신 dialog 자체에 초점 (버튼에 초점 테두리가 생기지 않게)
    this.modal.autofocus = true;
    // 모달일 때 Esc 는 app.ts 가 keydown 에서 처리한다. 대화상자가 스스로 닫히지 않게
    this.modal.addEventListener('cancel', (e) => e.preventDefault());

    this.surface = document.createElement('div');
    this.surface.className = 'surface';

    this.bar = document.createElement('div');
    this.bar.className = 'bar';
    this.bar.setAttribute('role', 'toolbar');
    this.bar.setAttribute('aria-label', t('extName'));

    const grip = document.createElement('div');
    grip.className = 'grip';
    grip.title = t('grip');
    grip.append(icon(ICONS.grip));
    this.enableDrag(grip);

    for (const tool of TOOLS) this.toolButtons.set(tool, button(tool, t(TOOL_TITLES[tool]), ICONS[tool], () => on.tool(tool)));
    const toolGroup = (marks: boolean) => TOOLS.filter((x) => isMarkTool(x) === marks).map((x) => this.toolButtons.get(x)!);

    this.swatchBox = document.createElement('div');
    this.swatchBox.className = 'swatches';
    this.swatchBox.style.display = 'flex';

    this.undoButton = button('undo', t('undo'), ICONS.undo, () => on.undo());
    this.clearButton = button('clear', t('clearAll'), ICONS.clear, () => on.clear());
    const close = button('close', t('close'), ICONS.close, () => on.close());

    const sep = () => Object.assign(document.createElement('div'), { className: 'sep' });
    this.bar.append(grip, ...toolGroup(true), sep(), ...toolGroup(false), sep(), this.swatchBox, sep(), this.undoButton, this.clearButton, sep(), close);
    // 막대를 눌러도 초점을 가져가지 않는다: 쓰는 중에 색을 바꿔도 입력란에 계속 쓴다
    this.bar.addEventListener('mousedown', (e) => e.preventDefault());

    this.editor = document.createElement('textarea');
    this.editor.className = 'editor';
    this.editor.hidden = true;
    this.editor.rows = 1;
    this.editor.wrap = 'off';
    this.editor.spellcheck = false;
    this.editor.setAttribute('aria-label', t('toolText'));
    this.editor.addEventListener('input', () => this.fitEditor());
    this.top.append(this.surface, this.editor, this.bar);
    this.modal.append(this.top);
    root.append(this.modal);
  }

  attach(): void {
    if (!this.host.isConnected) document.documentElement.append(this.host);
  }

  show(): void {
    this.attach();
    this.host.style.setProperty('display', 'block', 'important');
    this.raise();
    this.clamp(); // 꺼 둔 사이 창 크기가 바뀌었을 수 있다
    addEventListener('resize', this.clamp);
  }

  hide(): void {
    removeEventListener('resize', this.clamp);
    this.lower();
    this.host.style.setProperty('display', 'none', 'important');
  }

  /** 최상위 층 맨 위로 다시 올린다 (나중에 보인 것이 위). 모달 대화상자에 막혔으면 모달로 */
  raise(): void {
    this.lower();
    this.top.showPopover();
    if (this.blocked()) {
      this.top.hidePopover();
      this.modal.showModal();
      this.top.showPopover();
    }
    // 판을 내렸다 올리면 초점이 빠진다
    if (!this.editor.hidden) this.editor.focus({ preventScroll: true });
  }

  /** 글 입력란을 띄운다. x·y 는 첫 줄 왼쪽 가운데의 화면 좌표 */
  openEditor(x: number, y: number): void {
    const e = this.editor;
    e.value = '';
    e.hidden = false;
    e.style.left = `${x - EDITOR_PAD.x}px`;
    e.style.top = `${y - TEXT.line / 2 - EDITOR_PAD.y}px`;
    this.fitEditor();
    e.focus({ preventScroll: true });
  }

  /** 입력란을 닫고 쓴 글을 돌려준다 */
  closeEditor(): string {
    const text = this.editor.value;
    this.editor.hidden = true;
    this.editor.value = '';
    return text;
  }

  /** 쓴 글 크기에 맞춘다 (최소 Chrome 120 이라 field-sizing 대신 잰다). 끝에 커서 자리 2px */
  private fitEditor(): void {
    const e = this.editor;
    e.style.width = '0';
    e.style.height = '0';
    e.style.width = `${e.scrollWidth + 2}px`;
    e.style.height = `${e.scrollHeight}px`;
  }

  private lower(): void {
    if (this.top.matches(':popover-open')) this.top.hidePopover();
    if (this.modal.open) this.modal.close();
  }

  /** 판이 눌리지 않는 상태: 나중에 열린 모달 대화상자가 위에 있어 우리 판이 inert. 닫힌 shadow 라 host 로 잡힌다 */
  blocked(): boolean {
    return document.elementFromPoint(innerWidth / 2, innerHeight / 2) !== this.host;
  }

  render(s: ToolbarState): void {
    for (const [t, b] of this.toolButtons) b.setAttribute('aria-pressed', String(s.tool === t));
    if (this.swatchTool !== s.inkTool) this.buildSwatches(s.inkTool);
    for (const b of this.swatchBox.querySelectorAll<HTMLButtonElement>('button')) {
      const sw = PALETTE[s.inkTool].find((x) => x.id === b.dataset.color)!;
      b.style.setProperty('--c', colorOf(sw, s.dark));
      b.setAttribute('aria-pressed', String(s.tool !== 'eraser' && sw.id === s.colorId));
    }
    this.swatchBox.classList.toggle('dim', s.tool === 'eraser');
    this.undoButton.disabled = !s.canUndo;
    this.clearButton.disabled = !s.hasInk;
    this.bar.classList.toggle('dark', s.dark);
    this.surface.style.cursor = cursorFor(s);
    this.editor.style.setProperty('--c', colorOf(swatchOf(s.inkTool, s.colorId), s.dark));
    this.editor.style.setProperty('--h', haloOf(s.dark));
  }

  destroy(): void {
    this.host.remove();
  }

  private buildSwatches(tool: InkTool): void {
    this.swatchTool = tool;
    const label = t(tool === 'pen' ? 'pen' : 'highlighter');
    this.swatchBox.replaceChildren(
      ...PALETTE[tool].map((sw, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'swatch';
        b.dataset.color = sw.id;
        b.title = t('swatchTitle', label, t(sw.name), SWATCH_KEYS[i]);
        b.setAttribute('aria-label', b.title);
        b.append(document.createElement('span'));
        b.addEventListener('click', () => this.on.color(tool, sw.id));
        return b;
      }),
    );
  }

  /** 옮긴 막대를 화면 안에 둔다 */
  private place(left: number, top: number): void {
    const r = this.bar.getBoundingClientRect();
    this.bar.classList.add('moved');
    this.bar.style.left = `${Math.max(0, Math.min(left, innerWidth - r.width))}px`;
    this.bar.style.top = `${Math.max(0, Math.min(top, innerHeight - r.height))}px`;
  }

  /** 창이 줄어 옮긴 막대가 밖으로 나갔으면 다시 안으로 (켜 있는 동안만 resize 를 듣는다) */
  private readonly clamp = (): void => {
    if (!this.bar.classList.contains('moved')) return;
    const r = this.bar.getBoundingClientRect();
    this.place(r.left, r.top);
  };

  /** 손잡이를 끌어 막대를 옮긴다. 화면 밖으로는 못 나간다 */
  private enableDrag(grip: HTMLElement): void {
    let start: { x: number; y: number; left: number; top: number } | null = null;
    grip.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const r = this.bar.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top };
      grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener('pointermove', (e) => {
      if (start) this.place(start.left + e.clientX - start.x, start.top + e.clientY - start.y);
    });
    const end = () => (start = null);
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
  }
}
