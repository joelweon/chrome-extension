import { describe, expect, it } from 'vitest';
import { CUSTOM, DEFAULT_PT, PALETTE, SIZE_KINDS, SIZE_RANGE, clampPt, colorOf, customSwatch, darkHighlight, ptPx, pxPt, sizeKindOf, swatchOf, textMetrics } from './palette';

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

const PICKED = ['#ffe14d', '#ff0000', '#00ffff', '#ffffff', '#93d2ff', '#7f00ff'];

describe('어두운 페이지 형광펜 (lighten)', () => {
  for (const sw of [...PALETTE.highlighter, ...PICKED.map((hex) => customSwatch('highlighter', hex))]) {
    const ink = rgb(colorOf(sw, true));
    for (const bg of DARK_BACKGROUNDS) {
      it(`${sw.id} ${sw.color} on ${bg}: 칠한 곳의 글자 대비 4.5 이상, 배경과 구분 1.5 이상`, () => {
        const marked = lighten(ink, rgb(bg));
        expect(contrast(lighten(ink, rgb(LIGHT_TEXT)), marked)).toBeGreaterThanOrEqual(4.5);
        // 고른 색은 흰색처럼 무채색일 수 있다: 바탕과 구분은 기본색만 본다
        if (sw.id !== CUSTOM) expect(contrast(marked, rgb(bg))).toBeGreaterThanOrEqual(1.5);
      });
    }
    it(`${sw.id} ${sw.color}: 밝은 글자는 물들지 않는다 (모든 채널이 글자보다 어둡다)`, () => {
      expect(lighten(ink, rgb(LIGHT_TEXT))).toEqual(rgb(LIGHT_TEXT));
    });
  }
});

describe('고른 색', () => {
  it('펜은 어두운 페이지에서도 고른 색 그대로', () => {
    expect(colorOf(customSwatch('pen', '#ff8800'), true)).toBe('#ff8800');
  });
  it('형광펜: 이미 충분히 어두우면 그대로, 밝으면 색조를 두고 어둡게', () => {
    expect(darkHighlight('#5c4c00')).toBe('#5c4c00');
    const [r, g, b] = rgb(darkHighlight('#ff0000'));
    expect(r).toBeGreaterThan(0.4);
    expect(g + b).toBe(0);
  });
  it('custom id 는 고른 색, 고른 색이 없으면 첫 기본색', () => {
    expect(swatchOf('pen', CUSTOM, '#123456').color).toBe('#123456');
    expect(swatchOf('pen', CUSTOM, null).id).toBe('red');
    expect(swatchOf('highlighter', 'nope').id).toBe('yellow');
  });
  it('기본색은 다섯 개 (Q~T), 펜에는 검정·흰색', () => {
    expect(PALETTE.pen.map((s) => s.id)).toEqual(['red', 'blue', 'green', 'ink', 'white']);
    expect(PALETTE.highlighter).toHaveLength(5);
  });
});

describe('크기', () => {
  it('처음 크기는 범위 안, 예전 고정값과 가깝다 (펜 2.5·형광펜 18·글 20·지우개 10 px)', () => {
    for (const k of SIZE_KINDS) {
      const [min, max] = SIZE_RANGE[k];
      expect(DEFAULT_PT[k]).toBeGreaterThanOrEqual(min);
      expect(DEFAULT_PT[k]).toBeLessThanOrEqual(max);
    }
    expect(SIZE_KINDS.map((k) => pxPt([2.5, 18, 20, 10][SIZE_KINDS.indexOf(k)]))).toEqual(SIZE_KINDS.map((k) => DEFAULT_PT[k]));
  });
  it('pt ↔ px: 1pt = 4/3 px, 15pt 글은 20px', () => {
    expect(ptPx(15)).toBe(20);
    expect(ptPx(3)).toBe(4);
    expect(pxPt(20)).toBe(15);
    expect(pxPt(2.5)).toBe(2);
  });
  it('범위 밖·소수 pt 는 범위 안의 정수로', () => {
    expect(clampPt('pen', 0)).toBe(1);
    expect(clampPt('pen', 99)).toBe(20);
    expect(clampPt('text', 12.4)).toBe(12);
    expect(clampPt('highlighter', 2)).toBe(4);
  });
  it('도형은 펜 굵기를 함께 쓴다', () => {
    expect(['pen', 'rect', 'ellipse', 'arrow'].map((t) => sizeKindOf(t as never))).toEqual(['pen', 'pen', 'pen', 'pen']);
    expect(sizeKindOf('text')).toBe('text');
  });
  it('글: 20px 이면 줄 높이 25', () => {
    expect(textMetrics(20)).toEqual({ size: 20, line: 25 });
  });
});
