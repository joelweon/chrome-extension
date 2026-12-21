import { describe, expect, it } from 'vitest';
import { LOUPE, MAX_SHOTS, cropBox, isShot, loupeAt, loupeSource, overflowIds, shotName, shotRect, thumbSize } from './capture';

describe('shotRect', () => {
  it('어느 방향으로 끌어도 왼쪽 위 기준 사각형', () => {
    const r = { x: 10, y: 20, width: 90, height: 40 };
    expect(shotRect({ x: 10, y: 20 }, { x: 100, y: 60 }, 800, 600)).toEqual(r);
    expect(shotRect({ x: 100, y: 60 }, { x: 10, y: 20 }, 800, 600)).toEqual(r);
    expect(shotRect({ x: 100, y: 20 }, { x: 10, y: 60 }, 800, 600)).toEqual(r);
  });
  it('창 밖으로 끌면 창 안까지만', () => {
    expect(shotRect({ x: -30, y: 500 }, { x: 900, y: 700 }, 800, 600)).toEqual({ x: 0, y: 500, width: 800, height: 100 });
  });
});

describe('isShot', () => {
  it('누르기만 했거나 너무 얇으면 사각형이 아니다', () => {
    expect(isShot({ x: 0, y: 0, width: 0, height: 0 })).toBe(false);
    expect(isShot({ x: 0, y: 0, width: 200, height: 2 })).toBe(false);
    expect(isShot({ x: 0, y: 0, width: 4, height: 4 })).toBe(true);
  });
});

describe('cropBox', () => {
  it('배율 1 이면 그대로', () => {
    expect(cropBox({ x: 10, y: 20, width: 90, height: 40 }, 800, 800, 600)).toEqual({ x: 10, y: 20, width: 90, height: 40 });
  });
  it('기기 배율 2 (이미지가 창의 두 배)', () => {
    expect(cropBox({ x: 10, y: 20, width: 90, height: 40 }, 800, 1600, 1200)).toEqual({ x: 20, y: 40, width: 180, height: 80 });
  });
  it('배율 1.25 처럼 떨어지지 않으면 걸친 픽셀까지 넣는다', () => {
    expect(cropBox({ x: 1, y: 1, width: 3, height: 3 }, 800, 1000, 750)).toEqual({ x: 1, y: 1, width: 4, height: 4 });
  });
  it('이미지 밖으로는 나가지 않는다', () => {
    expect(cropBox({ x: 700, y: 500, width: 200, height: 200 }, 800, 800, 600)).toEqual({ x: 700, y: 500, width: 100, height: 100 });
  });
});

describe('shotName', () => {
  it('지역 시각으로 날짜·시각', () => {
    expect(shotName(new Date(2026, 11, 5, 9, 3, 7))).toBe('inkline-2026-12-05-090307.png');
  });
});

describe('overflowIds', () => {
  it('넘치지 않으면 지울 것이 없다', () => {
    expect(overflowIds([1, 2, 3], 3)).toEqual([]);
  });
  it('넘치면 오래된(작은) 번호부터', () => {
    expect(overflowIds([7, 3, 12, 5], 2)).toEqual([3, 5]);
  });
  it('기본은 MAX_SHOTS 장', () => {
    const ids = Array.from({ length: MAX_SHOTS + 2 }, (_, i) => i + 1);
    expect(overflowIds(ids)).toEqual([1, 2]);
  });
});

describe('thumbSize', () => {
  it('비율을 지켜 상자 안에', () => {
    expect(thumbSize(1000, 500, 200, 120)).toEqual({ width: 200, height: 100 });
    expect(thumbSize(300, 900, 200, 120)).toEqual({ width: 40, height: 120 });
  });
  it('작은 것은 키우지 않는다', () => {
    expect(thumbSize(50, 30, 200, 120)).toEqual({ width: 50, height: 30 });
  });
  it('아주 가늘어도 1px 은 남는다', () => {
    expect(thumbSize(4000, 4, 200, 120)).toEqual({ width: 200, height: 1 });
  });
});

describe('loupeAt', () => {
  const view = { w: 1000, h: 800 };
  it('커서 오른쪽 아래에 둔다', () => {
    expect(loupeAt({ x: 100, y: 100 }, 124, view.w, view.h, undefined, 18)).toEqual({ x: 118, y: 118 });
  });
  it('오른쪽이 모자라면 왼쪽으로, 아래가 모자라면 위로 (축마다 따로)', () => {
    expect(loupeAt({ x: 950, y: 100 }, 124, view.w, view.h, undefined, 18)).toEqual({ x: 808, y: 118 });
    expect(loupeAt({ x: 100, y: 780 }, 124, view.w, view.h, undefined, 18)).toEqual({ x: 118, y: 638 });
    expect(loupeAt({ x: 990, y: 790 }, 124, view.w, view.h, undefined, 18)).toEqual({ x: 848, y: 648 });
  });
  it('끄는 중이면 끄는 방향 쪽(고른 사각형 바깥)에 둔다', () => {
    expect(loupeAt({ x: 300, y: 300 }, 124, view.w, view.h, { x: 500, y: 500 }, 18)).toEqual({ x: 158, y: 158 });
    expect(loupeAt({ x: 300, y: 300 }, 124, view.w, view.h, { x: 100, y: 500 }, 18)).toEqual({ x: 318, y: 158 });
    expect(loupeAt({ x: 300, y: 300 }, 124, view.w, view.h, { x: 100, y: 100 }, 18)).toEqual({ x: 318, y: 318 });
  });
  it('끄는 방향 쪽이 모자라면 반대쪽으로', () => {
    expect(loupeAt({ x: 50, y: 60 }, 124, view.w, view.h, { x: 500, y: 500 }, 18)).toEqual({ x: 68, y: 78 });
  });
  it('창이 작아 양쪽 다 모자라도 창 안에 남는다', () => {
    const p = loupeAt({ x: 60, y: 60 }, 124, 150, 150, undefined, 18);
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x + 124).toBeLessThanOrEqual(150);
    expect(p.y).toBeGreaterThanOrEqual(0);
  });
});

describe('loupeSource', () => {
  it('커서 칸이 가운데 오는 홀수 칸 (기본 15칸)', () => {
    expect(LOUPE.size / LOUPE.zoom).toBe(15);
    expect(loupeSource({ x: 100.6, y: 50 }, 15, 1)).toEqual({ x: 93, y: 43, width: 15, height: 15 });
  });
  it('배율 2 화면은 이미지 px 로 두 배', () => {
    expect(loupeSource({ x: 100, y: 50 }, 15, 2)).toEqual({ x: 186, y: 86, width: 30, height: 30 });
  });
  it('창 가장자리에서는 이미지 밖으로 나간다', () => {
    expect(loupeSource({ x: 2, y: 0 }, 15, 1)).toEqual({ x: -5, y: -7, width: 15, height: 15 });
  });
});
