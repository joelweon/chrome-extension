// 계산된 CSS 색(getComputedStyle 결과)에서 밝기를 읽어 페이지가 어두운지 판단한다.
// 어두운 페이지에서는 형광펜을 곱하기(multiply) 대신 짙은 색을 밝게(lighten)로 칠해야 보인다.

export interface Shade {
  /** 상대 휘도 Y (0 검정 ~ 1 흰색) */
  luminance: number;
  alpha: number;
}

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const relLum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);

/** 0~255 RGB 픽셀 (이미지·화면 캡처에서 읽은 점) */
export const rgbShade = (r: number, g: number, b: number): Shade => ({ luminance: relLum(r / 255, g / 255, b / 255), alpha: 1 });

/** `1`, `50%`, 없음 → 0~1 */
function alphaOf(s: string | undefined): number {
  if (s === undefined || s === '') return 1;
  return s.endsWith('%') ? parseFloat(s) / 100 : parseFloat(s);
}

/**
 * Chrome 의 계산된 색 형식만 다룬다: `rgb()`/`rgba()`, `color(srgb …)`,
 * `oklch()`/`oklab()`, `lab()`/`lch()` (계산값에서 앞의 둘은 그대로 남는다). 모르면 null.
 */
export function parseCssColor(input: string): Shade | null {
  const s = input.trim().toLowerCase();
  if (s === 'transparent') return { luminance: 0, alpha: 0 };
  const m = /^([a-z]+)\((.*)\)$/.exec(s);
  if (!m) return null;
  const [, fn, body] = m;
  const [main, slash] = body.split('/');
  const parts = main.split(/[\s,]+/).filter(Boolean);
  if (fn === 'rgb' || fn === 'rgba') {
    const [r, g, b, a] = parts;
    const ch = (v: string) => (v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v) / 255);
    return { luminance: relLum(ch(r), ch(g), ch(b)), alpha: alphaOf(slash?.trim() ?? a) };
  }
  if (fn === 'color' && parts[0] === 'srgb') {
    const [, r, g, b] = parts.map(Number);
    return { luminance: relLum(r, g, b), alpha: alphaOf(slash?.trim()) };
  }
  if (fn === 'oklch' || fn === 'oklab') {
    // OKLab L 은 휘도의 세제곱근에 가깝다 (무채색에서 정확)
    const l = parts[0].endsWith('%') ? parseFloat(parts[0]) / 100 : parseFloat(parts[0]);
    return { luminance: l ** 3, alpha: alphaOf(slash?.trim()) };
  }
  if (fn === 'lab' || fn === 'lch') {
    const l = parseFloat(parts[0]); // CIE L* 0~100
    const f = (l + 16) / 116;
    return { luminance: l > 8 ? f ** 3 : l / 903.3, alpha: alphaOf(slash?.trim()) };
  }
  return null;
}

/** 이 휘도보다 어두우면 어두운 배경 (#777 ≈ 0.18) */
export const DARK_LUMINANCE = 0.18;

export const isDarkShade = (c: Shade) => c.luminance < DARK_LUMINANCE;

/**
 * 계산된 `filter` 값이 밝기를 뒤집는지 (필터 방식 다크 모드: `invert(1) hue-rotate(180deg)` 등).
 * invert 양이 0.5 이상인 함수가 홀수 개면 뒤집힌다. `invert()` 는 1, `invert(90%)` 는 0.9
 */
export function invertsColors(filter: string): boolean {
  let flips = 0;
  for (const m of filter.toLowerCase().matchAll(/invert\(\s*([\d.]*)(%?)\s*\)/g)) {
    const amount = m[1] === '' ? 1 : parseFloat(m[1]) / (m[2] ? 100 : 1);
    if (amount >= 0.5) flips++;
  }
  return flips % 2 === 1;
}

// ── #rrggbb 색 (도구 색·고른 색) ─────────────────────────────────
/** 색 고르기(input type=color)가 주는 꼴 */
export const isHexColor = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);

/** `#rrggbb` → [r, g, b] (0~1) */
export const hexRgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export const rgbHex = (c: number[]): string =>
  `#${c.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')}`;

/** WCAG 대비 (1~21) */
export function contrastRatio(a: number[], b: number[]): number {
  const [x, y] = [relLum(a[0], a[1], a[2]), relLum(b[0], b[1], b[2])];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
