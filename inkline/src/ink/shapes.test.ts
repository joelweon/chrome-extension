import { describe, expect, it } from 'vitest';
import { hitsStroke } from './geometry';
import { MIN_SHAPE, constrain, shapeOutline } from './shapes';

const a = { x: 100, y: 100 };

describe('shapeOutline', () => {
  it('누르기만 했거나 아주 작게 끌면 null', () => {
    expect(shapeOutline('rect', a, a)).toBeNull();
    expect(shapeOutline('ellipse', a, { x: a.x + MIN_SHAPE - 1, y: a.y + 2 })).toBeNull();
    expect(shapeOutline('arrow', a, { x: 102, y: 101 })).toBeNull();
  });

  it('사각형: 네 모서리를 잇고 닫는다. 지우개 판정은 처음 모서리로 돌아온다', () => {
    const s = shapeOutline('rect', a, { x: 300, y: 160 })!;
    expect(s.d).toBe('M100 100L300 100L300 160L100 160Z');
    expect(s.points).toEqual([a, { x: 300, y: 100 }, { x: 300, y: 160 }, { x: 100, y: 160 }, a]);
  });

  it('거꾸로(오른쪽 아래 → 왼쪽 위) 끌어도 같은 상자', () => {
    const s = shapeOutline('rect', { x: 300, y: 160 }, a)!;
    expect(s.d).toBe('M300 160L100 160L100 100L300 100Z');
  });

  it('원: 끈 상자에 내접하는 타원, 반원 호 둘', () => {
    const s = shapeOutline('ellipse', a, { x: 300, y: 160 })!;
    expect(s.d).toBe('M100 130A100 30 0 1 0 300 130A100 30 0 1 0 100 130Z');
    // 테두리 점은 모두 타원 위에 있고 닫혀 있다
    for (const p of s.points) expect(((p.x - 200) / 100) ** 2 + ((p.y - 130) / 30) ** 2).toBeCloseTo(1, 6);
    expect(s.points[0].x).toBeCloseTo(s.points[s.points.length - 1].x, 6);
  });

  it('화살표: 몸통과 끝의 열린 화살촉', () => {
    const s = shapeOutline('arrow', a, { x: 300, y: 200 })!;
    expect(s.d).toMatch(/^M100 100L300 200M[\d.]+ [\d.]+L300 200L[\d.]+ [\d.]+$/);
    const [, tip, l, , r] = s.points;
    expect(tip).toEqual({ x: 300, y: 200 });
    // 날개는 끝에서 14px, 몸통 양쪽으로 갈라진다
    expect(Math.hypot(l.x - 300, l.y - 200)).toBeCloseTo(14, 6);
    expect(Math.hypot(r.x - 300, r.y - 200)).toBeCloseTo(14, 6);
    const side = (p: { x: number; y: number }) => Math.sign((300 - 100) * (p.y - 100) - (200 - 100) * (p.x - 100));
    expect(side(l)).toBe(-side(r));
  });

  it('짧은 화살표는 화살촉도 줄인다', () => {
    const [, tip, l] = shapeOutline('arrow', a, { x: 120, y: 100 })!.points;
    expect(Math.hypot(l.x - tip.x, l.y - tip.y)).toBeCloseTo(9, 6);
  });

  it('화살표는 펜 직선처럼 수평·수직 근처를 반듯하게', () => {
    expect(shapeOutline('arrow', a, { x: 300, y: 110 })!.d).toMatch(/^M100 100L300 100M/);
  });
});

describe('constrain (Shift·반듯하게 고정)', () => {
  it('사각형·원: 긴 변에 맞춘 정사각형, 끈 방향은 그대로', () => {
    expect(constrain('rect', a, { x: 200, y: 140 })).toEqual({ x: 200, y: 200 });
    expect(constrain('ellipse', a, { x: 60, y: 20 })).toEqual({ x: 20, y: 20 });
    expect(constrain('rect', a, { x: 130, y: 0 })).toEqual({ x: 200, y: 0 });
  });

  it('화살표: 45° 단위, 길이는 그대로', () => {
    const b = constrain('arrow', a, { x: 200, y: 180 }); // 약 39° → 45°
    expect(b.x - a.x).toBeCloseTo(b.y - a.y, 6);
    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(Math.hypot(100, 80), 6);
    const up = constrain('arrow', a, { x: 120, y: 0 }); // 거의 위 → 수직
    expect(up.x).toBeCloseTo(100, 6);
  });

  it('Shift 로 그린 정사각형', () => {
    expect(shapeOutline('rect', a, { x: 200, y: 140 }, true)!.d).toBe('M100 100L200 100L200 200L100 200Z');
  });
});

describe('지우개 (테두리만)', () => {
  const box = shapeOutline('rect', a, { x: 300, y: 200 })!.points;
  const ring = shapeOutline('ellipse', a, { x: 300, y: 200 })!.points;
  it('테두리에 닿으면 지운다', () => {
    expect(hitsStroke(box, 2.5, { x: 200, y: 95 }, { x: 200, y: 95 }, 10)).toBe(true);
    expect(hitsStroke(ring, 2.5, { x: 300, y: 150 }, { x: 300, y: 150 }, 10)).toBe(true);
  });
  it('안쪽 가운데는 지우지 않는다', () => {
    expect(hitsStroke(box, 2.5, { x: 200, y: 150 }, { x: 210, y: 150 }, 10)).toBe(false);
    expect(hitsStroke(ring, 2.5, { x: 200, y: 150 }, { x: 210, y: 150 }, 10)).toBe(false);
  });
});
