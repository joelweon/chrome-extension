// 도구와 색 정의. 형광펜은 글자가 비치도록 밝은 페이지에서는 밝은 색(곱하기), 어두운 페이지에서는 짙은 색(밝게)을 쓴다.
import type { MessageKey } from '../shared/i18n';
import type { Shape } from './shapes';

/** 색 묶음과 선 층. 도형·글은 펜 색으로 펜 층에 그린다 */
export type InkTool = 'pen' | 'highlighter';
export type Tool = InkTool | 'eraser' | Shape | 'text';

/** 도구 막대 순서 = 숫자 키 순서 (1~7) */
export const TOOLS: Tool[] = ['pen', 'highlighter', 'eraser', 'rect', 'ellipse', 'arrow', 'text'];

export const isShape = (t: Tool): t is Shape => t === 'rect' || t === 'ellipse' || t === 'arrow';

/** 도구가 쓰는 색 묶음. 형광펜만 형광펜 색, 도형·글은 펜 색, 지우개는 직전 묶음(last) 그대로 */
export const inkOf = (t: Tool, last: InkTool): InkTool => (t === 'eraser' ? last : t === 'highlighter' ? 'highlighter' : 'pen');

/** 글: 크기·줄 높이(CSS px)와 글꼴. 입력란과 페이지에 남긴 글이 같은 값을 쓴다 */
export const TEXT = {
  size: 20,
  line: 25,
  weight: 600,
  font: 'system-ui, -apple-system, "Segoe UI", "Noto Sans KR", sans-serif',
};
/** 글자 둘레 테두리 굵기: 바탕색으로 둘러 페이지 글자 위에 써도 읽힌다 */
export const TEXT_HALO = 4;
export const haloOf = (dark: boolean) => (dark ? '#1f2328' : '#ffffff');

export interface Swatch {
  id: string;
  /** 색 이름 문구 (public/_locales) */
  name: MessageKey;
  color: string;
  /** 어두운 페이지에서 바꿔 쓸 색 (없으면 color) */
  onDark?: string;
}

export const PALETTE: Record<InkTool, Swatch[]> = {
  pen: [
    { id: 'red', name: 'colorRed', color: '#e5484d', onDark: '#ff6b70' },
    { id: 'blue', name: 'colorBlue', color: '#2f6feb', onDark: '#6aa1ff' },
    { id: 'green', name: 'colorGreen', color: '#1f9d55', onDark: '#4cc38a' },
    { id: 'ink', name: 'colorInk', color: '#1f2328', onDark: '#f2f2f2' },
  ],
  highlighter: [
    // onDark: 어두운 바탕(#121212~#2b2b2b)과 밝은 글자(#d4d4d4) 사이 대비가 5.5 이상 남는 가장 밝은 색
    { id: 'yellow', name: 'colorYellow', color: '#ffe14d', onDark: '#5c4c00' },
    { id: 'green', name: 'colorLime', color: '#a6ef7f', onDark: '#285712' },
    { id: 'pink', name: 'colorPink', color: '#ffa3d1', onDark: '#8a2b5b' },
    { id: 'blue', name: 'colorSky', color: '#93d2ff', onDark: '#165082' },
  ],
};

/** 선 굵기 (CSS px) */
export const WIDTH: Record<InkTool, number> = { pen: 2.5, highlighter: 18 };

/** 지우개 반지름 (CSS px) */
export const ERASER_RADIUS = 10;

export function swatchOf(tool: InkTool, id: string): Swatch {
  return PALETTE[tool].find((s) => s.id === id) ?? PALETTE[tool][0];
}

export const colorOf = (s: Swatch, dark: boolean) => (dark && s.onDark ? s.onDark : s.color);
