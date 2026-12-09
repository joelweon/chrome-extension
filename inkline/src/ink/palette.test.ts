import { describe, expect, it } from 'vitest';
import { PALETTE, colorOf } from './palette';

// 어두운 페이지의 형광펜은 짙은 색을 mix-blend-mode: lighten 으로 섞는다 (layer.ts).
// 채널마다 밝은 쪽이 남으므로 칠한 곳의 바탕 = max(형광색, 바탕), 글자 = max(형광색, 글자)
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = ([r, g, b]: number[]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a: number[], b: number[]) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const lighten = (top: number[], under: number[]) => top.map((v, i) => Math.max(v, under[i]));

const DARK_BACKGROUNDS = ['#121212', '#1e1f22', '#0d1117', '#2b2b2b'];
const LIGHT_TEXT = '#d4d4d4';

describe('어두운 페이지 형광펜 (lighten)', () => {
  for (const sw of PALETTE.highlighter) {
    const ink = rgb(colorOf(sw, true));
    for (const bg of DARK_BACKGROUNDS) {
      it(`${sw.id} on ${bg}: 칠한 곳의 글자 대비 4.5 이상, 배경과 구분 1.5 이상`, () => {
        const marked = lighten(ink, rgb(bg));
        expect(contrast(lighten(ink, rgb(LIGHT_TEXT)), marked)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(marked, rgb(bg))).toBeGreaterThanOrEqual(1.5);
      });
    }
    it(`${sw.id}: 밝은 글자는 물들지 않는다 (모든 채널이 글자보다 어둡다)`, () => {
      expect(lighten(ink, rgb(LIGHT_TEXT))).toEqual(rgb(LIGHT_TEXT));
    });
  }
});
