import { describe, expect, it } from 'vitest';
import { invertsColors, isDarkShade, parseCssColor, rgbShade } from './color';

const dark = (s: string) => isDarkShade(parseCssColor(s)!);

describe('parseCssColor', () => {
  it('rgb / rgba / 공백 문법', () => {
    expect(parseCssColor('rgb(255, 255, 255)')).toEqual({ luminance: 1, alpha: 1 });
    expect(parseCssColor('rgba(0, 0, 0, 0)')).toEqual({ luminance: 0, alpha: 0 });
    expect(parseCssColor('rgb(0 0 0 / 50%)')?.alpha).toBe(0.5);
  });
  it('transparent', () => {
    expect(parseCssColor('transparent')?.alpha).toBe(0);
  });
  it('color(srgb), oklch, lab', () => {
    expect(parseCssColor('color(srgb 1 1 1)')?.luminance).toBeCloseTo(1);
    expect(parseCssColor('oklch(0.2 0.02 260)')?.luminance).toBeCloseTo(0.008);
    expect(parseCssColor('oklch(95% 0 0 / 0.5)')?.alpha).toBe(0.5);
    expect(parseCssColor('lab(100 0 0)')?.luminance).toBeCloseTo(1);
  });
  it('모르는 형식은 null', () => {
    expect(parseCssColor('currentcolor')).toBeNull();
    expect(parseCssColor('hwb(0 0% 0%)')).toBeNull();
  });
});

describe('isDarkShade', () => {
  it('흰색·옅은 회색은 밝다', () => {
    expect(dark('rgb(255, 255, 255)')).toBe(false);
    expect(dark('rgb(246, 248, 250)')).toBe(false);
    expect(dark('rgb(160, 160, 160)')).toBe(false);
  });
  it('다크 테마 배경은 어둡다', () => {
    expect(dark('rgb(18, 18, 18)')).toBe(true);
    expect(dark('rgb(32, 35, 52)')).toBe(true);
    expect(dark('oklch(0.25 0.01 260)')).toBe(true);
  });
});

describe('invertsColors', () => {
  it('필터 방식 다크 모드는 뒤집힌다', () => {
    expect(invertsColors('invert(1) hue-rotate(180deg)')).toBe(true);
    expect(invertsColors('invert(0.9) hue-rotate(180deg) brightness(1.1)')).toBe(true);
    expect(invertsColors('invert(100%)')).toBe(true);
    expect(invertsColors('invert()')).toBe(true);
  });
  it('없음·약한 invert·두 번 뒤집기는 그대로', () => {
    expect(invertsColors('none')).toBe(false);
    expect(invertsColors('grayscale(1) blur(2px)')).toBe(false);
    expect(invertsColors('invert(0.2)')).toBe(false);
    expect(invertsColors('invert(1) invert(1)')).toBe(false);
  });
});

describe('rgbShade', () => {
  it('이미지·화면에서 읽은 픽셀도 같은 기준으로 판정한다', () => {
    expect(isDarkShade(rgbShade(255, 255, 255))).toBe(false);
    expect(isDarkShade(rgbShade(232, 238, 248))).toBe(false); // 밝은 파랑 바탕
    expect(isDarkShade(rgbShade(34, 39, 43))).toBe(true); // 미리보기 창 위쪽
    expect(rgbShade(128, 128, 128).luminance).toBeCloseTo(parseCssColor('rgb(128, 128, 128)')!.luminance);
  });
});
