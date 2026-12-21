// 그리기 모드 화면: 페이지 전체를 덮어 포인터를 받는 투명 판(surface)과 도구 막대, 글 입력란.
// 막대의 색은 드롭다운: 버튼을 누르면 목록이 막대 아래(막대가 화면 아래쪽이면 위)에 열린다.
// 색 목록 맨 아래는 색 고르기(input type=color, 브라우저의 색 선택 창)다. 크기는 − 2pt + (1pt 씩, 누르고 있으면 계속).
// 닫힌 shadow DOM 안에 두어 페이지 CSS·스크립트, 다른 확장의 색 바꾸기와 섞이지 않는다. DOM 은 문자열(innerHTML) 없이 만든다
// (Trusted Types 를 쓰는 페이지에서도 동작).
// 켜 있는 동안 판과 막대는 최상위 층(top layer)에 올린다: 모달 <dialog>·전체 화면 요소 위에서도 보이고 눌린다.
// 보통은 popover 로 올리고, 페이지의 모달 대화상자가 열려 있어 막혔으면(모달 밖은 inert) 감싼 <dialog> 를 모달로 띄워
// 그 위로 간다. popover 를 <dialog> 에 바로 달지 않는 까닭: dialog 는 popover 로 열어도 초점을 가져가 페이지 입력란의 초점을 뺏는다.
import { BMC_LOGO_PATHS, BMC_LOGO_TILE_PATHS, BMC_LOGO_TILE_VIEWBOX, BMC_LOGO_VIEWBOX } from './bmc-logo';
import {
  PALETTE,
  SIZE_RANGE,
  TEXT_FONT,
  TOOLS,
  colorOf,
  customSwatch,
  isColorless,
  isLockable,
  isShape,
  ptPx,
  sizeKindOf,
  swatchOf,
  textMetrics,
  type InkTool,
  type LockTool,
  type SizeKind,
  type Swatch,
  type Tool,
} from '../ink/palette';
import { LOUPE, loupeAt, loupeSource, type Rect } from '../ink/capture';
import type { Point } from '../ink/geometry';
import type { ShotInfo } from '../shared/messages';
import { drawThumb } from './image';
import { setHostStyle } from './layer';
import { t, type MessageKey } from '../shared/i18n';

export interface ToolbarState {
  tool: Tool;
  inkTool: InkTool;
  colorId: string;
  /** 지금 색 묶음에서 색 고르기로 고른 색 (없으면 null) */
  custom: string | null;
  /** 크기 묶음마다 고른 크기 (pt) */
  pt: Record<SizeKind, number>;
  /** − + 가 바꿀 크기: 지금 도구의 크기, 손으로 고른 것이 있으면 그것의 굵기·글자 크기. 바꿀 것이 없으면(손, 고른 것 없음) null */
  size: { kind: SizeKind; pt: number } | null;
  /** 도구마다 반듯하게 고정했는지. 켠 도구는 버튼 아이콘 아래에 짧은 선 */
  locked: Record<LockTool, boolean>;
  dark: boolean;
  /** 영역 캡처: 캡처 버튼을 눌러 사각형을 고르는 중 */
  capturing: boolean;
  /** 페이지 조작 모드: 판이 포인터를 받지 않는다. 눌린 도구 없이 보인다 */
  passing: boolean;
  canUndo: boolean;
  hasInk: boolean;
}

export interface ToolbarHandlers {
  tool(t: Tool): void;
  color(tool: InkTool, id: string): void;
  /** 색 고르기로 고른 색 (#rrggbb) */
  pick(tool: InkTool, hex: string): void;
  /** − +: dir -1 작게, +1 크게 (1pt). repeat: 누르고 있어서 반복된 것 (되돌리기는 누른 동안을 한 단위로) */
  size(dir: number, repeat: boolean): void;
  undo(): void;
  clear(): void;
  /** 캡처 버튼: 영역 고르기를 켜고 끈다 */
  capture(): void;
  /** 캡처 기록 목록 (최근 것부터). 목록을 열 때마다 묻는다 */
  shots(): Promise<ShotInfo[]>;
  /** 기록 한 장을 다시 클립보드로, save 면 파일로. 누른 순간 부른다 (클립보드는 사용자 동작 안에서 시작) */
  reuse(shot: ShotInfo, save: boolean): void;
  /** 기록 한 장의 원본 (크게 보기) */
  image(shot: ShotInfo): Promise<Blob>;
  /** 기록에서 한 장 지우기 */
  remove(shot: ShotInfo): Promise<void>;
  /** 캡처 기록 모두 지우기 */
  forget(): Promise<void>;
  close(): void;
}

interface Drop {
  wrap: HTMLDivElement;
  button: HTMLButtonElement;
  menu: HTMLDivElement;
  /** 버튼 안 얼굴 (지금 색 점) */
  face: HTMLSpanElement;
}

const SVG_NS = 'http://www.w3.org/2000/svg';
/** 기본색 순서대로의 키 (app.ts KEY_COLORS 와 같다) */
const SWATCH_KEYS = ['Q', 'W', 'E', 'R', 'T'];
const TOOL_TITLES: Record<Tool, MessageKey> = {
  pen: 'toolPen',
  highlighter: 'toolHighlighter',
  eraser: 'toolEraser',
  rect: 'toolRect',
  ellipse: 'toolEllipse',
  arrow: 'toolArrow',
  text: 'toolText',
  hand: 'toolHand',
};
/** 도구 묶음: 펜·형광펜·지우개 | 도형·글 | 손 */
const groupOf = (x: Tool) => (x === 'pen' || x === 'highlighter' || x === 'eraser' ? 0 : x === 'hand' ? 2 : 1);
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
  hand: 'M8 13V6.5a1.5 1.5 0 0 1 3 0V12M11 11.5V5a1.5 1.5 0 0 1 3 0v6.5M14 11.5V6.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-.5a6 6 0 0 1-4.6-2.2L3.6 15.4a1.5 1.5 0 0 1 2.3-1.9L8 15.5',
  undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  clear: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  close: 'M6 6l12 12M18 6L6 18',
  // 영역 캡처: 네 귀퉁이와 가운데 십자
  capture: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M12 9.5v5M9.5 12h5',
  save: 'M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  chevron: 'M7 10l5 5 5-5',
  // 크기 − +: 방향키(고른 것 옮기기)·색 목록의 꺾쇠와 헷갈리지 않게 빼기·더하기
  sizeDown: 'M6.5 12h11',
  sizeUp: 'M6.5 12h11M12 6.5v11',
};
/** 후원 링크 (도구 막대 끝 커피 아이콘) */
const DONATE_URL = 'https://buymeacoffee.com/joel.w';
/** 캡처 알림이 떠 있는 시간 (ms) */
const TOAST_MS = 4000;
/** − + 를 누르고 있으면 이만큼(ms) 뒤부터 REPEAT_MS 마다 1pt 씩 */
const REPEAT_DELAY_MS = 400;
const REPEAT_MS = 70;

function icon(d: string, size = 18): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

/** Buy Me a Coffee 공식 로고 (채움 여러 색, 선 아이콘이 아니다) */
function bmcLogo(viewBox: string, paths: readonly (readonly [string, string])[], className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add(className);
  for (const [d, fill] of paths) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', fill);
    svg.append(path);
  }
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

const currentSwatch = (s: ToolbarState): Swatch => swatchOf(s.inkTool, s.colorId, s.custom);

const svgCursor = (svg: string, half: number) =>
  `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${half} ${half}, crosshair`;

/** 가운데를 비운 십자: 누를 곳이 가려지지 않는다. 흰 테두리로 어느 바탕(회색 포함)에서나 보인다 */
function crossCursor(color: string): string {
  const lines = 'M11 2v6M11 14v6M2 11h6M14 11h6';
  return svgCursor(
    `<svg xmlns="${SVG_NS}" width="22" height="22" fill="none" stroke-linecap="round"><path d="${lines}" stroke="#fff" stroke-width="4"/><path d="${lines}" stroke="${color}" stroke-width="2"/></svg>`,
    11,
  );
}

/** 영역 캡처 커서. OS 기본 crosshair 는 Windows 에서 바탕색을 뒤집어 그려 회색 위에서 사라진다 */
const CAPTURE_CURSOR = crossCursor('#000');

/** 커서: 펜·형광펜은 실제 굵기와 색의 점, 도형은 그 색의 십자, 글은 I 자, 지우개는 지우는 범위의 원 (손은 setGrab) */
function cursorFor(state: ToolbarState): string {
  const size = ptPx(state.pt[sizeKindOf(state.tool)]);
  if (state.tool === 'eraser') {
    const s = size * 2 + 4;
    const c = s / 2;
    return svgCursor(
      `<svg xmlns="${SVG_NS}" width="${s}" height="${s}"><circle cx="${c}" cy="${c}" r="${size}" fill="rgba(255,255,255,.5)" stroke="#555" stroke-width="1.5"/></svg>`,
      c,
    );
  }
  if (state.tool === 'text') return 'text';
  const color = colorOf(currentSwatch(state), state.dark);
  if (isShape(state.tool)) return crossCursor(color);
  const r = Math.max(size / 2, 3);
  const s = Math.ceil(r * 2 + 4);
  const c = s / 2;
  const fillOpacity = state.tool === 'highlighter' ? 0.55 : 1;
  return svgCursor(
    `<svg xmlns="${SVG_NS}" width="${s}" height="${s}"><circle cx="${c}" cy="${c}" r="${r}" fill="${color}" fill-opacity="${fillOpacity}" stroke="#fff" stroke-width="1"/></svg>`,
    c,
  );
}

/** 확대 창 테두리 (CSS px) */
const LOUPE_BORDER = 2;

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
/* 페이지 조작 모드: 판을 지나 페이지가 포인터를 받는다 */
.surface.pass { pointer-events: none; }
/* 영역 캡처: 고르기 전에는 화면 전체를 어둡게, 끄는 동안은 고른 사각형 밖만 (.shot 의 그림자) */
.surface.capture { background: rgba(0,0,0,.28); }
.surface.capture.dragging { background: transparent; }
.shot {
  position: fixed; pointer-events: none; box-sizing: border-box;
  border: 1px solid rgba(255,255,255,.95); outline: 1px dashed rgba(0,0,0,.6); outline-offset: -1px;
  box-shadow: 0 0 0 100vmax rgba(0,0,0,.28);
}
.shot[hidden] { display: none; }
/* 캡처 확대 창: 커서 옆에서 커서 주변을 크게 (그림은 canvas, 크기는 LOUPE) */
.loupe {
  position: fixed; pointer-events: none; box-sizing: content-box; width: ${LOUPE.size}px; height: ${LOUPE.size}px;
  border: ${LOUPE_BORDER}px solid #fff; border-radius: 6px; background: #808080;
  box-shadow: 0 0 0 1px rgba(0,0,0,.55), 0 4px 14px rgba(0,0,0,.35);
}
.loupe[hidden] { display: none; }
/* 확대 창에 쓸 화면을 찍는 동안: 어둡게 덮은 판·고른 사각형·확대 창을 걷는다 (막대는 그대로라 깜빡이지 않는다) */
.top.bare .surface { background: transparent; }
.top.bare .shot, .top.bare .loupe { visibility: hidden; }
.shot .dims {
  position: absolute; left: 0; top: calc(100% + 6px); padding: 3px 6px; border-radius: 5px; white-space: nowrap;
  background: rgba(0,0,0,.72); color: #fff; font: 11px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
  font-variant-numeric: tabular-nums;
}
/* 캡처 결과 알림: 화면 아래 가운데 */
.toast {
  position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%);
  display: flex; align-items: center; gap: 10px; padding: 6px 6px 6px 14px; border-radius: 10px;
  pointer-events: auto; user-select: none; white-space: nowrap;
  background: #26282c; color: #f2f2f2; box-shadow: 0 6px 24px rgba(0,0,0,.3);
  font: 13px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.toast[hidden] { display: none; }
.toast button { width: auto; height: 28px; padding: 0 10px; border-radius: 7px; background: rgba(255,255,255,.12); }
.toast button:hover { background: rgba(255,255,255,.2); }
.toast button[hidden] { display: none; }
/* 캡처 기록 목록: 작은 그림 + 찍은 시각·크기, 줄 끝에 저장 */
.menu.shots { width: 340px; box-sizing: border-box; max-height: min(430px, 70vh); overflow-y: auto; }
.shot-row { display: flex; align-items: center; gap: 2px; }
.menu .shot-row .item { flex: 1; height: auto; padding: 4px; }
.shot-row canvas {
  flex: none; width: 96px; height: 58px; border-radius: 4px;
  background: rgba(128,128,128,.12); box-shadow: inset 0 0 0 1px rgba(128,128,128,.28);
}
.shot-row .meta { display: flex; flex-direction: column; gap: 4px; font-size: 12px; white-space: nowrap; }
.shot-row .meta small { font-size: 11px; opacity: .65; font-variant-numeric: tabular-nums; }
.menu .head {
  position: sticky; top: -4px; z-index: 1; margin: -4px -4px 0; padding: 8px 12px 6px; background: inherit;
  font-size: 12px; font-weight: 600; white-space: nowrap; opacity: .85;
}
.menu .empty { padding: 10px 8px; font-size: 12px; opacity: .65; white-space: nowrap; }
.menu .clear-shots { height: 30px; padding: 0 8px; width: auto; display: flex; align-items: center; font-size: 12px; }
.shot-row .acts { display: flex; flex: none; }
.shot-row .acts button { width: 28px; height: 28px; }
.shot-row .acts svg { width: 16px; height: 16px; }
/* 크게 보기: 어두운 바탕 가운데 원본, 아래에 복사·저장·삭제·닫기 */
.viewer {
  position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px;
  background: rgba(0,0,0,.72); pointer-events: auto; user-select: none;
  font: 13px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif;
}
.viewer[hidden] { display: none; }
.viewer canvas { flex: none; border-radius: 4px; background: #fff; box-shadow: 0 8px 32px rgba(0,0,0,.5); }
.viewer .bar2 {
  display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: 10px;
  background: #26282c; color: #f2f2f2; box-shadow: 0 6px 24px rgba(0,0,0,.5);
}
.viewer .bar2 .info { padding: 0 10px; font-size: 12px; opacity: .7; white-space: nowrap; font-variant-numeric: tabular-nums; }
.viewer .bar2 button { width: auto; padding: 0 10px; display: flex; gap: 6px; white-space: nowrap; }
.viewer .bar2 svg { width: 16px; height: 16px; }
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
/* 반듯하게 고정한 도구: 아이콘 아래 짧은 선 */
button[data-locked] { position: relative; }
button[data-locked="true"]::after {
  content: ""; position: absolute; left: 10px; right: 10px; bottom: 3px; height: 2px; border-radius: 1px; background: currentColor;
}
svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.grip { width: 18px; cursor: grab; display: grid; place-items: center; opacity: .55; }
.grip svg { stroke-width: 2.6; }
.grip:active { cursor: grabbing; }
/* 후원 링크: BMC 공식 로고 그대로 (막대 아이콘의 선 스타일을 받지 않게).
   밝은 막대는 배경 없는 로고, 어두운 막대는 남색 외곽선이 묻혀 공식 노란 배경판 로고 */
.coffee svg { stroke: none; }
.coffee .plain { width: auto; height: 20px; }
.coffee .tile { display: none; width: 22px; height: 22px; border-radius: 6px; background: #ffdd00; }
.dark .coffee .plain { display: none; }
.dark .coffee .tile { display: block; }
.sep { width: 1px; height: 20px; margin: 0 4px; background: rgba(128,128,128,.3); }
.dot {
  flex: none; width: 16px; height: 16px; border-radius: 50%; background: var(--c);
  box-shadow: inset 0 0 0 1px rgba(0,0,0,.18);
}
.dark .dot { box-shadow: inset 0 0 0 1px rgba(255,255,255,.3); }
.dot.ring { background: none; box-shadow: inset 0 0 0 1.5px currentColor; }
.rainbow { background: conic-gradient(#f44, #fc3, #4c6, #3cf, #46f, #c4f, #f44); }
/* 드롭다운: 버튼(얼굴 + 꺾쇠)과 그 아래 목록 */
.drop { position: relative; display: flex; }
.drop > button { width: 42px; display: flex; justify-content: center; gap: 3px; }
.drop > button[aria-expanded="true"] { background: rgba(128,128,128,.16); }
.drop > button .chev { flex: none; opacity: .6; stroke-width: 2.4; }
.drop.dim > button { opacity: .5; }
/* 캡처 버튼 + 꺾쇠: 한 덩어리로 붙인다. 아이콘은 캡처, 꺾쇠는 캡처 기록 목록 */
.drop.split > button[data-action="capture"] { width: 32px; border-radius: 8px 0 0 8px; }
.drop.split > button[data-action="history"] { width: 16px; border-radius: 0 8px 8px 0; }
.menu {
  position: absolute; top: calc(100% + 8px); left: 0; min-width: 172px; z-index: 1;
  display: flex; flex-direction: column; gap: 1px; padding: 4px; border-radius: 10px;
  background: #ffffff; color: #1f2328; font-size: 13px; line-height: 1.2;
  box-shadow: 0 6px 24px rgba(0,0,0,.18), 0 0 0 1px rgba(0,0,0,.08);
}
.dark .menu { background: #26282c; color: #e6e6e6; box-shadow: 0 6px 24px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.12); }
.menu[hidden] { display: none; }
.menu.up { top: auto; bottom: calc(100% + 8px); }
.menu.end { left: auto; right: 0; }
.menu .item { width: auto; height: 30px; display: flex; align-items: center; gap: 10px; padding: 0 8px; }
.menu .item[aria-checked="true"] { background: rgba(47,111,235,.16); }
.dark .menu .item[aria-checked="true"] { background: rgba(106,161,255,.2); }
.menu .name { flex: 1; white-space: nowrap; }
.menu kbd {
  font: inherit; font-size: 11px; min-width: 12px; padding: 2px 4px; border-radius: 4px; text-align: center;
  background: rgba(128,128,128,.16); opacity: .85;
}
.menu hr { all: unset; display: block; height: 1px; margin: 3px 2px; background: rgba(128,128,128,.3); }
.menu .hint { padding: 5px 8px 4px; font-size: 11px; opacity: .65; white-space: nowrap; }
/* 크기: − 2pt + */
.stepper { display: flex; align-items: center; }
.stepper button { width: 22px; }
.stepper button svg { stroke-width: 2.2; }
.stepper .value {
  min-width: 34px; text-align: center; font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap;
}
.stepper.dim .value { opacity: .45; }
/* 색 고르기: 투명한 input 이 줄 전체를 덮는다 (누르면 브라우저의 색 선택 창) */
.pick { position: relative; cursor: pointer; border-radius: 8px; }
.pick:hover { background: rgba(128,128,128,.16); }
.pick input {
  position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: 0; opacity: 0; cursor: pointer;
}
/* 글 입력란: 쓴 만큼 늘어난다 (fit). 남길 글과 같은 글꼴·색 */
.editor {
  position: fixed; box-sizing: border-box; margin: 0; border: 0; border-radius: 4px;
  padding: ${EDITOR_PAD.y}px ${EDITOR_PAD.x}px; resize: none; overflow: hidden; white-space: pre;
  pointer-events: auto; background: transparent; color: var(--c); caret-color: var(--c);
  outline: 1.5px dashed var(--c); outline-offset: 1px;
  font: ${TEXT_FONT.weight} var(--fs)/var(--lh) ${TEXT_FONT.family};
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
  private readonly colorDrop: Drop;
  /** 캡처 기록 목록 */
  private readonly historyDrop: Drop;
  /** 막대의 드롭다운들 (한 번에 하나만 열린다) */
  private readonly drops: Drop[];
  /** 기록 목록을 연 횟수: 늦게 온 답이 새로 연 목록을 덮지 않게 */
  private shotsAsk = 0;
  /** 크기 − 값 + */
  private readonly stepper: HTMLDivElement;
  private readonly sizeDown: HTMLButtonElement;
  private readonly sizeUp: HTMLButtonElement;
  private readonly sizeValue: HTMLSpanElement;
  /** − + 를 누르고 있는 동안의 반복 타이머 */
  private repeatTimer = 0;
  /** 색 목록의 기본색·고른 색 줄과 그 색 */
  private readonly colorItems = new Map<HTMLButtonElement, Swatch>();
  /** 색 목록을 만든 묶음·고른 색 (바뀌면 다시 만든다) */
  private colorsFor = '';
  /** 색 목록 맨 아래 색 고르기 (input type=color) */
  private readonly picker: HTMLInputElement;
  private readonly pickRow: HTMLLabelElement;
  private readonly undoButton: HTMLButtonElement;
  private readonly clearButton: HTMLButtonElement;
  private readonly captureButton: HTMLButtonElement;
  /** 끄는 동안 고른 사각형과 그 크기 글자 */
  private readonly shot: HTMLDivElement;
  private readonly shotDims: HTMLSpanElement;
  private readonly loupe: HTMLCanvasElement;
  /** 캡처 결과 알림: 글과 (있으면) 버튼 하나 */
  private readonly toastBox: HTMLDivElement;
  private readonly toastText: HTMLSpanElement;
  private readonly toastButton: HTMLButtonElement;
  private toastAction: (() => void) | null = null;
  /** 크게 보기: 원본을 그리는 canvas 와 그 아래 글·버튼. 보는 기록 (없으면 닫힘) */
  private readonly viewer: HTMLDivElement;
  private readonly viewCanvas: HTMLCanvasElement;
  private readonly viewInfo: HTMLSpanElement;
  private viewing: ShotInfo | null = null;
  private toastTimer = 0;
  /** 마지막으로 그린 상태 (목록을 누를 때 지금 묶음을 안다) */
  private state: ToolbarState | null = null;
  /** 손 도구 커서: 집을 수 있는 것 위 grab, 끄는 동안 grabbing, 그 밖 null (기본 화살표) */
  private grab: string | null = null;
  /** 글 입력란. 쓰는 동안만 보인다 */
  private readonly editor: HTMLTextAreaElement;
  /** 입력란 첫 줄 왼쪽 가운데의 화면 좌표 (글자 크기가 바뀌면 이 점에 맞춰 다시 놓는다) */
  private editorAt = { x: 0, y: 0 };
  private textLine = 0;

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
    const toolGroup = (g: number) => TOOLS.filter((x) => groupOf(x) === g).map((x) => this.toolButtons.get(x)!);

    this.colorDrop = this.makeDrop('color', Object.assign(document.createElement('span'), { className: 'dot' }));
    // 캡처 기록은 캡처 버튼에 붙은 꺾쇠: 무엇의 기록인지 자리로 보인다 (시계 아이콘은 되돌리기와 헷갈렸다)
    this.historyDrop = this.makeDrop('history');
    this.historyDrop.button.title = t('captureHistory');
    this.historyDrop.button.setAttribute('aria-label', t('captureHistory'));
    this.historyDrop.menu.classList.add('shots');
    this.historyDrop.wrap.classList.add('split');
    this.drops = [this.colorDrop, this.historyDrop];
    this.sizeDown = this.makeStep('size-down', t('sizeDown'), ICONS.sizeDown, -1);
    this.sizeUp = this.makeStep('size-up', t('sizeUp'), ICONS.sizeUp, 1);
    this.sizeValue = Object.assign(document.createElement('span'), { className: 'value' });
    this.stepper = document.createElement('div');
    this.stepper.className = 'stepper';
    this.stepper.dataset.action = 'size';
    this.stepper.append(this.sizeDown, this.sizeValue, this.sizeUp);
    this.picker = document.createElement('input');
    this.picker.type = 'color';
    this.picker.setAttribute('aria-label', t('pickColor'));
    // 색 선택 창을 닫을 때(고른 값이 바뀌었으면) 한 번. 끄는 동안 input 마다 저장하지 않는다
    this.picker.addEventListener('change', () => {
      if (this.state) on.pick(this.state.inkTool, this.picker.value.toLowerCase());
      this.closeMenus();
      if (!this.editor.hidden) this.editor.focus({ preventScroll: true }); // 색 선택 창이 가져간 초점을 입력란으로
    });
    this.pickRow = document.createElement('label');
    this.pickRow.className = 'item pick';
    this.pickRow.dataset.action = 'pick';
    this.pickRow.append(
      Object.assign(document.createElement('span'), { className: 'dot rainbow' }),
      Object.assign(document.createElement('span'), { className: 'name', textContent: t('pickColor') }),
      this.picker,
    );

    this.undoButton = button('undo', t('undo'), ICONS.undo, () => on.undo());
    this.clearButton = button('clear', t('clearAll'), ICONS.clear, () => on.clear());
    // 꺾쇠와 같은 묶음 안이라 막대의 '목록 밖 누르기'로 닫히지 않는다: 직접 닫는다
    this.captureButton = button('capture', t('capture'), ICONS.capture, () => {
      this.closeMenus();
      on.capture();
    });
    this.historyDrop.wrap.prepend(this.captureButton);
    const close = button('close', t('close'), ICONS.close, () => on.close());
    // 새 탭으로 연다. 그린 선과 막대는 그대로 둔다
    const coffee = button('coffee', t('donate'), '', () => {
      this.closeMenus();
      window.open(DONATE_URL, '_blank', 'noopener');
    });
    coffee.classList.add('coffee');
    coffee.replaceChildren(
      bmcLogo(BMC_LOGO_VIEWBOX, BMC_LOGO_PATHS, 'plain'),
      bmcLogo(BMC_LOGO_TILE_VIEWBOX, BMC_LOGO_TILE_PATHS, 'tile'),
    );

    const sep = () => Object.assign(document.createElement('div'), { className: 'sep' });
    this.bar.append(
      grip, ...toolGroup(0), sep(), ...toolGroup(1), sep(), ...toolGroup(2), sep(),
      this.colorDrop.wrap, this.stepper, sep(), this.undoButton, this.clearButton, sep(), this.historyDrop.wrap, sep(), coffee, close,
    );
    // 막대를 눌러도 초점을 가져가지 않는다: 쓰는 중에 색을 바꿔도 입력란에 계속 쓴다.
    // 색 고르기만 예외 (초점이 없으면 색 선택 창이 열리지 않는다)
    this.bar.addEventListener('mousedown', (e) => {
      if (e.target !== this.picker) e.preventDefault();
    });
    // 열린 목록 밖(막대의 다른 버튼)을 누르면 목록을 닫는다
    this.bar.addEventListener('pointerdown', (e) => {
      for (const d of this.drops) if (!d.menu.hidden && !d.wrap.contains(e.target as Node)) this.closeDrop(d);
    });

    this.editor = document.createElement('textarea');
    this.editor.className = 'editor';
    this.editor.hidden = true;
    this.editor.rows = 1;
    this.editor.wrap = 'off';
    this.editor.spellcheck = false;
    this.editor.setAttribute('aria-label', t('toolText'));
    this.editor.addEventListener('input', () => this.fitEditor());
    this.shot = document.createElement('div');
    this.shot.className = 'shot';
    this.shot.hidden = true;
    this.shotDims = Object.assign(document.createElement('span'), { className: 'dims' });
    this.shot.append(this.shotDims);
    this.loupe = Object.assign(document.createElement('canvas'), { className: 'loupe', hidden: true });

    this.toastBox = document.createElement('div');
    this.toastBox.className = 'toast';
    this.toastBox.setAttribute('role', 'status');
    this.toastBox.hidden = true;
    this.toastText = document.createElement('span');
    this.toastButton = document.createElement('button');
    this.toastButton.type = 'button';
    this.toastButton.dataset.action = 'toast';
    this.toastButton.addEventListener('click', () => {
      const act = this.toastAction;
      this.hideToast();
      act?.();
    });
    this.toastBox.append(this.toastText, this.toastButton);
    this.toastBox.addEventListener('mousedown', (e) => e.preventDefault()); // 입력란 초점을 뺏지 않게

    this.viewer = document.createElement('div');
    this.viewer.className = 'viewer';
    this.viewer.hidden = true;
    this.viewCanvas = document.createElement('canvas');
    this.viewInfo = Object.assign(document.createElement('span'), { className: 'info' });
    const viewBar = document.createElement('div');
    viewBar.className = 'bar2';
    const viewAct = (name: string, label: string, iconPath: string, run: (shot: ShotInfo) => void) => {
      const b = button(name, label, iconPath, () => this.viewing && run(this.viewing));
      b.append(Object.assign(document.createElement('span'), { textContent: label }));
      return b;
    };
    viewBar.append(
      this.viewInfo,
      viewAct('view-copy', t('captureCopy'), ICONS.copy, (shot) => this.on.reuse(shot, false)),
      viewAct('view-save', t('captureSave'), ICONS.save, (shot) => this.on.reuse(shot, true)),
      viewAct('view-delete', t('captureDelete'), ICONS.clear, (shot) => {
        this.closeViewer();
        void this.on.remove(shot).catch(() => {});
      }),
      viewAct('view-close', t('captureViewClose'), ICONS.close, () => this.closeViewer()),
    );
    this.viewer.append(this.viewCanvas, viewBar);
    // 그림·버튼 밖 어두운 곳을 누르면 닫는다
    this.viewer.addEventListener('click', (e) => {
      if (e.target === this.viewer) this.closeViewer();
    });
    this.viewer.addEventListener('mousedown', (e) => e.preventDefault());

    this.top.append(this.surface, this.shot, this.loupe, this.editor, this.bar, this.viewer, this.toastBox); // 알림은 크게 보기 위에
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
    this.closeMenus();
    this.stopRepeat();
    this.showShot(null);
    this.hideToast();
    removeEventListener('resize', this.clamp);
    this.lower();
    this.host.style.setProperty('display', 'none', 'important');
  }

  /** 최상위 층 맨 위로 다시 올린다 (나중에 보인 것이 위). 모달 대화상자에 막혔으면 모달로 */
  raise(): void {
    this.lower();
    this.top.showPopover();
    // 페이지 조작 모드는 모달로 띄우지 않는다: 모달이면 페이지가 inert 라 누를 수 없다 (판도 포인터를 받지 않아 blocked 로 잴 수 없다)
    if (!this.state?.passing && this.blocked()) {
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
    this.editorAt = { x, y };
    this.placeEditor();
    e.focus({ preventScroll: true });
  }

  /** 입력란을 첫 줄 가운데가 editorAt 에 오게 놓고 쓴 글 크기에 맞춘다 */
  private placeEditor(): void {
    const { x, y } = this.editorAt;
    this.editor.style.left = `${x - EDITOR_PAD.x}px`;
    this.editor.style.top = `${y - this.textLine / 2 - EDITOR_PAD.y}px`;
    this.fitEditor();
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

  /** 손 도구 커서를 바꾼다. 포인터가 움직일 때마다 불려서 막대 전체를 다시 그리지 않고 커서만 */
  setGrab(cursor: string | null): void {
    if (cursor === this.grab) return;
    this.grab = cursor;
    if (this.state?.tool === 'hand' && !this.state.capturing) this.surface.style.cursor = cursor ?? 'default';
  }

  /** 판이 눌리지 않는 상태: 나중에 열린 모달 대화상자가 위에 있어 우리 판이 inert. 닫힌 shadow 라 host 로 잡힌다 */
  blocked(): boolean {
    return document.elementFromPoint(innerWidth / 2, innerHeight / 2) !== this.host;
  }

  render(s: ToolbarState): void {
    this.state = s;
    for (const [t, b] of this.toolButtons) {
      b.setAttribute('aria-pressed', String(!s.passing && s.tool === t));
      if (isLockable(t)) b.dataset.locked = String(s.locked[t]);
    }
    const sw = currentSwatch(s);
    const color = colorOf(sw, s.dark);
    const colorless = isColorless(s.tool);
    // 색
    if (this.colorsFor !== `${s.inkTool}|${s.custom}`) this.buildColors(s.inkTool, s.custom);
    for (const [b, item] of this.colorItems) {
      b.style.setProperty('--c', colorOf(item, s.dark));
      b.setAttribute('aria-checked', String(!colorless && item.id === sw.id));
    }
    const label = t(s.inkTool === 'pen' ? 'pen' : 'highlighter');
    this.colorDrop.button.style.setProperty('--c', color);
    this.colorDrop.button.title = t('colorMenu', label, t(sw.name));
    this.colorDrop.wrap.classList.toggle('dim', colorless);
    // 크기: − 2pt + (바꿀 것이 없으면 흐리게)
    const size = s.size;
    const [min, max] = size ? SIZE_RANGE[size.kind] : [0, 0];
    this.sizeValue.textContent = `${size?.pt ?? s.pt[sizeKindOf(s.tool)]}pt`;
    this.stepper.title = t('sizeMenu');
    this.stepper.classList.toggle('dim', !size);
    this.sizeDown.disabled = !size || size.pt <= min;
    this.sizeUp.disabled = !size || size.pt >= max;
    if (this.sizeDown.disabled && this.sizeUp.disabled) this.stopRepeat();

    this.undoButton.disabled = !s.canUndo;
    this.clearButton.disabled = !s.hasInk;
    this.captureButton.setAttribute('aria-pressed', String(s.capturing));
    this.surface.classList.toggle('capture', s.capturing);
    this.surface.classList.toggle('pass', s.passing);
    this.bar.classList.toggle('dark', s.dark);
    this.surface.style.cursor = s.capturing ? CAPTURE_CURSOR : s.tool === 'hand' ? (this.grab ?? 'default') : cursorFor(s);
    // 글 입력란: 남길 글과 같은 색·크기 (쓰는 중에 크기를 바꾸면 첫 줄 자리에 맞춰 다시 놓는다)
    const text = textMetrics(ptPx(s.pt.text));
    const pen = colorOf(swatchOf('pen', s.colorId, s.custom), s.dark);
    const e = this.editor.style;
    e.setProperty('--c', pen);
    e.setProperty('--fs', `${text.size}px`);
    e.setProperty('--lh', `${text.line}px`);
    if (this.textLine !== text.line) {
      this.textLine = text.line;
      if (!this.editor.hidden) this.placeEditor();
    }
  }

  /** 열린 목록을 닫는다. 열려 있었으면 true (Esc·판 누르기가 닫기만 하고 끝나게) */
  closeMenus(): boolean {
    let was = this.closeViewer();
    for (const d of this.drops) {
      if (!d.menu.hidden) was = true;
      this.closeDrop(d);
    }
    return was;
  }

  destroy(): void {
    this.hideToast();
    this.host.remove();
  }

  /** 끄는 동안 고른 사각형 (화면 좌표). null 이면 숨긴다 */
  showShot(r: Rect | null): void {
    this.shot.hidden = !r;
    this.surface.classList.toggle('dragging', !!r);
    if (!r) return;
    Object.assign(this.shot.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.width}px`, height: `${r.height}px` });
    this.shotDims.textContent = `${Math.round(r.width)} × ${Math.round(r.height)}`;
  }

  /** 확대 창에 쓸 화면을 찍는 동안 어둡게 덮은 판·사각형·확대 창을 걷는다 */
  bare(on: boolean): void {
    this.top.classList.toggle('bare', on);
  }

  /** 캡처 확대 창: 찍어 둔 화면 img 에서 at(화면 좌표) 주변을 LOUPE.zoom 배로 그려 커서 옆에 띄운다. 둘 중 하나라도 없으면 숨긴다.
   *  가운데 칸이 커서 아래 픽셀이다 (흰·검은 테두리). 칸마다 옅은 격자. from: 끄는 중이면 누른 곳 (loupeAt) */
  showLoupe(img: ImageBitmap | null, at: Point | null, from?: Point): void {
    const c = this.loupe;
    c.hidden = !img || !at;
    if (!img || !at) return;
    const { size, zoom } = LOUPE;
    const cells = size / zoom;
    const dpr = devicePixelRatio || 1;
    const px = Math.round(size * dpr);
    if (c.width !== px) c.width = c.height = px;
    const pos = loupeAt(at, size + LOUPE_BORDER * 2, innerWidth, innerHeight, from);
    c.style.left = `${pos.x}px`;
    c.style.top = `${pos.y}px`;
    const g = c.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, px, px); // 창 밖(이미지 밖)은 비워 둔 회색 바탕
    g.imageSmoothingEnabled = false; // 픽셀을 뭉개지 않고 네모로 키운다
    const src = loupeSource(at, cells, img.width / innerWidth);
    g.drawImage(img, src.x, src.y, src.width, src.height, 0, 0, px, px);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.beginPath();
    for (let i = 1; i < cells; i++) {
      g.moveTo(i * zoom, 0);
      g.lineTo(i * zoom, size);
      g.moveTo(0, i * zoom);
      g.lineTo(size, i * zoom);
    }
    g.lineWidth = 1 / dpr;
    g.strokeStyle = 'rgba(128,128,128,.35)';
    g.stroke();
    const mid = Math.floor(cells / 2) * zoom;
    g.lineWidth = 3;
    g.strokeStyle = '#fff';
    g.strokeRect(mid - 0.5, mid - 0.5, zoom + 1, zoom + 1);
    g.lineWidth = 1;
    g.strokeStyle = '#000';
    g.strokeRect(mid - 0.5, mid - 0.5, zoom + 1, zoom + 1);
  }

  /** 찍는 동안 막대·판·알림을 숨긴다 (그린 선은 따로 있는 층이라 찍힌다). 자리와 상태는 그대로 */
  conceal(on: boolean): void {
    if (on) this.host.style.setProperty('visibility', 'hidden', 'important');
    else this.host.style.removeProperty('visibility');
  }

  /** 화면 아래에 알림. 버튼이 있으면 누를 수 있게 함께. 잠시 뒤 사라진다 */
  toast(text: string, act?: { label: string; run: () => void }): void {
    clearTimeout(this.toastTimer);
    this.toastText.textContent = text;
    this.toastButton.hidden = !act;
    this.toastButton.textContent = act?.label ?? '';
    this.toastAction = act?.run ?? null;
    this.toastBox.hidden = false;
    this.toastTimer = window.setTimeout(() => this.hideToast(), TOAST_MS);
  }

  /** 알림을 닫고 붙잡아 둔 동작(이미지)도 놓는다 */
  hideToast(): void {
    clearTimeout(this.toastTimer);
    this.toastBox.hidden = true;
    this.toastAction = null;
  }

  /** 드롭다운 하나: 버튼(얼굴 + 꺾쇠)을 누르면 목록을 열고 닫는다 */
  private makeDrop(name: string, ...face: Element[]): Drop {
    const wrap = document.createElement('div');
    wrap.className = 'drop';
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.action = name;
    button.setAttribute('aria-haspopup', 'menu');
    button.setAttribute('aria-expanded', 'false');
    const faceBox = document.createElement('span');
    faceBox.style.display = 'contents';
    faceBox.append(...face);
    const chev = icon(ICONS.chevron, 10);
    chev.classList.add('chev');
    button.append(faceBox, chev);
    const menu = document.createElement('div');
    menu.className = 'menu';
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    const drop = { wrap, button, menu, face: faceBox };
    button.addEventListener('click', () => (menu.hidden ? this.openDrop(drop) : this.closeDrop(drop)));
    wrap.append(button, menu);
    return drop;
  }

  /** 목록은 막대 아래로 연다. 막대가 화면 아래쪽에 있으면 위로, 오른쪽 끝에 걸리면 오른쪽에 맞춘다 */
  private openDrop(d: Drop): void {
    this.closeMenus();
    if (d === this.colorDrop && this.state) this.picker.value = currentSwatch(this.state).color; // 색 선택 창은 지금 색에서 시작
    if (d === this.historyDrop) this.loadShots();
    d.menu.hidden = false;
    d.button.setAttribute('aria-expanded', 'true');
    this.placeDrop(d);
  }

  /** 목록을 막대 아래(아래쪽이면 위)에, 오른쪽 끝에 걸리면 오른쪽에 맞춘다. 내용이 바뀌어 커지면 다시 부른다 */
  private placeDrop(d: Drop): void {
    if (d.menu.hidden) return;
    const bar = this.bar.getBoundingClientRect();
    d.menu.classList.toggle('up', bar.top + bar.height / 2 > innerHeight / 2);
    d.menu.classList.remove('end');
    if (d.menu.getBoundingClientRect().right > innerWidth - 4) d.menu.classList.add('end');
  }

  private closeDrop(d: Drop): void {
    d.menu.hidden = true;
    d.button.setAttribute('aria-expanded', 'false');
    if (d === this.historyDrop) {
      this.shotsAsk++;
      d.menu.replaceChildren(); // 닫으면 작은 그림을 놓는다 (열 때마다 새로 읽는다)
    }
  }

  /** 기록 한 장을 화면 가운데 크게 (원본 크기까지, 화면에 맞게 줄임). 그림은 canvas 에 그린다 (페이지 CSP 와 무관) */
  private openViewer(shot: ShotInfo): void {
    this.closeMenus();
    this.viewing = shot;
    const c = this.viewCanvas;
    c.width = shot.width;
    c.height = shot.height;
    // 찍은 이미지는 기기 픽셀: 화면에서 원본 크기(CSS px)는 배율로 나눈 것. 화면의 90%·78% 안으로
    const dpr = devicePixelRatio || 1;
    const s = Math.min(1 / dpr, (innerWidth * 0.9) / shot.width, (innerHeight * 0.78) / shot.height);
    c.style.width = `${Math.max(1, shot.width * s)}px`;
    c.style.height = `${Math.max(1, shot.height * s)}px`;
    this.viewInfo.textContent = `${shot.width} × ${shot.height}`;
    this.viewer.hidden = false;
    this.on.image(shot).then(
      async (blob) => {
        if (this.viewing !== shot) return;
        const bmp = await createImageBitmap(blob);
        if (this.viewing === shot) c.getContext('2d')?.drawImage(bmp, 0, 0);
        bmp.close();
      },
      () => {
        if (this.viewing === shot) this.closeViewer();
        this.toast(t('captureGone'));
      },
    );
  }

  /** 크게 보기를 닫고 원본 그림을 놓는다. 열려 있었으면 true */
  private closeViewer(): boolean {
    if (!this.viewing) return false;
    this.viewing = null;
    this.viewer.hidden = true;
    this.viewCanvas.width = 0; // 원본 크기의 그림 메모리를 바로 놓는다
    this.viewCanvas.height = 0;
    return true;
  }

  /** 캡처 기록 목록을 새로 읽어 채운다. 읽는 동안은 비워 두고, 그 사이 닫거나 다시 열었으면 버린다 */
  private loadShots(): void {
    const ask = ++this.shotsAsk;
    const menu = this.historyDrop.menu;
    menu.replaceChildren();
    const fill = (shots: ShotInfo[]) => {
      if (ask !== this.shotsAsk) return;
      const head = Object.assign(document.createElement('div'), { className: 'head', textContent: t('captureHistory') });
      if (!shots.length) {
        menu.replaceChildren(head, Object.assign(document.createElement('div'), { className: 'empty', textContent: t('captureHistoryEmpty') }));
        return;
      }
      const when = new Intl.DateTimeFormat(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      const rows = shots.map((shot) => {
        const row = document.createElement('div');
        row.className = 'shot-row';
        // 사진(줄)을 누르면 크게 보기. 복사·다운로드·삭제는 줄 끝 버튼
        const open = document.createElement('button');
        open.type = 'button';
        open.className = 'item';
        open.dataset.action = 'shot';
        open.dataset.id = String(shot.id);
        open.title = t('captureView');
        const canvas = document.createElement('canvas');
        canvas.width = 192;
        canvas.height = 116;
        void drawThumb(canvas, shot.thumb).catch(() => {});
        const meta = document.createElement('span');
        meta.className = 'meta';
        meta.append(
          Object.assign(document.createElement('span'), { textContent: when.format(shot.at) }),
          Object.assign(document.createElement('small'), { textContent: `${shot.width} × ${shot.height}` }),
        );
        open.append(canvas, meta);
        open.addEventListener('click', () => this.openViewer(shot));
        const acts = document.createElement('span');
        acts.className = 'acts';
        acts.append(
          button('shot-copy', t('captureCopy'), ICONS.copy, () => {
            this.closeMenus();
            this.on.reuse(shot, false);
          }),
          button('shot-save', t('captureSave'), ICONS.save, () => {
            this.closeMenus();
            this.on.reuse(shot, true);
          }),
          // 지워도 목록은 열어 둔다 (여러 장을 이어 지우게)
          button('shot-delete', t('captureDelete'), ICONS.clear, () => {
            void this.on.remove(shot).then(() => ask === this.shotsAsk && this.loadShots(), () => {});
          }),
        );
        row.append(open, acts);
        return row;
      });
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'clear-shots';
      clear.dataset.action = 'shots-clear';
      clear.textContent = t('captureHistoryClear');
      clear.addEventListener('click', () => void this.on.forget().then(() => ask === this.shotsAsk && fill([]), () => {}));
      menu.replaceChildren(head, ...rows, document.createElement('hr'), clear);
      this.placeDrop(this.historyDrop);
    };
    this.on.shots().then(fill, () => fill([]));
  }

  /** 색 목록: 기본색(줄 끝에 키), 고른 색(있으면), 색 고르기 */
  private buildColors(tool: InkTool, custom: string | null): void {
    this.colorsFor = `${tool}|${custom}`;
    this.colorItems.clear();
    const label = t(tool === 'pen' ? 'pen' : 'highlighter');
    const row = (sw: Swatch, key?: string) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'item swatch';
      b.dataset.color = sw.id;
      b.setAttribute('role', 'menuitemradio');
      b.title = key ? t('swatchTitle', label, t(sw.name), key) : t(sw.name);
      b.append(
        Object.assign(document.createElement('span'), { className: 'dot' }),
        Object.assign(document.createElement('span'), { className: 'name', textContent: t(sw.name) }),
      );
      if (key) b.append(Object.assign(document.createElement('kbd'), { textContent: key }));
      b.addEventListener('click', () => {
        this.closeMenus();
        this.on.color(tool, sw.id);
      });
      this.colorItems.set(b, sw);
      return b;
    };
    const rows: Element[] = PALETTE[tool].map((sw, i) => row(sw, SWATCH_KEYS[i]));
    if (custom) rows.push(row(customSwatch(tool, custom)));
    rows.push(document.createElement('hr'), this.pickRow);
    this.colorDrop.menu.replaceChildren(...rows);
  }

  /** − 또는 + 버튼: 누르면 1pt, 누르고 있으면 REPEAT_DELAY_MS 뒤부터 계속. 키보드(Enter·Space)는 click 으로 한 번 */
  private makeStep(name: string, title: string, iconPath: string, dir: number): HTMLButtonElement {
    const b = button(name, title, iconPath, () => {});
    b.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || b.disabled) return;
      this.stopRepeat();
      this.on.size(dir, false);
      const tick = () => {
        if (b.disabled) return this.stopRepeat(); // 끝에 닿아 꺼진 버튼은 pointerup 을 받지 못한다
        this.on.size(dir, true);
        this.repeatTimer = window.setTimeout(tick, REPEAT_MS);
      };
      this.repeatTimer = window.setTimeout(tick, REPEAT_DELAY_MS);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(type, () => this.stopRepeat());
    b.addEventListener('click', (e) => {
      if (e.detail === 0) this.on.size(dir, false); // 포인터로 누른 것은 pointerdown 에서 이미 바꿨다
    });
    return b;
  }

  private stopRepeat(): void {
    clearTimeout(this.repeatTimer);
    this.repeatTimer = 0;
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
