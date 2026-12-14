import { describe, expect, it } from 'vitest';
import { GRAB_SLOP, grabs, moveDelta, offset } from './move';

const line = { points: [{ x: 0, y: 0 }, { x: 100, y: 0 }], width: 2 };
const rect = {
  points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 0, y: 50 }, { x: 0, y: 0 }],
  width: 2,
};
const text = { points: [{ x: 10, y: 10 }, { x: 60, y: 30 }], width: 0, text: true };

describe('grabs', () => {
  it('선 위나 가까이(굵기 절반 + 여유) 누르면 집는다', () => {
    expect(grabs(line, { x: 50, y: 0 })).toBe(true);
    expect(grabs(line, { x: 50, y: 1 + GRAB_SLOP })).toBe(true);
    expect(grabs(line, { x: 50, y: 2 + GRAB_SLOP })).toBe(false);
  });
  it('도형은 테두리를 눌러야 집는다 (안쪽은 그 아래 것을 집도록 비워 둔다)', () => {
    expect(grabs(rect, { x: 100, y: 25 })).toBe(true);
    expect(grabs(rect, { x: 50, y: 25 })).toBe(false);
  });
  it('글은 상자 안쪽 어디를 눌러도 집는다', () => {
    expect(grabs(text, { x: 35, y: 20 })).toBe(true);
    expect(grabs(text, { x: 35, y: 30 + GRAB_SLOP })).toBe(true);
    expect(grabs(text, { x: 35, y: 31 + GRAB_SLOP })).toBe(false);
  });
});

describe('moveDelta', () => {
  it('끈 만큼 옮긴다', () => {
    expect(moveDelta({ x: 10, y: 10 }, { x: 40, y: -5 }, false)).toEqual({ x: 30, y: -15 });
  });
  it('Shift: 많이 움직인 쪽 한 방향만', () => {
    expect(moveDelta({ x: 0, y: 0 }, { x: 30, y: 12 }, true)).toEqual({ x: 30, y: 0 });
    expect(moveDelta({ x: 0, y: 0 }, { x: -5, y: -40 }, true)).toEqual({ x: 0, y: -40 });
  });
});

describe('offset', () => {
  it('모든 점을 같은 거리만큼 옮긴 새 배열', () => {
    const pts = [{ x: 1, y: 2 }, { x: 3, y: 4 }];
    expect(offset(pts, { x: 10, y: -1 })).toEqual([{ x: 11, y: 1 }, { x: 13, y: 3 }]);
    expect(pts).toEqual([{ x: 1, y: 2 }, { x: 3, y: 4 }]);
  });
});
