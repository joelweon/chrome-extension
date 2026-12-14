// 도구·색·크기 정의. 형광펜은 글자가 비치도록 밝은 페이지에서는 밝은 색(곱하기), 어두운 페이지에서는 짙은 색(밝게)을 쓴다.
import type { MessageKey } from '../shared/i18n';
import { contrastRatio, hexRgb, rgbHex } from './color';
import type { Shape } from './shapes';

/** 색 묶음과 선 층. 도형·글은 펜 색으로 펜 층에 그린다 */
export type InkTool = 'pen' | 'highlighter';
/** hand: 넣은 글자·도형·선을 끌어 옮긴다 (그리지 않는다) */
export type Tool = InkTool | 'eraser' | Shape | 'text' | 'hand';

/** 도구 막대 순서 = 숫자 키 순서 (1~8) */
export const TOOLS: Tool[] = ['pen', 'highlighter', 'eraser', 'rect', 'ellipse', 'arrow', 'text', 'hand'];

export const isShape = (t: Tool): t is Shape => t === 'rect' || t === 'ellipse' || t === 'arrow';

/** 반듯하게 고정할 수 있는 도구: 고른 도구를 한 번 더 누르면 켜고 끈다 (펜·형광펜은 직선, 사각형·원은 정사각형·정원, 화살표는 45°) */
export type LockTool = InkTool | Shape;
export const LOCK_TOOLS: LockTool[] = ['pen', 'highlighter', 'rect', 'ellipse', 'arrow'];
export const isLockable = (t: Tool): t is LockTool => t === 'pen' || t === 'highlighter' || isShape(t);

/** 색을 쓰지 않는 도구 (색 목록을 흐리게, 색을 고르면 직전 묶음의 펜·형광펜으로) */
export const isColorless = (t: Tool) => t === 'eraser' || t === 'hand';

/** 도구가 쓰는 색 묶음. 형광펜만 형광펜 색, 도형·글은 펜 색, 지우개·손은 직전 묶음(last) 그대로 */
export const inkOf = (t: Tool, last: InkTool): InkTool => (isColorless(t) ? last : t === 'highlighter' ? 'highlighter' : 'pen');

// ── 크기 ────────────────────────────────────────────────────────
/** 크기 묶음: 펜·도형은 선 굵기를 함께 쓴다. 형광펜은 선 굵기, 글은 글자 크기, 지우개는 반지름 */
export type SizeKind = 'pen' | 'highlighter' | 'text' | 'eraser';
export const SIZE_KINDS: SizeKind[] = ['pen', 'highlighter', 'text', 'eraser'];
export const sizeKindOf = (t: Tool): SizeKind => (t === 'highlighter' || t === 'text' || t === 'eraser' ? t : 'pen');

/** 크기는 pt 로 고르고 저장한다 (1pt = 4/3 CSS px). 도구 막대 − + 와 - + 키가 1pt 씩 바꾼다 */
export const PX_PER_PT = 4 / 3;
/** 크기 묶음마다 고를 수 있는 범위 [최소, 최대] (pt) */
export const SIZE_RANGE: Record<SizeKind, [number, number]> = {
  pen: [1, 20],
  highlighter: [4, 40],
  text: [8, 72],
  eraser: [4, 40],
};
/** 처음 크기 (pt): 펜 2(2.7px), 형광펜 14(18.7px), 글 15(20px), 지우개 8(반지름 10.7px) */
export const DEFAULT_PT: Record<SizeKind, number> = { pen: 2, highlighter: 14, text: 15, eraser: 8 };

/** pt → CSS px (선 굵기·글자 크기·지우개 반지름). 소수 둘째 자리까지 (2pt → 2.67) */
export const ptPx = (pt: number): number => Math.round(pt * PX_PER_PT * 100) / 100;
/** CSS px → 가장 가까운 pt (예전 단계 값이나 그려 둔 선의 굵기를 막대에 보일 때) */
export const pxPt = (px: number): number => Math.round(px / PX_PER_PT);
/** 범위 안의 정수 pt 로 */
export const clampPt = (kind: SizeKind, pt: number): number => {
  const [min, max] = SIZE_RANGE[kind];
  return Math.max(min, Math.min(max, Math.round(pt)));
};

// ── 글 ──────────────────────────────────────────────────────────
/** 글 글꼴. 입력란과 페이지에 남긴 글이 같은 값을 쓴다 */
export const TEXT_FONT = {
  weight: 600,
  family: 'system-ui, -apple-system, "Segoe UI", "Noto Sans KR", sans-serif',
};
/** 글자 크기에 따른 줄 높이 (20px 이면 25px).
 *  글자 둘레에 테두리를 두르지 않는다: 색을 페이지 밝기로 정하면 밝은 페이지 안의 어두운 영역(이미지·배너)에서 띠로 드러난다 */
export const textMetrics = (size: number) => ({ size, line: Math.round(size * 1.25) });

// ── 색 ──────────────────────────────────────────────────────────
export interface Swatch {
  id: string;
  /** 색 이름 문구 (public/_locales) */
  name: MessageKey;
  color: string;
  /** 어두운 페이지에서 바꿔 쓸 색 (없으면 color) */
  onDark?: string;
}

/** 묶음마다 기본색. 순서 = 색 키 순서 (Q W E R T) */
export const PALETTE: Record<InkTool, Swatch[]> = {
  pen: [
    { id: 'red', name: 'colorRed', color: '#e5484d', onDark: '#ff6b70' },
    { id: 'blue', name: 'colorBlue', color: '#2f6feb', onDark: '#6aa1ff' },
    { id: 'green', name: 'colorGreen', color: '#1f9d55', onDark: '#4cc38a' },
    // 검정·흰색은 어느 페이지에서나 그대로 (어두운 페이지에서 검정을 흰색으로 바꾸면 둘이 같아진다)
    { id: 'ink', name: 'colorInk', color: '#1f2328' },
    { id: 'white', name: 'colorWhite', color: '#ffffff' },
  ],
  highlighter: [
    // onDark: 어두운 바탕(#121212~#2b2b2b)과 밝은 글자(#d4d4d4) 사이 대비가 5.5 이상 남는 가장 밝은 색
    { id: 'yellow', name: 'colorYellow', color: '#ffe14d', onDark: '#5c4c00' },
    { id: 'green', name: 'colorLime', color: '#a6ef7f', onDark: '#285712' },
    { id: 'pink', name: 'colorPink', color: '#ffa3d1', onDark: '#8a2b5b' },
    { id: 'blue', name: 'colorSky', color: '#93d2ff', onDark: '#165082' },
    { id: 'orange', name: 'colorOrange', color: '#ffbc6b', onDark: '#7a3f00' },
  ],
};

/** 색 고르기로 고른 색의 id. 고른 값(#rrggbb)은 설정에 따로 둔다 */
export const CUSTOM = 'custom';

/** 어두운 페이지의 가장 밝은 바탕과 밝은 글자 (palette.test.ts 가 같은 값으로 본다) */
const DARK_BG = hexRgb('#2b2b2b');
const DARK_TEXT = hexRgb('#d4d4d4');

/**
 * 고른 형광펜 색의 어두운 페이지 짝. 밝게(lighten) 섞으면 채널마다 밝은 쪽이 남는다.
 * 채널 비율(색조)은 두고 어둡게 눌러, 밝은 글자를 물들이지 않고(모든 채널이 글자보다 어둡다)
 * 칠한 바탕과 글자의 대비가 4.5 이상 남는 가장 밝은 색을 고른다. 이미 그렇게 어두우면 그대로
 */
export function darkHighlight(hex: string): string {
  const c = hexRgb(hex);
  const scaled = (k: number) => c.map((v) => Math.floor(v * k * 255) / 255);
  const ok = (x: number[]) =>
    x.every((v, i) => v <= DARK_TEXT[i]) && contrastRatio(DARK_TEXT, x.map((v, i) => Math.max(v, DARK_BG[i]))) >= 4.5;
  if (ok(c)) return hex.toLowerCase();
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) / 2;
    if (ok(scaled(mid))) lo = mid;
    else hi = mid;
  }
  return rgbHex(scaled(lo));
}

/** 고른 색. 펜은 어느 페이지에서나 그대로, 형광펜은 어두운 페이지에서 짙은 짝으로 */
export function customSwatch(tool: InkTool, hex: string): Swatch {
  return { id: CUSTOM, name: 'colorCustom', color: hex, onDark: tool === 'highlighter' ? darkHighlight(hex) : undefined };
}

/** id 의 색. custom 이면 고른 색, 모르면 첫 색 */
export function swatchOf(tool: InkTool, id: string, custom?: string | null): Swatch {
  if (id === CUSTOM && custom) return customSwatch(tool, custom);
  return PALETTE[tool].find((s) => s.id === id) ?? PALETTE[tool][0];
}

export const colorOf = (s: Swatch, dark: boolean) => (dark && s.onDark ? s.onDark : s.color);
