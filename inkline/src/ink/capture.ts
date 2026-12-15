// 영역 캡처: 끈 두 점으로 화면 사각형을 만들고, 찍은 화면 이미지에서 자를 픽셀 상자를 구한다 (DOM 없음, 단위 테스트 대상).
// 화면 좌표는 창(viewport) 기준 CSS px. 찍은 이미지(captureVisibleTab)는 기기 픽셀이라 확대·배율만큼 크다.
import type { Point } from './geometry';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** 이보다 작게(px) 끌었으면 사각형으로 치지 않는다 (누르기만 한 것) */
export const MIN_SHOT = 4;

/** 끈 두 점 a·b 로 만든 사각형. 어느 방향으로 끌어도 되고, 창(width×height) 밖은 잘라 낸다 */
export function shotRect(a: Point, b: Point, width: number, height: number): Rect {
  const clampX = (v: number) => Math.max(0, Math.min(width, v));
  const clampY = (v: number) => Math.max(0, Math.min(height, v));
  const x1 = clampX(Math.min(a.x, b.x));
  const x2 = clampX(Math.max(a.x, b.x));
  const y1 = clampY(Math.min(a.y, b.y));
  const y2 = clampY(Math.max(a.y, b.y));
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export const isShot = (r: Rect): boolean => r.width >= MIN_SHOT && r.height >= MIN_SHOT;

/** 화면 사각형 r 을 찍은 이미지(imageW×imageH, 창 너비 viewW 를 찍은 것)의 픽셀 상자로.
 *  배율은 이미지 너비 / 창 너비 (기기 배율·페이지 확대를 함께 담는다). 경계에 걸친 픽셀은 넣는다 */
export function cropBox(r: Rect, viewW: number, imageW: number, imageH: number): Rect {
  const s = imageW / viewW;
  const x1 = Math.max(0, Math.floor(r.x * s));
  const y1 = Math.max(0, Math.floor(r.y * s));
  const x2 = Math.min(imageW, Math.ceil((r.x + r.width) * s));
  const y2 = Math.min(imageH, Math.ceil((r.y + r.height) * s));
  return { x: x1, y: y1, width: Math.max(0, x2 - x1), height: Math.max(0, y2 - y1) };
}

/** 저장 파일 이름: inkline-2026-12-15-143005.png (지역 시각) */
export function shotName(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `inkline-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.png`;
}

// ── 캡처 기록 ──────────────────────────────────────────────────
/** 캡처 기록에 남기는 장 수. 넘치면 오래된 것부터 지운다 */
export const MAX_SHOTS = 10;

/** 기록 번호(늘어나기만 한다) 중 max 장을 넘는 오래된 번호 */
export function overflowIds(ids: number[], max = MAX_SHOTS): number[] {
  const sorted = [...ids].sort((a, b) => a - b);
  return sorted.slice(0, Math.max(0, sorted.length - max));
}

/** 작은 그림 크기: 비율을 지켜 maxW×maxH 안에 넣는다. 원본보다 키우지 않고 최소 1px */
export function thumbSize(width: number, height: number, maxW: number, maxH: number): { width: number; height: number } {
  const s = Math.min(1, maxW / width, maxH / height);
  return { width: Math.max(1, Math.round(width * s)), height: Math.max(1, Math.round(height * s)) };
}
