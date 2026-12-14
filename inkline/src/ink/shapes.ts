// 도형 좌표 계산 (DOM 없음, 단위 테스트 대상). 끌기 시작점 a 와 지금 점 b 로 사각형·원·화살표를 만든다.
// 좌표는 모두 페이지(문서) 기준 CSS px. 지우개는 선과 같은 방법(hitsStroke)으로 테두리 꺾은선에 닿았는지 본다.
import { straighten, xy, type Point } from './geometry';

export type Shape = 'rect' | 'ellipse' | 'arrow';

export interface ShapeOutline {
  /** SVG path */
  d: string;
  /** 지우개 판정용 꺾은선: 테두리를 따라간다 (안쪽은 지워지지 않는다) */
  points: Point[];
}

/** 이보다 작게 끌면(그냥 누른 것) 도형을 만들지 않는다 (CSS px) */
export const MIN_SHAPE = 4;
/** 화살촉 길이 (짧은 화살표는 길이의 45% 까지 줄인다), 날개가 벌어진 각 */
const HEAD = 14;
const HEAD_ANGLE = Math.PI / 6;
/** 원 테두리를 지우개 판정용 꺾은선으로 나누는 수 */
const ELLIPSE_STEPS = 48;

/** Shift·반듯하게 고정: 사각형·원은 긴 변에 맞춘 정사각형·정원, 화살표는 45° 단위 (길이는 그대로) */
export function constrain(shape: Shape, a: Point, b: Point): Point {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (shape === 'arrow') {
    const step = Math.PI / 4;
    const angle = Math.round(Math.atan2(dy, dx) / step) * step;
    const len = Math.hypot(dx, dy);
    return { x: a.x + Math.cos(angle) * len, y: a.y + Math.sin(angle) * len };
  }
  const s = Math.max(Math.abs(dx), Math.abs(dy));
  return { x: a.x + (dx < 0 ? -s : s), y: a.y + (dy < 0 ? -s : s) };
}

/** a 에서 b 로 끌었을 때 실제 끝점: Shift 면 정사각형·정원·45°, 화살표는 수평·수직 근처를 반듯하게.
 *  [a, 끝점] 을 constrained 없이 다시 넣어도 같은 도형이 나온다 (크기 조절이 이 상자를 들고 있다) */
export function shapeEnd(shape: Shape, a: Point, b: Point, constrained = false): Point {
  return constrained ? constrain(shape, a, b) : shape === 'arrow' ? straighten(a, b)[1] : b;
}

/** a 에서 b 로 끈 도형. constrained 는 Shift·반듯하게 고정. 너무 작으면 null.
 *  화살표는 펜 직선처럼 수평·수직 근처를 반듯하게 붙인다 */
export function shapeOutline(shape: Shape, a: Point, b: Point, constrained = false): ShapeOutline | null {
  const end = shapeEnd(shape, a, b, constrained);
  if (Math.max(Math.abs(end.x - a.x), Math.abs(end.y - a.y)) < MIN_SHAPE) return null;
  if (shape === 'rect') return rect(a, end);
  if (shape === 'ellipse') return ellipse(a, end);
  return arrow(a, end);
}

function rect(a: Point, b: Point): ShapeOutline {
  const corners = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }];
  return { d: `M${corners.map(xy).join('L')}Z`, points: [...corners, a] };
}

/** a·b 를 대각선 끝으로 하는 상자에 내접하는 타원. 반원 호 두 개 */
function ellipse(a: Point, b: Point): ShapeOutline {
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const rx = Math.abs(b.x - a.x) / 2;
  const ry = Math.abs(b.y - a.y) / 2;
  const left = xy({ x: c.x - rx, y: c.y });
  const arc = (to: string) => `A${xy({ x: rx, y: ry })} 0 1 0 ${to}`;
  const points = Array.from({ length: ELLIPSE_STEPS + 1 }, (_, i) => {
    const t = (i / ELLIPSE_STEPS) * 2 * Math.PI;
    return { x: c.x + rx * Math.cos(t), y: c.y + ry * Math.sin(t) };
  });
  return { d: `M${left}${arc(xy({ x: c.x + rx, y: c.y }))}${arc(left)}Z`, points };
}

/** 꼬리 a → 끝 b, 끝에 열린 화살촉 (V) */
function arrow(a: Point, b: Point): ShapeOutline {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const head = Math.min(HEAD, len * 0.45);
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const wing = (side: number) => ({
    x: b.x - head * Math.cos(angle + side * HEAD_ANGLE),
    y: b.y - head * Math.sin(angle + side * HEAD_ANGLE),
  });
  const [l, r] = [wing(1), wing(-1)];
  // 지우개 판정: 몸통과 두 날개를 끊김 없이 지나는 꺾은선
  return { d: `M${xy(a)}L${xy(b)}M${xy(l)}L${xy(b)}L${xy(r)}`, points: [a, b, l, b, r] };
}
