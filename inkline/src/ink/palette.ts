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

/** 색을 쓰지 않는 도구 (색 목록을 흐리게, 색을 고르면 직전 묶음의 펜·형광펜으로) */
export const isColorless = (t: Tool) => t === 'eraser' || t === 'hand';

/** 도구가 쓰는 색 묶음. 형광펜만 형광펜 색, 도형·글은 펜 색, 지우개·손은 직전 묶음(last) 그대로 */
export const inkOf = (t: Tool, last: InkTool): InkTool => (isColorless(t) ? last : t === 'highlighter' ? 'highlighter' : 'pen');

// ── 크기 ────────────────────────────────────────────────────────
/** 크기 묶음: 펜·도형은 선 굵기를 함께 쓴다. 형광펜은 선 굵기, 글은 글자 크기, 지우개는 반지름 */
export type SizeKind = 'pen' | 'highlighter' | 'text' | 'eraser';
export const SIZE_KINDS: SizeKind[] = ['pen', 'highlighter', 'text', 'eraser'];
export const sizeKindOf = (t: Tool): SizeKind => (t === 'highlighter' || t === 'text' || t === 'eraser' ? t : 'pen');

/** 크기 단계 (CSS px). 도구 막대의 크기 목록과 [ ] 키가 한 단계씩 고른다 */
export const SIZES: Record<SizeKind, number[]> = {
  pen: [1.5, 2.5, 4, 6, 9, 14],
  highlighter: [8, 12, 18, 26, 36, 48],
  text: [12, 16, 20, 28, 40, 56],
  eraser: [5, 10, 16, 24, 36, 50],
};
/** 처음 고른 단계: 크기를 고르기 전의 고정값 (펜 2.5, 형광펜 18, 글 20, 지우개 10) */
export const DEFAULT_SIZES: Record<SizeKind, number> = { pen: 1, highlighter: 2, text: 2, eraser: 1 };

/** 단계 → 크기. 범위 밖이면 가까운 끝 */
export const sizeOf = (kind: SizeKind, step: number): number => SIZES[kind][Math.max(0, Math.min(SIZES[kind].length - 1, step))];

/** 지금 크기 value 에서 dir(+1 크게, -1 작게) 한 단계. 단계 표에 없는 값이면 가장 가까운 단계에서 센다. 끝이면 그대로 */
export function stepSize(kind: SizeKind, value: number, dir: number): number {
  const list = SIZES[kind];
  let near = 0;
  list.forEach((v, i) => {
    if (Math.abs(v - value) < Math.abs(list[near] - value)) near = i;
  });
  return sizeOf(kind, near + dir);
}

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
