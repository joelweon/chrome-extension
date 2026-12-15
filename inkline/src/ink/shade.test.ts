import { describe, expect, it } from 'vitest';
import { decide, gridDark, lumBytes, medianLuminance, SWITCH_MARGIN, type ShadeGrid } from './shade';

const rgba = (...px: [number, number, number, number][]) => new Uint8ClampedArray(px.flat());

describe('decide', () => {
  it('그리는 중: 밝은 쪽은 1표만 앞서도 바꾼다', () => {
    // 검은 배지에서 시작(어두움 1) → 흰 바탕 표본이 늘어난다
    expect(decide(true, { dark: 1, light: 1 }, false)).toBe(true);
    expect(decide(true, { dark: 1, light: 2 }, false)).toBe(false);
  });
  it('그리는 중: 어두운 쪽은 SWITCH_MARGIN 표 앞서야 바꾼다', () => {
    expect(decide(false, { dark: 1 + SWITCH_MARGIN - 1, light: 1 }, false)).toBe(false);
    expect(decide(false, { dark: 1 + SWITCH_MARGIN, light: 1 }, false)).toBe(true);
  });
  it('다 그었으면 어두운 쪽이 더 많을 때만 어둡게 (비기면 밝게)', () => {
    expect(decide(true, { dark: 2, light: 2 }, true)).toBe(false);
    expect(decide(false, { dark: 3, light: 2 }, true)).toBe(true);
    expect(decide(true, { dark: 1, light: 9 }, true)).toBe(false);
  });
  it('표본이 없으면 지금 방식 그대로', () => {
    expect(decide(true, { dark: 0, light: 0 }, true)).toBe(true);
    expect(decide(false, { dark: 0, light: 0 }, false)).toBe(false);
  });
});

describe('medianLuminance', () => {
  it('흰 바탕에 검은 글자 획이 섞여도 바탕 쪽', () => {
    const px = rgba([0, 0, 0, 255], [255, 255, 255, 255], [255, 255, 255, 255], [0, 0, 0, 255], [255, 255, 255, 255]);
    expect(medianLuminance(px)).toBeCloseTo(1);
  });
  it('투명한 픽셀은 빼고, 모두 투명하면 null', () => {
    expect(medianLuminance(rgba([255, 255, 255, 0], [20, 20, 20, 255]))).toBeLessThan(0.05);
    expect(medianLuminance(rgba([255, 255, 255, 0]))).toBeNull();
  });
});

describe('gridDark', () => {
  const g: ShadeGrid = { cell: 8, w: 2, h: 1, lum: lumBytes(rgba([34, 39, 46, 255], [255, 255, 255, 255])) };
  it('칸의 밝기로 판정한다', () => {
    expect(gridDark(g, 3, 3)).toBe(true);
    expect(gridDark(g, 12, 7)).toBe(false);
  });
  it('격자 밖은 null', () => {
    expect(gridDark(g, 16, 0)).toBeNull();
    expect(gridDark(g, 0, 8)).toBeNull();
    expect(gridDark(g, -1, 0)).toBeNull();
  });
});
