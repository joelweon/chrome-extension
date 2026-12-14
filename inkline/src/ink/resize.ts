// 손 도구로 고른 도형의 손잡이와 크기 조절 (DOM 없음, 단위 테스트 대상).
// 도형은 상자 [a, b] (끌기 시작점과 실제 끝점, shapeEnd) 로 다시 만들 수 있다.
// 사각형·원은 네 모서리 손잡이 (맞은편 모서리 고정), 화살표는 꼬리·끝 두 손잡이 (반대쪽 끝 고정).
import type { Point } from './geometry';
import { shapeEnd, type Shape } from './shapes';

export type Box = [Point, Point];

/** 손잡이 한 변 (CSS px) */
export const HANDLE = 8;
/** 손잡이 가운데에서 이만큼(px) 안을 누르면 손잡이를 잡는다 */
export const HANDLE_SLOP = 7;

/** 손잡이 자리. 사각형·원: 왼쪽 위·오른쪽 위·오른쪽 아래·왼쪽 아래, 화살표: 꼬리·끝 */
export function handlesOf(shape: Shape, [a, b]: Box): Point[] {
  if (shape === 'arrow') return [a, b];
  const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
  const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
  return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
}

/** p 에 있는 손잡이 번호, 없으면 -1. 겹치면 나중 손잡이 (작은 도형에서 끝·오른쪽 아래를 먼저 잡는다) */
export function handleAt(handles: Point[], p: Point, slop = HANDLE_SLOP): number {
  for (let i = handles.length - 1; i >= 0; i--) {
    if (Math.abs(handles[i].x - p.x) <= slop && Math.abs(handles[i].y - p.y) <= slop) return i;
  }
  return -1;
}

/** 손잡이 i 를 p 로 끌었을 때 새 상자. constrained(Shift)면 정사각형·정원·45° (그릴 때와 같다) */
export function resizeBox(shape: Shape, box: Box, i: number, p: Point, constrained: boolean): Box {
  if (shape === 'arrow') {
    const [a, b] = box;
    return i === 0 ? [shapeEnd(shape, b, p, constrained), b] : [a, shapeEnd(shape, a, p, constrained)];
  }
  const fixed = handlesOf(shape, box)[(i + 2) % 4];
  return [fixed, shapeEnd(shape, fixed, p, constrained)];
}

/** 손잡이 위 커서: 대각선 모서리는 그 방향의 크기 조절, 화살표 끝은 십자 */
export function handleCursor(shape: Shape, i: number): string {
  if (shape === 'arrow') return 'crosshair';
  return i % 2 === 0 ? 'nwse-resize' : 'nesw-resize';
}
