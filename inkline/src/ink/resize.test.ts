import { describe, expect, it } from 'vitest';
import { handleAt, handleCursor, handlesOf, resizeBox, type Box } from './resize';
import { shapeEnd, shapeOutline } from './shapes';

const box: Box = [{ x: 100, y: 80 }, { x: 20, y: 10 }]; // 오른쪽 아래에서 왼쪽 위로 끈 상자

describe('handlesOf', () => {
  it('사각형·원: 끈 방향과 상관없이 왼쪽 위부터 시계 방향 네 모서리', () => {
    expect(handlesOf('rect', box)).toEqual([{ x: 20, y: 10 }, { x: 100, y: 10 }, { x: 100, y: 80 }, { x: 20, y: 80 }]);
  });
  it('화살표: 꼬리와 끝', () => {
    expect(handlesOf('arrow', box)).toEqual(box);
  });
});

describe('handleAt', () => {
  const hs = handlesOf('rect', box);
  it('손잡이 가까이 누르면 그 번호, 멀면 -1', () => {
    expect(handleAt(hs, { x: 104, y: 84 })).toBe(2);
    expect(handleAt(hs, { x: 60, y: 45 })).toBe(-1);
  });
  it('겹치면 나중 손잡이', () => {
    expect(handleAt([{ x: 0, y: 0 }, { x: 3, y: 0 }], { x: 1, y: 0 })).toBe(1);
  });
});

describe('resizeBox', () => {
  it('모서리를 끌면 맞은편 모서리는 그대로', () => {
    expect(resizeBox('rect', box, 2, { x: 150, y: 120 }, false)).toEqual([{ x: 20, y: 10 }, { x: 150, y: 120 }]);
    expect(resizeBox('ellipse', box, 0, { x: 0, y: 0 }, false)).toEqual([{ x: 100, y: 80 }, { x: 0, y: 0 }]);
  });
  it('맞은편을 넘어가게 끌면 뒤집힌 상자 (손잡이는 다시 왼쪽 위부터)', () => {
    const flipped = resizeBox('rect', box, 2, { x: 0, y: 0 }, false);
    expect(handlesOf('rect', flipped)[0]).toEqual({ x: 0, y: 0 });
  });
  it('Shift: 정사각형', () => {
    expect(resizeBox('rect', box, 2, { x: 120, y: 40 }, true)).toEqual([{ x: 20, y: 10 }, { x: 120, y: 110 }]);
  });
  it('화살표: 끝을 끌면 꼬리 고정, 꼬리를 끌면 끝 고정', () => {
    const arrow: Box = [{ x: 0, y: 0 }, { x: 100, y: 0 }];
    expect(resizeBox('arrow', arrow, 1, { x: 50, y: 80 }, false)).toEqual([{ x: 0, y: 0 }, { x: 50, y: 80 }]);
    expect(resizeBox('arrow', arrow, 0, { x: 30, y: 60 }, false)).toEqual([{ x: 30, y: 60 }, { x: 100, y: 0 }]);
  });
  it('화살표 Shift: 고정한 끝에서 45° 단위', () => {
    const [tail] = resizeBox('arrow', [{ x: 0, y: 0 }, { x: 100, y: 0 }], 0, { x: 0, y: 10 }, true);
    expect(tail.y).toBeCloseTo(0);
  });
});

describe('shapeEnd', () => {
  it('[시작점, 끝점] 을 그대로 다시 넣으면 같은 도형', () => {
    const a = { x: 10, y: 10 };
    for (const shape of ['rect', 'ellipse', 'arrow'] as const) {
      const end = shapeEnd(shape, a, { x: 90, y: 47 }, true);
      expect(shapeOutline(shape, a, end, false)).toEqual(shapeOutline(shape, a, { x: 90, y: 47 }, true));
    }
    const straight = shapeEnd('arrow', a, { x: 200, y: 14 });
    expect(shapeOutline('arrow', a, straight)).toEqual(shapeOutline('arrow', a, { x: 200, y: 14 }));
  });
});

describe('handleCursor', () => {
  it('왼쪽 위·오른쪽 아래는 ↘, 나머지 모서리는 ↙, 화살표는 십자', () => {
    expect([0, 1, 2, 3].map((i) => handleCursor('rect', i))).toEqual(['nwse-resize', 'nesw-resize', 'nwse-resize', 'nesw-resize']);
    expect(handleCursor('arrow', 0)).toBe('crosshair');
  });
});
