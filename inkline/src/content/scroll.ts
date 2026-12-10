// 그리기 판(surface)은 화면 전체를 덮고 최상위 층에 있어, 판 위의 휠은 문서 스크롤로만 넘어간다.
// Gmail·Notion·Slack 처럼 본문 상자(overflow: auto)만 스크롤되는 사이트에서는 아무것도 움직이지 않으므로,
// 그 자리 아래 페이지 요소에서 위로 올라가며 그 방향으로 더 굴릴 수 있는 상자를 찾아 대신 굴린다.
// 그런 상자가 없으면 false: 브라우저 기본 동작(문서 스크롤)에 맡긴다.

const LINE_PX = 16;
const SCROLLABLE = new Set(['auto', 'scroll', 'overlay']);

/** el 이 이 방향으로 더 스크롤될 수 있는지 */
function canScroll(el: Element, dx: number, dy: number): boolean {
  const cs = getComputedStyle(el);
  if (dy && SCROLLABLE.has(cs.overflowY) && el.scrollHeight > el.clientHeight) {
    if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0) return true;
  }
  if (dx && SCROLLABLE.has(cs.overflowX) && el.scrollWidth > el.clientWidth) {
    if (dx > 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 0) return true;
  }
  return false;
}

/** 부모 (shadow root 경계를 넘어 host 로) */
const parentOf = (el: Element): Element | null =>
  el.parentElement ?? ((el.getRootNode() as ShadowRoot).host as Element | undefined) ?? null;

/** Inkline 자기 요소(판·막대·선 층)는 건너뛴다 */
const isOurs = (el: Element) => el.localName === 'inkline-ui' || el.localName === 'inkline-ink';

/** 휠을 아래 스크롤 상자로 넘겼으면 true (호출한 쪽이 preventDefault) */
export function forwardWheel(e: WheelEvent): boolean {
  if (e.ctrlKey) return false; // Ctrl+휠 = 확대·축소
  const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE_PX : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? innerHeight : 1;
  let dx = e.deltaX * unit;
  let dy = e.deltaY * unit;
  if (e.shiftKey && !dx) [dx, dy] = [dy, 0]; // Shift+휠 = 가로
  if (!dx && !dy) return false;

  const root = document.scrollingElement ?? document.documentElement;
  const under = document.elementsFromPoint(e.clientX, e.clientY).find((el) => !isOurs(el));
  for (let el: Element | null = under ?? null; el && el !== root && el !== document.body; el = parentOf(el)) {
    if (!canScroll(el, dx, dy)) continue;
    el.scrollBy({ left: dx, top: dy, behavior: 'instant' });
    return true;
  }
  return false;
}
