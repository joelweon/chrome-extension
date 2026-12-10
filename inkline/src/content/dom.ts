// 판(surface) 아래 페이지를 들여다보는 도우미: 휠 넘기기(scroll.ts)와 선 붙이기(anchor.ts)가 함께 쓴다.
// 열린 shadow root 와 같은 출처 iframe 안까지 본다. 다른 출처 iframe 은 top 프레임에서 손댈 수 없어 그 요소에서 멈춘다.

export const SCROLLABLE = new Set(['auto', 'scroll', 'overlay']);

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const styleOf = (el: Element) => (el.ownerDocument.defaultView ?? window).getComputedStyle(el);

/** 부모: slot 에 꽂힌 요소는 slot 으로, shadow root 맨 위에서는 host 로 */
export const parentOf = (el: Element): Element | null =>
  el.assignedSlot ?? el.parentElement ?? ((el.getRootNode() as ShadowRoot).host as Element | undefined) ?? null;

/** Inkline 자기 요소(판·막대·선 층)는 건너뛴다 */
const isOurs = (el: Element) => el.localName === 'inkline-ui' || el.localName === 'inkline-ink';

/** (x, y) 아래 가장 안쪽 페이지 요소. 열린 shadow root 는 안으로 들어간다 (닫힌 것은 host 까지) */
export function elementAt(scope: Document | ShadowRoot, x: number, y: number): Element | null {
  const el = scope.elementsFromPoint(x, y).find((e) => !isOurs(e)) ?? null;
  const inner = el?.shadowRoot;
  return (inner && inner !== scope && elementAt(inner, x, y)) || el;
}

/** 같은 출처 iframe 의 문서. 다른 출처면 null */
export function frameDoc(el: Element): Document | null {
  if (el.localName !== 'iframe' && el.localName !== 'frame') return null;
  try {
    return (el as HTMLIFrameElement).contentDocument;
  } catch {
    return null;
  }
}

/** 요소의 안쪽 상자(테두리·스크롤 막대 안), 그 문서의 화면 좌표 */
export function innerBox(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { x: r.left + el.clientLeft, y: r.top + el.clientTop, w: el.clientWidth, h: el.clientHeight };
}

/** iframe 안 문서의 화면이 바깥 문서 화면에서 차지하는 상자 (내용 상자) */
export function frameBox(frame: Element): Box {
  const b = innerBox(frame);
  const cs = styleOf(frame);
  const left = parseFloat(cs.paddingLeft);
  const top = parseFloat(cs.paddingTop);
  return { x: b.x + left, y: b.y + top, w: b.w - left - parseFloat(cs.paddingRight), h: b.h - top - parseFloat(cs.paddingBottom) };
}

/** html 의 overflow 가 visible 이면 body 의 overflow 는 뷰포트로 넘어가 body 는 스크롤 상자가 아니다 */
export function bodyIsBox(doc: Document): boolean {
  const cs = styleOf(doc.documentElement);
  return cs.overflowX !== 'visible' || cs.overflowY !== 'visible';
}
