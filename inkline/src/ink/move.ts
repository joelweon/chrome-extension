// 손 도구: 누른 곳의 항목 집기와 옮긴 거리 (DOM 없음, 단위 테스트 대상). 좌표는 선 층 기준 CSS px.
import { hitsBox, hitsStroke, type Point } from './geometry';

/** 집을 수 있는 항목: 선·도형은 꺾은선과 굵기, 글은 두 모서리 */
export interface Grabbable {
  points: Point[];
  width: number;
  text?: boolean;
}

/** 선에서 이만큼(px) 떨어진 곳을 눌러도 집는다 (가는 선도 잡히게) */
export const GRAB_SLOP = 6;

/** p 를 누르면 이 항목을 집는가. 선·도형은 테두리 근처, 글은 상자 안쪽까지 */
export function grabs(item: Grabbable, p: Point, slop = GRAB_SLOP): boolean {
  if (item.text) return hitsBox(item.points[0], item.points[1], p, p, slop);
  return hitsStroke(item.points, item.width, p, p, slop);
}

/** 시작점 from 에서 to 까지 옮긴 거리. lock(Shift)이면 많이 움직인 쪽 한 방향(가로 또는 세로)만 */
export function moveDelta(from: Point, to: Point, lock: boolean): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (!lock) return { x: dx, y: dy };
  return Math.abs(dx) >= Math.abs(dy) ? { x: dx, y: 0 } : { x: 0, y: dy };
}

export const offset = (points: Point[], d: Point): Point[] => points.map((p) => ({ x: p.x + d.x, y: p.y + d.y }));
