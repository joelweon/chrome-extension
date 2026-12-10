// 그리기 판(surface)은 화면 전체를 덮고 최상위 층에 있어, 판 위의 휠은 문서 스크롤로만 넘어간다.
// Gmail·Notion·Slack 처럼 본문 상자(overflow: auto)만 스크롤되는 사이트에서는 아무것도 움직이지 않으므로,
// 그 자리 아래 페이지 요소에서 위로 올라가며 그 방향으로 더 굴릴 수 있는 상자를 찾아 대신 굴린다.
// - 열린 shadow root 는 안으로 들어가 찾고, 올라올 때는 slot·host 를 따라 나온다 (웹 컴포넌트 앱)
// - 같은 출처 iframe 은 그 문서 안에서 찾고, 없으면 그 iframe 문서를 굴린다 (본문이 iframe 인 사이트)
// - html 이 overflow 를 막고 body 가 스크롤 상자인 페이지도 굴린다
// 그런 곳이 없으면 false: 브라우저 기본 동작(top 문서 스크롤)에 맡긴다.
// 다른 출처 iframe 안은 top 프레임에서 손댈 수 없어 기본 동작으로 둔다.
import { SCROLLABLE, bodyIsBox, elementAt, frameBox, frameDoc, parentOf, styleOf } from './dom';

const LINE_PX = 16;
const FIXED = new Set(['hidden', 'clip']);

type Scroller = Element | Window;

/** el 의 스크롤 위치가 이 방향으로 더 갈 수 있는지 (overflow 는 따지지 않는다) */
function hasRoom(el: Element, dx: number, dy: number): boolean {
  if (dy && (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0)) return true;
  if (dx && (dx > 0 ? el.scrollLeft + el.clientWidth < el.scrollWidth - 1 : el.scrollLeft > 0)) return true;
  return false;
}

/** 스크롤 상자(overflow auto/scroll) el 이 이 방향으로 더 스크롤될 수 있는지 */
function canScroll(el: Element, dx: number, dy: number): boolean {
  const cs = styleOf(el);
  return hasRoom(el, SCROLLABLE.has(cs.overflowX) ? dx : 0, SCROLLABLE.has(cs.overflowY) ? dy : 0);
}

/** iframe 문서(뷰포트)가 이 방향으로 더 스크롤될 수 있는지 */
function viewportCanScroll(doc: Document, dx: number, dy: number): boolean {
  const se = doc.scrollingElement;
  if (!se) return false;
  // 뷰포트의 overflow 는 html 것, html 이 visible 이면 body 에서 넘어온 것
  const cs = doc.body && !bodyIsBox(doc) ? styleOf(doc.body) : styleOf(doc.documentElement);
  return hasRoom(se, FIXED.has(cs.overflowX) ? 0 : dx, FIXED.has(cs.overflowY) ? 0 : dy);
}

/** doc 의 (x, y) 아래에서 이 방향으로 굴릴 곳. top 문서 자신은 null (기본 동작) */
function scrollerAt(doc: Document, x: number, y: number, dx: number, dy: number): Scroller | null {
  const under = elementAt(doc, x, y);
  if (!under) return null;

  const inner = frameDoc(under);
  if (inner) {
    const fb = frameBox(under);
    const found = scrollerAt(inner, x - fb.x, y - fb.y, dx, dy);
    if (found) return found;
    // 안쪽에 굴릴 상자가 없으면 iframe 문서 자체 (scrolling="no" 면 사용자도 못 굴리므로 건너뛴다)
    if (under.getAttribute('scrolling') !== 'no' && viewportCanScroll(inner, dx, dy) && inner.defaultView) return inner.defaultView;
  }

  const root = doc.scrollingElement ?? doc.documentElement;
  const boxBody = bodyIsBox(doc);
  for (let el: Element | null = under; el && el !== root; el = parentOf(el)) {
    if (el === doc.body && !boxBody) continue;
    if (canScroll(el, dx, dy)) return el;
  }
  return null;
}

/** 휠을 아래 스크롤 상자로 넘겼으면 true (호출한 쪽이 preventDefault) */
export function forwardWheel(e: WheelEvent): boolean {
  if (e.ctrlKey) return false; // Ctrl+휠 = 확대·축소
  const unit = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? LINE_PX : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? innerHeight : 1;
  let dx = e.deltaX * unit;
  let dy = e.deltaY * unit;
  if (e.shiftKey && !dx) [dx, dy] = [dy, 0]; // Shift+휠 = 가로
  if (!dx && !dy) return false;

  const target = scrollerAt(document, e.clientX, e.clientY, dx, dy);
  if (!target) return false;
  target.scrollBy({ left: dx, top: dy, behavior: 'instant' });
  return true;
}
