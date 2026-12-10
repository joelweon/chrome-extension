// 따로 스크롤되는 영역에 그은 선을 그 영역의 글자에 붙인다.
// 선 층은 문서 원점 기준이라 문서 스크롤은 따라가지만, 본문 상자·body·iframe 문서처럼 따로 스크롤되는 영역에서는
// 글자만 움직이고 선은 화면에 남는다. 그래서 다 그은 선이 그런 영역(닻) 안에 통째로 들어 있으면 그 영역에 붙인다:
// 선 층 안에 영역마다 그 영역의 보이는 상자 크기로 잘라 보이는 <svg> 를 두고, 영역이 스크롤하면 안의 선을 같이 옮긴다.
// 영역에 걸치거나 영역 밖에 그은 선은 지금처럼 문서에 붙는다.
// - 영역(요소·iframe 창)은 WeakRef 로만 잡는다: SPA 가 영역을 갈아 끼우면 선은 숨고 옛 요소는 메모리에서 풀린다
// - 붙은 선이 보이는 동안만 scroll·resize 를 듣는다. 위치 계산은 화면 갱신마다 한 번으로 모은다
import type { Point } from '../ink/geometry';
import type { InkTool } from '../ink/palette';
import { SCROLLABLE, bodyIsBox, elementAt, frameBox, frameDoc, innerBox, parentOf, styleOf, type Box } from './dom';
import type { InkLayer } from './layer';

type Area = Element | Window;

/** 선 상자가 영역 밖으로 이만큼(px)까지 나가도 영역 안으로 본다 (스크롤 막대·테두리에 살짝 걸친 선) */
const SLACK = 4;
const CAPTURE: AddEventListenerOptions = { capture: true, passive: true };
const PASSIVE: AddEventListenerOptions = { passive: true };

const isWindow = (a: Area): a is Window => (a as Window).window === a;

function intersect(a: Box, b: Box): Box {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}

const contains = (outer: Box, inner: Box, slack: number) =>
  inner.x >= outer.x - slack &&
  inner.y >= outer.y - slack &&
  inner.x + inner.w <= outer.x + outer.w + slack &&
  inner.y + inner.h <= outer.y + outer.h + slack;

function listen(t: EventTarget, on: boolean, type: string, fn: EventListener, opts: AddEventListenerOptions): void {
  if (on) t.addEventListener(type, fn, opts);
  else t.removeEventListener(type, fn, opts);
}

/** doc 의 (x, y) 아래에서 선을 붙일 수 있는 영역들, 안쪽부터. top 문서 자신은 넣지 않는다 (선 층이 이미 따라간다) */
function areasAt(doc: Document, x: number, y: number, out: Area[] = []): Area[] {
  const under = elementAt(doc, x, y);
  if (!under) return out;
  const inner = frameDoc(under);
  if (inner?.defaultView) {
    const fb = frameBox(under);
    areasAt(inner, x - fb.x, y - fb.y, out);
    out.push(inner.defaultView);
  }
  const root = doc.scrollingElement ?? doc.documentElement;
  const boxBody = bodyIsBox(doc);
  for (let el: Element | null = under; el && el !== root; el = parentOf(el)) {
    if (el === doc.body && !boxBody) continue;
    const cs = styleOf(el);
    if (SCROLLABLE.has(cs.overflowX) || SCROLLABLE.has(cs.overflowY)) out.push(el);
  }
  return out;
}

/** 영역을 더 잘라 보이게 하는 조상들 (overflow 가 visible 이 아닌 것). 영역을 처음 붙일 때 한 번만 찾는다 */
function clippersOf(area: Area): WeakRef<Element>[] {
  if (isWindow(area)) return [];
  const doc = area.ownerDocument;
  const boxBody = bodyIsBox(doc);
  const out: WeakRef<Element>[] = [];
  for (let el = parentOf(area); el && el !== doc.documentElement; el = parentOf(el)) {
    if (el === doc.body && !boxBody) continue;
    const cs = styleOf(el);
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') out.push(new WeakRef(el));
  }
  return out;
}

/** 영역 내용의 원점과 보이는 상자 (top 화면 좌표). 영역이 문서에서 떨어졌거나 들여다볼 수 없으면 null */
function geometry(area: Area, clippers: readonly WeakRef<Element>[]): { origin: Point; clip: Box } | null {
  try {
    let doc: Document;
    let origin: Point;
    let clip: Box;
    if (isWindow(area)) {
      doc = area.document;
      const se = doc.scrollingElement ?? doc.documentElement;
      origin = { x: -area.scrollX, y: -area.scrollY };
      clip = { x: 0, y: 0, w: se.clientWidth, h: se.clientHeight };
    } else {
      if (!area.isConnected) return null;
      doc = area.ownerDocument;
      clip = innerBox(area);
      origin = { x: clip.x - area.scrollLeft, y: clip.y - area.scrollTop };
      for (const ref of clippers) {
        const c = ref.deref();
        if (c?.isConnected) clip = intersect(clip, innerBox(c));
      }
    }
    // 같은 출처 iframe 을 거쳐 top 화면 좌표로 (iframe 상자 밖은 잘린다)
    for (let d = doc; d !== document; ) {
      const frame = d.defaultView?.frameElement;
      if (!frame?.isConnected) return null;
      const fb = frameBox(frame);
      origin = { x: origin.x + fb.x, y: origin.y + fb.y };
      clip = intersect({ ...clip, x: clip.x + fb.x, y: clip.y + fb.y }, fb);
      d = frame.ownerDocument;
    }
    return { origin, clip };
  } catch {
    return null; // iframe 이 다른 출처로 옮겨 갔다
  }
}

interface View {
  box: SVGSVGElement;
  group: SVGGElement;
}

export class Anchor {
  readonly views: Record<InkTool, View>;
  /** 보이는 선 수 */
  shown = 0;
  /** 마지막으로 잰 영역 내용 원점과 보이는 상자 (선 층 좌표). 영역을 볼 수 없으면 null */
  origin: Point | null = null;
  clip: Box | null = null;

  constructor(
    readonly area: WeakRef<Area>,
    readonly clippers: WeakRef<Element>[],
    layer: InkLayer,
  ) {
    this.views = { highlighter: layer.createView('highlighter'), pen: layer.createView('pen') };
  }

  /** 지금 영역 위치로 상자를 옮긴다. o = 선 층 원점의 화면 위치 */
  place(o: Point): void {
    const area = this.area.deref();
    const geo = area && geometry(area, this.clippers);
    if (!geo) {
      this.origin = this.clip = null;
      for (const v of Object.values(this.views)) v.box.style.display = 'none';
      return;
    }
    const origin = (this.origin = { x: geo.origin.x - o.x, y: geo.origin.y - o.y });
    const clip = (this.clip = { x: geo.clip.x - o.x, y: geo.clip.y - o.y, w: geo.clip.w, h: geo.clip.h });
    for (const v of Object.values(this.views)) {
      v.box.style.display = '';
      v.box.setAttribute('x', String(clip.x));
      v.box.setAttribute('y', String(clip.y));
      v.box.setAttribute('width', String(clip.w));
      v.box.setAttribute('height', String(clip.h));
      v.group.setAttribute('transform', `translate(${origin.x - clip.x} ${origin.y - clip.y})`);
    }
  }
}

/** 선이 붙은 영역과, 붙일 때 그 영역 내용 원점의 선 층 좌표. 선의 점 - at = 영역 내용 좌표 */
export interface Pin {
  anchor: Anchor;
  at: Point;
}

export class Anchors {
  private readonly list: Anchor[] = [];
  private readonly byArea = new WeakMap<Area, Anchor>();
  private listening = false;
  private frame = 0;

  constructor(private readonly layer: InkLayer) {}

  /** 다 그은 선(선 층 좌표)이 따로 스크롤되는 영역 안에 통째로 들어 있으면 그 영역에 붙이고 Pin 을 돌려준다 */
  pin(el: SVGElement, tool: InkTool, points: Point[], width: number): Pin | null {
    if (!points.length) return null;
    const o = this.layer.origin();
    let [x1, y1, x2, y2] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of points) {
      x1 = Math.min(x1, p.x);
      y1 = Math.min(y1, p.y);
      x2 = Math.max(x2, p.x);
      y2 = Math.max(y2, p.y);
    }
    const pad = width / 2;
    const bounds = { x: x1 - pad + o.x, y: y1 - pad + o.y, w: x2 - x1 + 2 * pad, h: y2 - y1 + 2 * pad };
    for (const area of areasAt(document, points[0].x + o.x, points[0].y + o.y)) {
      const known = this.byArea.get(area);
      const clippers = known?.clippers ?? clippersOf(area);
      const geo = geometry(area, clippers);
      if (!geo || !contains(geo.clip, bounds, SLACK)) continue;
      const anchor = known ?? this.create(area, clippers);
      anchor.place(o);
      if (!anchor.origin) return null;
      const pin = { anchor, at: anchor.origin };
      // 지금 보이는 자리 그대로: 선 층 좌표 → 영역 내용 좌표
      el.setAttribute('transform', `translate(${-pin.at.x} ${-pin.at.y})`);
      this.show(el, tool, pin);
      return pin;
    }
    return null;
  }

  /** 붙은 선을 보이게 (되돌리기) */
  show(el: SVGElement, tool: InkTool, pin: Pin): void {
    const { group } = pin.anchor.views[tool];
    if (el.parentNode === group) return;
    group.append(el);
    pin.anchor.shown++;
    this.setListening(true);
    pin.anchor.place(this.layer.origin());
  }

  /** 붙은 선을 숨긴다 (지우기) */
  hide(el: SVGElement, tool: InkTool, pin: Pin): void {
    const counted = el.parentNode === pin.anchor.views[tool].group;
    el.remove();
    if (!counted) return;
    pin.anchor.shown--;
    if (!this.list.some((a) => a.shown > 0)) this.setListening(false);
  }

  /** 선 층 좌표의 점을 붙일 때의 좌표로 (지우개 판정). 영역을 볼 수 없거나 점이 보이는 상자 밖이면 null */
  toStroke(pin: Pin, p: Point): Point | null {
    const { origin, clip } = pin.anchor;
    if (!origin || !clip) return null;
    if (p.x < clip.x || p.y < clip.y || p.x > clip.x + clip.w || p.y > clip.y + clip.h) return null;
    return { x: p.x - origin.x + pin.at.x, y: p.y - origin.y + pin.at.y };
  }

  /** 지금 위치로 다시 잰다 (켤 때·누를 때: 꺼 둔 사이 화면 배치가 바뀌었을 수 있다) */
  refresh(): void {
    if (this.listening) this.update();
  }

  destroy(): void {
    this.setListening(false);
  }

  private create(area: Area, clippers: WeakRef<Element>[]): Anchor {
    const anchor = new Anchor(new WeakRef(area), clippers, this.layer);
    this.list.push(anchor);
    this.byArea.set(area, anchor);
    if (this.listening) this.watch(anchor, true);
    return anchor;
  }

  private setListening(on: boolean): void {
    if (on === this.listening) return;
    this.listening = on;
    listen(document, on, 'scroll', this.schedule, CAPTURE); // top 문서 안 모든 요소의 스크롤
    listen(window, on, 'resize', this.schedule, PASSIVE);
    for (const a of this.list) this.watch(a, on);
    if (!on && this.frame) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    }
  }

  /** shadow root 안 영역·바깥 상자와 iframe 문서의 스크롤은 top 문서까지 오지 않아 따로 듣는다 */
  private watch(anchor: Anchor, on: boolean): void {
    const area = anchor.area.deref();
    if (!area) return;
    try {
      listen(area, on, 'scroll', this.schedule, PASSIVE);
      for (const ref of anchor.clippers) {
        const c = ref.deref();
        if (c) listen(c, on, 'scroll', this.schedule, PASSIVE);
      }
      const doc = isWindow(area) ? area.document : area.ownerDocument;
      if (doc !== document) listen(doc, on, 'scroll', this.schedule, CAPTURE);
    } catch {
      // iframe 이 다른 출처로 옮겨 갔다
    }
  }

  private readonly schedule = (): void => {
    this.frame ||= requestAnimationFrame(this.update);
  };

  private readonly update = (): void => {
    this.frame = 0;
    const o = this.layer.origin();
    for (const a of this.list) if (a.shown) a.place(o);
  };
}
