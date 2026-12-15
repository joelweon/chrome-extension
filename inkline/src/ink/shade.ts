// 형광펜 섞기 판정: 획이 지나간 바탕을 표본으로 모아 다수결로 밝은 바탕(곱하기)·어두운 바탕(밝게)을 고른다 (DOM 없음, 단위 테스트 대상).
// 한 점만 보면 검은 배지·이미지 속 글자 획 위에서 시작한 획 전체가 반대 방식이 되어, 나머지 바탕에서 안 보인다.
import { DARK_LUMINANCE, rgbShade } from './color';

/** 끄는 동안 이만큼(CSS px) 움직일 때마다 바탕 표본을 하나 더 본다 */
export const SAMPLE_GAP = 24;
/** 획 하나에서 보는 표본 수 상한 (긴 획도 판정 비용이 늘지 않게) */
export const MAX_SAMPLES = 40;
/** 그리는 중에 어두운 방식으로 바꾸려면 어두운 표본이 이만큼 더 많아야 한다 (경계 근처에서 색이 왔다 갔다 하지 않게) */
export const SWITCH_MARGIN = 2;

export interface Votes {
  dark: number;
  light: number;
}

/**
 * 어두운 방식(밝게 섞기)을 쓸지. 밝은 쪽으로 기운다: 어두운 표본이 적으면 대개 검은 배지·글자 위에서 시작한 획이고,
 * 밝은 방식은 어두운 곳에서 진짜 형광펜처럼 검게 남지만 어두운 방식은 밝은 곳에서 아예 사라진다.
 * 그리는 중: 밝은 쪽은 1표만 앞서도, 어두운 쪽은 SWITCH_MARGIN 표 앞서야 바꾼다. 다 그었으면 어두운 쪽이 더 많을 때만 어둡게.
 * 표본이 없으면(화면을 못 찍음 등) 지금 방식 그대로
 */
export function decide(dark: boolean, v: Votes, final: boolean): boolean {
  if (v.dark + v.light === 0) return dark;
  if (final) return v.dark > v.light;
  return dark ? v.light <= v.dark : v.dark >= v.light + SWITCH_MARGIN;
}

/** RGBA 픽셀들의 밝기(상대 휘도) 중앙값. 바탕이 글자 획보다 넓어 중앙값은 바탕 쪽이다. 불투명한 픽셀이 없으면 null */
export function medianLuminance(rgba: Uint8ClampedArray): number | null {
  const lums: number[] = [];
  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] >= 128) lums.push(rgbShade(rgba[i], rgba[i + 1], rgba[i + 2]).luminance);
  }
  if (!lums.length) return null;
  lums.sort((a, b) => a - b);
  return lums[lums.length >> 1];
}

/** 화면을 줄인 밝기 격자. 칸 하나가 cell×cell CSS px, lum 은 칸마다 상대 휘도 × 255 (가로줄 순서) */
export interface ShadeGrid {
  cell: number;
  w: number;
  h: number;
  lum: Uint8Array;
}

/** 줄인 화면 RGBA → 칸마다 밝기 바이트 */
export function lumBytes(rgba: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) {
    out[i] = Math.round(rgbShade(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]).luminance * 255);
  }
  return out;
}

/** 창 기준 (x, y) 칸이 어두운지. 격자 밖이면 null */
export function gridDark(g: ShadeGrid, x: number, y: number): boolean | null {
  const cx = Math.floor(x / g.cell);
  const cy = Math.floor(y / g.cell);
  if (cx < 0 || cy < 0 || cx >= g.w || cy >= g.h) return null;
  return g.lum[cy * g.w + cx] / 255 < DARK_LUMINANCE;
}
