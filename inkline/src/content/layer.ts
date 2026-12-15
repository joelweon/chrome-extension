// 그린 선을 담는 SVG 층. 문서 원점(0,0)에 붙은 0x0 요소 안에 overflow: visible SVG 를 두어
// 선이 페이지 좌표에 고정되고(스크롤을 따라감) 페이지의 스크롤 크기는 늘리지 않는다.
// 따로 스크롤되는 영역(본문 상자·iframe)에 붙은 선은 그 안에 영역마다 둔 상자(createView)에 담는다 (anchor.ts).
// 형광펜 층 둘과 펜 층을 나눈다: 형광펜은 층 전체를 페이지와 섞어 글자가 비치고(밝은 바탕은 곱하기, 어두운 바탕은 밝게),
// 펜은 섞지 않아 선명하다. 펜이 항상 형광펜 위에 온다. 형광펜은 그은 자리 바탕에 따라 선마다 층을 고른다 (slotOf).
// shadow root 는 닫아 둔다: 페이지 스크립트나 다크 모드 확장(Dusk 등)이 선 색(stroke)을 다시 바꾸지 못하게.
// 처음 켤 때부터 층을 최상위 층(top layer, popover)에 올려 둔다: 모달 <dialog> 배경·전체 화면 요소 위에도 선이 보이고,
// <html> 의 filter(필터 방식 다크 모드)도 받지 않는다. 끈 뒤에도 내리지 않는다 (내리면 기준 상자가 바뀌어
// html 에 position·여백이 있는 페이지에서 선이 밀리고, html filter 를 다시 받아 색이 뒤집힌다).
// popover 는 host 가 아니라 shadow 안 요소에 단다: 페이지 CSS 의 [popover]::backdrop 규칙이 닿지 않게.
import { xy, type Point } from '../ink/geometry';
import { HANDLE, type Box } from '../ink/resize';
import { TEXT_FONT, textMetrics, type InkTool } from '../ink/palette';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** 선을 담는 층. highlighter: 밝은 바탕 형광펜 (곱하기), highlighterDark: 어두운 바탕 형광펜 (밝게), pen: 섞지 않음 */
export type Slot = InkTool | 'highlighterDark';

/** 선의 층: 형광펜은 그은 자리 바탕이 어두우면 밝게 섞는 층 */
export const slotOf = (tool: InkTool, dark: boolean): Slot => (tool === 'highlighter' && dark ? 'highlighterDark' : tool);

/** 밝은 바탕: 밝은 색을 곱하기로 섞어 어두운 글자가 그대로 보인다.
 *  어두운 바탕: 짙은 색을 밝게(lighten)로 섞는다. 채널마다 밝은 쪽이 남아 어두운 바탕만 물들고 밝은 글자는 그대로다
 *  (반투명으로 덮으면 글자까지 물들어 대비가 4 아래로 떨어진다). 그래서 밝은 바탕 위의 밝게 층은 보이지 않는다.
 *  최상위 층은 host 의 opacity·blend 를 받지 않으므로 올라가는 판에 단다 */
const BLEND: Record<Slot, string | null> = { highlighter: 'multiply', highlighterDark: 'lighten', pen: null };
const Z_TOP = 2147483647;

/** 페이지 CSS 가 건드리지 못하게 모든 속성을 초기화한 뒤 필요한 것만 !important 로 */
export function setHostStyle(el: HTMLElement, props: Record<string, string>): void {
  el.style.setProperty('all', 'initial', 'important');
  for (const [k, v] of Object.entries(props)) el.style.setProperty(k, v, 'important');
}

function makeLayer(name: string, z: number, blend: string | null): { host: HTMLElement; top: HTMLDivElement; group: SVGGElement } {
  const host = document.createElement('inkline-ink');
  host.dataset.inkline = name;
  setHostStyle(host, {
    display: 'block',
    position: 'absolute',
    left: '0',
    top: '0',
    width: '0',
    height: '0',
    overflow: 'visible',
    'pointer-events': 'none',
    'z-index': String(z),
  });
  // 최상위 층에 올라가는 판. 최상위 층의 absolute 는 문서 원점 기준이라 스크롤을 따라간다.
  // popover 기본 스타일(inset·margin·border·background·overflow)은 all:initial 로 지운다
  const top = document.createElement('div');
  top.setAttribute('popover', 'manual');
  // style 속성 대신 CSSOM: 페이지 CSP(style-src)가 막지 않는다
  top.style.cssText = 'all:initial;display:block;position:absolute;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none';
  if (blend) top.style.setProperty('mix-blend-mode', blend);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', '1');
  svg.setAttribute('height', '1');
  svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible;pointer-events:none';
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('fill', 'none');
  g.setAttribute('stroke-linecap', 'round');
  g.setAttribute('stroke-linejoin', 'round');
  svg.append(g);
  top.append(svg);
  host.attachShadow({ mode: 'closed' }).append(top);
  return { host, top, group: g };
}

export class InkLayer {
  private readonly hosts: HTMLElement[];
  private readonly tops: HTMLDivElement[];
  private readonly groups: Record<Slot, SVGGElement>;

  constructor() {
    // 순서대로 올린다: 펜이 형광펜 위
    const slots: Slot[] = ['highlighter', 'highlighterDark', 'pen'];
    const layers = slots.map((slot, i) => makeLayer(slot, Z_TOP - slots.length + i, BLEND[slot]));
    this.hosts = layers.map((l) => l.host);
    this.tops = layers.map((l) => l.top);
    this.groups = Object.fromEntries(slots.map((slot, i) => [slot, layers[i].group])) as Record<Slot, SVGGElement>;
  }

  /** 페이지가 <html> 을 갈아 끼웠거나 처음이면 붙인다 */
  attach(): void {
    for (const host of this.hosts) {
      if (!host.isConnected) document.documentElement.append(host);
    }
  }

  /** 최상위 층 맨 위로 다시 올린다 (나중에 보인 것이 위: 그 사이 열린 모달·전체 화면 요소보다 위로) */
  raise(): void {
    for (const top of this.tops) {
      if (top.matches(':popover-open')) top.hidePopover();
      top.showPopover();
    }
  }

  /** 문서 원점의 화면 위치. 선 좌표 = client 좌표 - origin (html 의 position·여백과 무관하게 맞는다) */
  origin(): { x: number; y: number } {
    const r = this.tops[0].getBoundingClientRect();
    return { x: r.left, y: r.top };
  }

  createPath(slot: Slot, color: string, width: number): SVGPathElement {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('stroke', color);
    path.setAttribute('stroke-width', String(width));
    this.groups[slot].append(path);
    return path;
  }

  /** 글 (펜 층). at 은 첫 줄 왼쪽 가운데 (문서 좌표), size 는 글자 크기, 줄마다 tspan */
  createText(lines: string[], at: Point, color: string, size: number): SVGTextElement {
    const m = textMetrics(size);
    const text = document.createElementNS(SVG_NS, 'text');
    text.setAttribute('fill', color);
    text.setAttribute('font-family', TEXT_FONT.family);
    text.setAttribute('font-size', String(m.size));
    text.setAttribute('font-weight', String(TEXT_FONT.weight));
    text.style.whiteSpace = 'pre'; // 이어진 빈칸도 그대로
    const [x, y] = xy(at).split(' ');
    lines.forEach((line, i) => {
      const span = document.createElementNS(SVG_NS, 'tspan');
      span.setAttribute('x', x);
      if (i === 0) span.setAttribute('y', y);
      else span.setAttribute('dy', String(m.line));
      span.setAttribute('dominant-baseline', 'central');
      span.textContent = line || ' '; // 빈 줄도 줄 높이를 차지하게
      text.append(span);
    });
    this.groups.pen.append(text);
    return text;
  }

  /** 글자 크기를 바꾼다 (첫 줄 자리는 그대로, 줄 간격도 크기에 맞춰) */
  setTextSize(text: SVGTextElement, size: number): void {
    const m = textMetrics(size);
    text.setAttribute('font-size', String(m.size));
    [...text.children].forEach((span, i) => {
      if (i > 0) span.setAttribute('dy', String(m.line));
    });
  }

  /** 손 도구로 고른 것의 손잡이·점선 상자를 담을 묶음 (고른 요소 바로 앞뒤에 붙여 같은 영역을 따른다) */
  createHandles(): SVGGElement {
    return document.createElementNS(SVG_NS, 'g');
  }

  /** 손잡이를 다시 그린다. frame: 점선 상자 (원·선·글. 사각형·화살표는 없음), handles: 손잡이 가운데 (도형만).
   *  점선은 도형 아래 묶음(under), 손잡이는 위 묶음(over)에 그린다: 점선이 테두리와 닿는 곳에서 선 색을 흐리지 않게 */
  drawHandles(under: SVGGElement, over: SVGGElement, frame: Box | null, handles: Point[]): void {
    const rect = (x: number, y: number, w: number, h: number, attrs: Record<string, string>) => {
      const r = document.createElementNS(SVG_NS, 'rect');
      for (const [k, v] of Object.entries({ x, y, width: w, height: h })) r.setAttribute(k, String(v));
      for (const [k, v] of Object.entries(attrs)) r.setAttribute(k, v);
      return r;
    };
    if (frame) {
      const [a, b] = frame;
      under.replaceChildren(rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y),
        { fill: 'none', stroke: '#2f6feb', 'stroke-width': '1', 'stroke-dasharray': '4 3' }));
    } else under.replaceChildren();
    over.replaceChildren(...handles.map((h) => rect(h.x - HANDLE / 2, h.y - HANDLE / 2, HANDLE, HANDLE,
      { fill: '#ffffff', stroke: '#2f6feb', 'stroke-width': '1.5', rx: '1.5', 'data-handle': '' })));
  }

  /** 되돌리기로 다시 보이게 */
  restore(slot: Slot, el: SVGElement): void {
    this.groups[slot].append(el);
  }

  /** 따로 스크롤되는 영역 하나에 붙은 선을 담는 상자. 영역의 보이는 크기로 잘라 보인다 (anchor.ts 가 옮긴다) */
  createView(slot: Slot): { box: SVGSVGElement; group: SVGGElement } {
    const box = document.createElementNS(SVG_NS, 'svg');
    box.style.cssText = 'overflow:hidden';
    const group = document.createElementNS(SVG_NS, 'g');
    box.append(group);
    this.groups[slot].append(box);
    return { box, group };
  }

  /** host 를 떼면 최상위 층에서도 내려간다 */
  destroy(): void {
    for (const host of this.hosts) host.remove();
  }
}
