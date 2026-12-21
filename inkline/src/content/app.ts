// 그리기 모드 본체: 도구 상태, 포인터로 선·도형 긋기·글 쓰기·지우기·옮기기(손), 되돌리기, 키보드.
// 켜면 도구 막대와 투명 판이 페이지를 덮고, 끄면(닫기 버튼·단축키, 또는 선이 없을 때 Esc) 판만 걷어
// 페이지를 다시 쓸 수 있다. 그린 선은 남는다.
// 캡처 버튼을 누르면 화면을 끌어 사각형을 고르고, 놓으면 그 부분을 그린 선과 함께 PNG 로 클립보드에 복사한다.
// 찍은 것은 service worker 가 캡처 기록에 남기고, 기록 목록에서 다시 복사·저장한다.
// 켜 있는 동안만 듣는 이벤트: 키, 전체 화면·모달 열림(최상위 층에 다시 올리기), SPA 주소 바뀜. 끄면 모두 뗀다.
import { isShot, shotRect, type Rect } from '../ink/capture';
import { addPoint, hitsBox, hitsStroke, smoothPath, straighten, type Point } from '../ink/geometry';
import { keyName } from '../ink/keys';
import { grabs, moveDelta, offset } from '../ink/move';
import { handleAt, handleCursor, handlesOf, resizeBox, type Box } from '../ink/resize';
import {
  CUSTOM,
  PALETTE,
  TOOLS,
  clampPt,
  colorOf,
  inkOf,
  isColorless,
  isLockable,
  isShape,
  ptPx,
  pxPt,
  sizeKindOf,
  swatchOf,
  type InkTool,
  type SizeKind,
  type Swatch,
  type Tool,
} from '../ink/palette';
import { MAX_SAMPLES, SAMPLE_GAP, decide, gridDark, type ShadeGrid, type Votes } from '../ink/shade';
import { shapeEnd, shapeOutline, type Shape, type ShapeOutline } from '../ink/shapes';
import { t } from '../shared/i18n';
import type { ShotInfo } from '../shared/messages';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, type Settings } from '../shared/settings';
import { Anchors, type Pin } from './anchor';
import { ask, dataUrlBlob, download } from './image';
import { InkLayer, slotOf } from './layer';
import { darkAt, pageIsDark, screenGrid } from './page';
import { forwardWheel } from './scroll';
import { Toolbar } from './toolbar';

interface Stroke {
  /** 색 묶음과 층 (도형은 pen) */
  tool: InkTool;
  /** 도형이면 종류. points 는 끄는 동안 [시작점, 지금 점], 끝나면 테두리 꺾은선 */
  shape?: Shape;
  /** 글이면 true. points 는 글 상자의 두 모서리 (지우개는 상자 안쪽도 지운다), 색은 stroke 대신 fill */
  text?: boolean;
  /** 고른 색. 바탕이 밝음↔어두움으로 바뀌면 이 색의 짝으로 다시 칠한다 */
  swatch: Swatch;
  /** 어두운 바탕용 색으로 칠했는지. 형광펜은 그은 자리 바탕(층도 따라 고른다), 펜·도형·글은 페이지 밝기 */
  dark: boolean;
  points: Point[];
  width: number;
  el: SVGPathElement | SVGTextElement;
  /** 따로 스크롤되는 영역에 붙었으면 그 영역 (points 는 그은 때의 선 층 좌표 그대로) */
  pin?: Pin;
  /** 손으로 옮긴 거리: 요소의 d·글 위치 + shift = points. 옮긴 적 없으면 없음 */
  shift?: Point;
  /** 도형이면 다시 만들 수 있는 상자 [시작점, 실제 끝점] (points 와 같은 좌표). 크기 조절 손잡이가 쓴다 */
  box?: Box;
}

/** 형광펜 한 획의 바탕 표본 (ink/shade.ts). 창 좌표로 모은다. 화면을 찍어야 하는 점은 격자가 올 때까지 pending */
interface Vote {
  votes: Votes;
  samples: number;
  last: Point;
  grid: ShadeGrid | null;
  asked: boolean;
  pending: Point[];
}

/** 놓인 자리와 모양. 옮기기·크기 조절·굵기를 되돌릴 때 이 값으로 돌아간다 (d: 도형 path, textSize: 글자 크기) */
interface Placement {
  points: Point[];
  shift?: Point;
  pin?: Pin;
  box?: Box;
  width: number;
  d?: string | null;
  textSize?: number;
}

const placementOf = (s: Stroke): Placement => ({
  points: s.points,
  shift: s.shift,
  pin: s.pin,
  box: s.box,
  width: s.width,
  d: s.el.getAttribute('d'),
  textSize: s.text ? Number(s.el.getAttribute('font-size')) : undefined,
});

/** 되돌리기 단위: 선 하나 추가, 지우개 한 번·모두 지우기로 사라진 선들, 손으로 하나 옮기기·크기 조절·굵기 바꾸기 (from: 그 전 자리·모양).
 *  repeat: 키·− + 를 누르고 있어 반복된 굵기 바꾸기(size)·방향키 옮기기(nudge)는 앞 단위에 합친다 */
type Action =
  | { kind: 'add'; strokes: Stroke[] }
  | { kind: 'remove'; strokes: Stroke[] }
  | { kind: 'edit'; strokes: [Stroke]; from: Placement; repeat?: 'size' | 'nudge' };

// 키는 keyName(e) 로 본다: 영문·숫자는 적힌 글자(QWERTZ·AZERTY 에서도 Q·Z), 한글 입력 등은 자판 위치.
// 숫자 줄 = 도구 1~8 (막대 순서), 그 아래 줄 = 지금 도구의 기본색 1~5, - + = 지금 도구의 크기 1pt 작게·크게 (+ 는 = 키로도).
// 손: - + 는 고른 것의 굵기·글자 크기, 방향키는 고른 것 옮기기 (1px, Shift 10px)
const KEY_TOOLS: Record<string, Tool> = Object.fromEntries(
  TOOLS.flatMap((tool, i) => [
    [`Digit${i + 1}`, tool],
    [`Numpad${i + 1}`, tool],
  ]),
);
const KEY_COLORS: Record<string, number> = { KeyQ: 0, KeyW: 1, KeyE: 2, KeyR: 3, KeyT: 4 };
const KEY_SIZES: Record<string, number> = { Minus: -1, Plus: 1 };
const KEY_NUDGE: Record<string, Point> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };
/** Shift+방향키로 옮기는 거리 (px) */
const NUDGE_FAR = 10;

/** 글을 쓰는 동안 페이지에 알리지 않는 포커스 이동 (onFocusMove) */
const FOCUS_EVENTS = ['focusin', 'focus', 'focusout', 'blur'] as const;
/** 가운데 버튼의 포인터·마우스 이벤트. 켜 있는 동안 가운데 버튼은 페이지 조작 모드 켜고 끄기 몫 (onMiddle) */
const MIDDLE_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'auxclick'] as const;

/** 다음 화면이 그려질 때까지 (숨긴 막대가 실제로 화면에서 빠진 뒤 찍게 두 프레임) */
const nextPaint = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/** 선이 속한 페이지: # 뒤만 바뀐 것은 같은 페이지 */
const routeOf = () => location.href.split('#')[0];

export class Inkline {
  active = false;
  private readonly layer = new InkLayer();
  private readonly anchors = new Anchors(this.layer);
  private readonly toolbar: Toolbar;
  private settings: Settings = DEFAULT_SETTINGS;
  private dark = false;
  private readonly strokes = new Set<Stroke>();
  private readonly history: Action[] = [];
  /** straight: 지금 반듯하게 (선은 직선, 도형은 정사각형·정원·45° 화살표) = locked 이거나 Shift.
   *  locked: 그 도구를 반듯하게 고정해 두고 시작. Shift 와 무관하게 끝까지 straight */
  private drawing: { pointerId: number; stroke: Stroke; straight: boolean; locked: boolean; vote?: Vote } | null = null;
  private erasing: { pointerId: number; last: Point; removed: Stroke[] } | null = null;
  /** 손으로 끄는 중. start: 누른 점, delta: 지금까지 옮긴 거리 (Shift 면 한 방향) */
  private moving: { pointerId: number; stroke: Stroke; start: Point; delta: Point } | null = null;
  /** 손잡이로 도형 크기를 바꾸는 중. handle: from.box 기준 손잡이 번호 */
  private resizing: { pointerId: number; stroke: Stroke; handle: number; from: Placement } | null = null;
  /** 손으로 고른 것. 둘레에 점선 상자, 도형이면 손잡이. − +·- + 가 굵기·글자 크기를 바꾸고 방향키가 옮긴다 */
  private selected: Stroke | null = null;
  /** 손잡이 (고른 것 바로 뒤) 와 점선 상자 (바로 앞) */
  private readonly handles = this.layer.createHandles();
  private readonly frame = this.layer.createHandles();
  /** 글 입력란이 열려 있다. at: 첫 줄 왼쪽 가운데 (문서 좌표) */
  private writing: { at: Point } | null = null;
  /** 지금 선을 그린 페이지 주소 (routeOf) */
  private route = '';
  /** 영역 캡처: 캡처 버튼을 눌러 사각형을 고르는 중 (도구는 그대로, 찍거나 취소하면 돌아간다) */
  private capturing = false;
  /** 사각형을 끄는 중. start: 누른 곳 (화면 좌표) */
  private shooting: { pointerId: number; start: Point } | null = null;
  /** 찍어서 자르는 중 (그동안 다시 캡처하지 않는다) */
  private shotBusy = false;
  /** 캡처 확대 창에 쓰는 찍어 둔 화면. 고르는 동안만 들고 있고 끝나면 버린다 (화면 한 장 크기의 메모리) */
  private peek: ImageBitmap | null = null;
  /** 확대 창 화면 요청 번호: 늦게 온 답(그 사이 캡처를 끝냈거나 스크롤로 다시 찍음)은 버린다 */
  private peekAsk = 0;
  private peekTimer = 0;
  /** 캡처 고르는 동안 판 위의 마지막 포인터 (화면 좌표). 판 밖(도구 막대 위)이면 null */
  private pointer: Point | null = null;
  /** 페이지 조작 모드: 가운데 버튼으로 켜고 끈다. 판이 포인터를 받지 않아 페이지를 진짜 마우스로 누르고, 키도 페이지 몫.
   *  도구 막대·선은 그대로 */
  private passing = false;

  constructor(readonly build: string) {
    this.toolbar = new Toolbar({
      tool: (t) => this.setTool(t),
      color: (t, id) => this.setColor(t, id),
      pick: (t, hex) => this.setColor(t, CUSTOM, hex),
      size: (dir, repeat) => this.stepSize(dir, repeat),
      undo: () => this.undo(),
      clear: () => this.clear(),
      capture: () => this.setCapture(!this.capturing),
      shots: () => ask({ type: 'inkline-shots' }).then((r) => r.shots),
      reuse: (shot, save) => this.reuse(shot, save),
      forget: () => ask({ type: 'inkline-shots-clear' }).then(() => {}),
      image: (shot) => ask({ type: 'inkline-shot', id: shot.id }).then((r) => dataUrlBlob(r.url)),
      remove: (shot) => ask({ type: 'inkline-shot-delete', id: shot.id }).then(() => {}),
      close: () => this.deactivate(),
    });
    const s = this.toolbar.surface;
    s.addEventListener('pointerdown', this.onDown);
    s.addEventListener('pointermove', this.onMove);
    s.addEventListener('pointerup', this.onUp);
    s.addEventListener('pointercancel', this.onUp);
    // 판이 휠을 가로막으므로 안쪽 스크롤 상자에 대신 굴려 준다 (preventDefault 하려고 passive: false)
    s.addEventListener('wheel', this.onWheel, { passive: false });
    // 오른쪽 버튼은 모두 지우기라 판 위에서는 오른쪽 메뉴를 띄우지 않는다
    s.addEventListener('contextmenu', this.onContextMenu);
    s.addEventListener('lostpointercapture', this.onUp);
    s.addEventListener('pointerleave', this.onLeave);
    void loadSettings().then((loaded) => {
      this.settings = loaded;
      this.render();
    });
  }

  toggle(): void {
    if (this.active) this.deactivate();
    else this.activate();
  }

  activate(): void {
    if (this.active) return;
    // 판을 띄우기 전에 잰다 (판이 덮으면 elementFromPoint 가 판을 돌려준다)
    const dark = pageIsDark();
    if (dark !== this.dark) {
      const was = this.dark;
      this.dark = dark;
      // 꺼 둔 사이 페이지가 밝음↔어두움으로 바뀌었으면 페이지를 따라 칠한 선도 새 방식으로 (어두운 형광색을 곱하면 글자를 가린다).
      // 페이지와 다른 바탕(어두운 페이지 속 밝은 이미지 등)에 그은 형광펜은 그대로
      for (const st of this.allStrokes()) if (st.dark === was) this.setDark(st, dark);
    }
    this.onRoute(); // 꺼 둔 사이 SPA 가 다른 화면으로 갔으면 옛 선을 걷는다
    this.layer.attach();
    this.layer.raise();
    this.anchors.refresh();
    this.render();
    this.toolbar.show();
    addEventListener('keydown', this.onKey, true);
    addEventListener('keyup', this.onKeyQuiet, true);
    addEventListener('keypress', this.onKeyQuiet, true);
    addEventListener('toggle', this.onToggle, true);
    for (const type of FOCUS_EVENTS) addEventListener(type, this.onFocusMove, true);
    for (const type of MIDDLE_EVENTS) addEventListener(type, this.onMiddle, true);
    document.addEventListener('fullscreenchange', this.raise);
    navigation.addEventListener('currententrychange', this.onRoute);
    this.active = true;
  }

  deactivate(): void {
    if (!this.active) return;
    this.setCapture(false);
    this.finishStroke();
    this.finishErase();
    this.finishMove();
    this.finishResize();
    this.select(null);
    this.finishText();
    this.passing = false; // 다시 켜면 그리기부터
    this.toolbar.hide();
    removeEventListener('keydown', this.onKey, true);
    removeEventListener('keyup', this.onKeyQuiet, true);
    removeEventListener('keypress', this.onKeyQuiet, true);
    removeEventListener('toggle', this.onToggle, true);
    for (const type of FOCUS_EVENTS) removeEventListener(type, this.onFocusMove, true);
    for (const type of MIDDLE_EVENTS) removeEventListener(type, this.onMiddle, true);
    document.removeEventListener('fullscreenchange', this.raise);
    navigation.removeEventListener('currententrychange', this.onRoute);
    this.active = false;
  }

  // ── 최상위 층·주소 ──────────────────────────────────────────
  /** 선·판을 최상위 층 맨 위로 (나중에 보인 것이 위: 그 사이 들어간 전체 화면 요소·모달보다 위로). 판이 맨 위 */
  private readonly raise = (): void => {
    this.layer.attach();
    this.layer.raise();
    this.toolbar.raise();
  };

  /** 페이지의 모달 <dialog>·popover 가 열리면 다시 올린다. toggle 은 버블링하지 않아 capture 로 듣는다.
   *  우리 popover 의 toggle 은 닫힌 shadow 밖으로 나오지 않는다 */
  private readonly onToggle = (e: Event): void => {
    if ((e as ToggleEvent).newState === 'open') this.raise();
  };

  /** 글을 쓰는 동안 포커스가 입력란으로 오가는 것을 페이지에 알리지 않는다.
   *  포커스를 창 안에 가두는 모달·첨부 미리보기 창은 창 밖(<html> 끝의 inkline-ui)으로 간 포커스를 focusin 에서 되가져가
   *  글자가 입력란에 들어가지 않는다. window capture 가 페이지의 어느 리스너보다 먼저라 여기서 멈춘다 */
  private readonly onFocusMove = (e: FocusEvent): void => {
    if (!this.writing) return;
    const to = e.type === 'focusin' || e.type === 'focus' ? e.target : e.relatedTarget;
    if (to === this.toolbar.host) e.stopImmediatePropagation();
  };

  /** 가운데 버튼: 페이지 조작 모드를 켜고 끈다. 판 위든 페이지 위든 window capture 에서 받아
   *  페이지에는 보내지 않는다 (링크를 새 탭으로 열기·자동 스크롤·붙여넣기가 함께 일어나지 않게) */
  private readonly onMiddle = (e: MouseEvent): void => {
    if (e.button !== 1 || !e.isTrusted) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type !== 'pointerdown' || this.drawing || this.erasing || this.moving || this.resizing || this.shooting) return;
    this.setPass(!this.passing);
  };

  /** 페이지 조작 모드를 켜고 끈다. 켜면 하던 일(캡처 고르기·글 쓰기·고르기·열린 목록)을 끝낸다 */
  private setPass(on: boolean): void {
    if (on === this.passing) return;
    if (on) {
      this.setCapture(false);
      this.finishText();
      this.select(null);
      this.toolbar.closeMenus();
      this.toolbar.setGrab(null);
    }
    this.passing = on;
    this.render();
    this.raise(); // 조작 모드는 모달로 띄우지 않는다 (모달이면 페이지가 inert), 돌아오면 다시 판단
    if (on) this.toolbar.toast(t('passOn'));
    else this.toolbar.hideToast();
  }

  /** SPA 가 다른 화면으로 가면(# 만 바뀐 것은 제외) 옛 화면 좌표의 선을 모두 지운다. Ctrl+Z 로 되돌린다 */
  private readonly onRoute = (): void => {
    const route = routeOf();
    if (route === this.route) return;
    this.route = route;
    this.finishStroke();
    this.finishErase();
    this.finishMove();
    this.finishResize();
    this.finishText();
    this.clear();
  };

  /** 확장을 다시 불러온 뒤 새 버전이 옛 인스턴스를 걷어 낼 때 */
  destroy(): void {
    this.deactivate();
    this.anchors.destroy();
    this.layer.destroy();
    this.toolbar.destroy();
  }

  // ── 도구 ────────────────────────────────────────────────────
  private update(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    this.render();
  }

  /** 도구를 고른다. 이미 고른 도구를 다시 고르면(버튼·숫자 키) 그 도구의 반듯하게 고정을 켜고 끈다.
   *  repeat: 숫자 키를 누르고 있어 반복된 것 (켜고 끄기를 되풀이하지 않는다) */
  private setTool(tool: Tool, repeat = false): void {
    if (this.passing) {
      this.setPass(false); // 조작 모드에서 도구를 누르면 그 도구로 다시 그리기. 지금 도구면 고정을 바꾸지 않는다
      if (tool === this.settings.tool) return;
    }
    if (this.capturing) {
      this.setCapture(false); // 캡처를 그만두고 그 도구로. 지금 도구를 눌렀으면 캡처 취소만 (고정을 바꾸지 않는다)
      if (tool === this.settings.tool) return;
    }
    if (tool === this.settings.tool && isLockable(tool)) {
      if (!repeat && !this.drawing) this.update({ locked: { ...this.settings.locked, [tool]: !this.settings.locked[tool] } });
      return;
    }
    this.finishText();
    if (!this.moving && !this.resizing) this.toolbar.setGrab(null); // 손으로 돌아왔을 때 옛 커서가 남지 않게
    if (tool !== 'hand') this.select(null);
    this.update({ tool, inkTool: inkOf(tool, this.settings.inkTool) });
  }

  /** 색을 고르면 그 색을 쓰는 도구로: 도형·글이면 그대로, 지우개·손이면 직전 묶음의 펜·형광펜으로.
   *  custom: 색 고르기로 고른 색 (id 는 CUSTOM) */
  private setColor(ink: InkTool, id: string, custom?: string): void {
    this.setCapture(false);
    const { tool } = this.settings;
    const keep = !isColorless(tool) && inkOf(tool, ink) === ink;
    this.update({
      tool: keep ? tool : ink,
      inkTool: ink,
      colors: { ...this.settings.colors, [ink]: id },
      ...(custom ? { custom: { ...this.settings.custom, [ink]: custom } } : {}),
    });
  }

  /** − +·- +: 손으로 고른 것이 있으면 그것의 굵기·글자 크기, 아니면 지금 도구의 크기를 dir pt (손이고 고른 것이 없으면 아무것도) */
  private stepSize(dir: number, repeat: boolean): void {
    if (this.settings.tool === 'hand') {
      if (this.selected) this.stepSelected(dir, repeat);
      return;
    }
    const kind = sizeKindOf(this.settings.tool);
    const pt = clampPt(kind, this.settings.pt[kind] + dir);
    if (pt !== this.settings.pt[kind]) this.update({ pt: { ...this.settings.pt, [kind]: pt } });
  }

  /** 지금 도구의 크기 (CSS px: 선 굵기·글자 크기·지우개 반지름) */
  private size(kind: SizeKind): number {
    return ptPx(this.settings.pt[kind]);
  }

  /** 고른 것의 크기 묶음과 지금 크기 (CSS px) */
  private sizeOfStroke(s: Stroke): { kind: SizeKind; px: number } {
    if (s.text) return { kind: 'text', px: Number(s.el.getAttribute('font-size')) };
    return { kind: s.tool === 'highlighter' ? 'highlighter' : 'pen', px: s.width };
  }

  private swatch(ink: InkTool): Swatch {
    return swatchOf(ink, this.settings.colors[ink], this.settings.custom[ink]);
  }

  private render(): void {
    const { tool, inkTool, colors, custom, pt, locked } = this.settings;
    let size: { kind: SizeKind; pt: number } | null = null;
    if (tool !== 'hand') size = { kind: sizeKindOf(tool), pt: pt[sizeKindOf(tool)] };
    else if (this.selected) {
      const { kind, px } = this.sizeOfStroke(this.selected);
      size = { kind, pt: clampPt(kind, pxPt(px)) };
    }
    this.toolbar.render({
      tool,
      inkTool,
      colorId: colors[inkTool],
      custom: custom[inkTool],
      pt,
      size,
      locked,
      dark: this.dark,
      capturing: this.capturing,
      passing: this.passing,
      canUndo: this.history.length > 0,
      hasInk: this.strokes.size > 0,
    });
  }

  // ── 포인터 ──────────────────────────────────────────────────
  private toPoints(e: PointerEvent): Point[] {
    const o = this.layer.origin();
    const events = e.getCoalescedEvents?.() ?? [];
    return (events.length ? events : [e]).map((ev) => ({ x: ev.clientX - o.x, y: ev.clientY - o.y }));
  }

  private readonly onDown = (e: PointerEvent): void => {
    // 왼쪽 버튼은 지금 도구 (Shift 나 반듯하게 고정이면 직선·정사각형), 오른쪽 버튼은 모두 지우기 (Ctrl+Z 로 되돌림)
    const right = e.button === 2;
    if ((e.button !== 0 && !right) || this.drawing || this.erasing || this.moving || this.resizing || this.shooting) return;
    e.preventDefault();
    if (this.toolbar.closeMenus()) return; // 열린 색·크기 목록 밖을 누르면 닫기만
    if (right) {
      if (!this.capturing) this.clear(); // 캡처 고르는 중에는 지우지 않는다
      return;
    }
    if (this.capturing) {
      if (this.shooting || this.shotBusy) return;
      this.toolbar.surface.setPointerCapture(e.pointerId);
      this.shooting = { pointerId: e.pointerId, start: { x: e.clientX, y: e.clientY } };
      return;
    }
    const { tool } = this.settings;
    if (tool === 'text') {
      // 쓰는 중에 판을 누르면 끝내기만, 아니면 누른 곳에 입력란
      if (this.writing) this.finishText();
      else this.startText(e);
      return;
    }
    this.toolbar.surface.setPointerCapture(e.pointerId);
    this.anchors.refresh();
    const [p] = this.toPoints(e);
    if (tool === 'hand') {
      // 고른 도형의 손잡이가 먼저, 아니면 누른 곳의 맨 위 항목을 골라 옮긴다 (빈 곳이면 고르기를 푼다)
      const handle = this.selected ? this.handleUnder(this.selected, p) : -1;
      if (handle >= 0) {
        const s = this.selected!;
        this.resizing = { pointerId: e.pointerId, stroke: s, handle, from: placementOf(s) };
        this.toolbar.setGrab(handleCursor(s.shape!, handle));
        return;
      }
      const stroke = this.pickAt(p);
      this.select(stroke);
      if (!stroke) return;
      this.moving = { pointerId: e.pointerId, stroke, start: p, delta: { x: 0, y: 0 } };
      this.toolbar.setGrab('grabbing');
      return;
    }
    if (tool === 'eraser') {
      this.erasing = { pointerId: e.pointerId, last: p, removed: [] };
      this.eraseAlong(p, p);
      return;
    }
    const ink = inkOf(tool, this.settings.inkTool);
    const width = this.size(sizeKindOf(tool));
    const swatch = this.swatch(ink);
    // 형광펜은 누른 자리 바탕으로 섞는 방식을 먼저 고르고, 끄는 동안 지나간 바탕의 다수결로 고친다 (한 화면에 밝은 곳·어두운 곳이 섞인 페이지)
    const highlight = ink === 'highlighter';
    const at = highlight ? darkAt(e.clientX, e.clientY, this.dark) : this.dark;
    const dark = at === 'screen' ? this.dark : at;
    const el = this.layer.createPath(slotOf(ink, dark), colorOf(swatch, dark), width);
    const stroke: Stroke = { tool: ink, shape: isShape(tool) ? tool : undefined, swatch, dark, width, points: [p], el };
    const locked = isLockable(tool) && this.settings.locked[tool];
    const start = { x: e.clientX, y: e.clientY };
    const vote: Vote | undefined = highlight
      ? { votes: { dark: 0, light: 0 }, samples: 0, last: start, grid: null, asked: false, pending: [] }
      : undefined;
    this.drawing = { pointerId: e.pointerId, stroke, straight: locked || e.shiftKey, locked, vote };
    if (vote) this.sample(stroke, vote, start, at);
    this.redraw();
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private readonly onWheel = (e: WheelEvent): void => {
    if (!e.isTrusted) return;
    this.finishText(); // 입력란은 화면에 붙어 있어 스크롤을 따라가지 못한다: 쓴 데까지 남긴다
    if (forwardWheel(e)) e.preventDefault();
  };

  private readonly onMove = (e: PointerEvent): void => {
    if (this.capturing) {
      this.pointer = { x: e.clientX, y: e.clientY };
      this.showLoupe();
    }
    if (this.shooting?.pointerId === e.pointerId) {
      const r = this.shotOf(e);
      this.toolbar.showShot(r.width || r.height ? r : null);
    } else if (this.drawing?.pointerId === e.pointerId) {
      const { stroke } = this.drawing;
      const pts = this.toPoints(e);
      // 도형은 시작점과 지금 점만 있으면 된다
      if (stroke.shape) stroke.points = [stroke.points[0], pts[pts.length - 1]];
      else for (const p of pts) addPoint(stroke.points, p);
      this.drawing.straight = this.drawing.locked || e.shiftKey;
      const { vote } = this.drawing;
      const at = { x: e.clientX, y: e.clientY };
      if (vote && vote.samples < MAX_SAMPLES && Math.hypot(at.x - vote.last.x, at.y - vote.last.y) >= SAMPLE_GAP) {
        this.sample(stroke, vote, at);
        this.judge(stroke, vote, false);
      }
      this.redraw();
    } else if (this.erasing?.pointerId === e.pointerId) {
      for (const p of this.toPoints(e)) {
        this.eraseAlong(this.erasing.last, p);
        this.erasing.last = p;
      }
    } else if (this.moving?.pointerId === e.pointerId) {
      this.dragTo(e);
    } else if (this.resizing?.pointerId === e.pointerId) {
      this.resizeTo(e);
    } else if (this.settings.tool === 'hand' && !this.capturing && !this.drawing && !this.erasing && !this.moving && !this.resizing) {
      // 손잡이 위에서는 크기 조절 커서, 집을 수 있는 것 위에서는 손 커서
      const p = this.toPoints(e).at(-1)!;
      const handle = this.selected ? this.handleUnder(this.selected, p) : -1;
      if (handle >= 0) this.toolbar.setGrab(handleCursor(this.selected!.shape!, handle));
      else this.toolbar.setGrab(this.pickAt(p) ? 'grab' : null);
    }
  };

  private readonly onUp = (e: PointerEvent): void => {
    if (this.shooting?.pointerId === e.pointerId) {
      const r = this.shotOf(e);
      this.shooting = null;
      this.toolbar.showShot(null);
      // 누르기만 했으면(너무 작으면) 고르기를 계속한다. 끌다가 취소된 것(pointercancel 등)도 다시 고르게
      if (e.type === 'pointerup' && isShot(r)) this.capture(r);
    } else if (this.drawing?.pointerId === e.pointerId) {
      if (e.type === 'pointerup') this.drawing.straight = this.drawing.locked || e.shiftKey;
      this.finishStroke();
    } else if (this.erasing?.pointerId === e.pointerId) {
      this.finishErase();
      this.render();
    } else if (this.moving?.pointerId === e.pointerId) {
      if (e.type === 'pointerup') this.dragTo(e);
      this.finishMove();
      this.toolbar.setGrab('grab'); // 놓은 자리에 그대로 있다
    } else if (this.resizing?.pointerId === e.pointerId) {
      if (e.type === 'pointerup') this.resizeTo(e);
      this.finishResize();
    }
  };

  /** 판을 벗어나면(도구 막대 위로) 확대 창을 숨긴다. 끄는 중이면 포인터를 잡고 있어 그대로 */
  private readonly onLeave = (): void => {
    if (this.shooting) return;
    this.pointer = null;
    this.showLoupe();
  };

  /** 지우개로 지운 선을 되돌리기 기록에 남긴다 (지우던 도중에 닫아도 Ctrl+Z 로 살릴 수 있게) */
  private finishErase(): void {
    if (!this.erasing) return;
    const { removed } = this.erasing;
    if (removed.length) this.history.push({ kind: 'remove', strokes: removed });
    this.erasing = null;
  }

  /** 지금 긋는 모양과 지우개가 판정할 점들.
   *  선: 지나온 점. Shift 를 누르고 있거나 직선으로 고정했으면 시작점→현재 점 직선 (수평·수직 근처는 반듯하게).
   *  도형: 시작점과 현재 점으로 만든 모양. 아직 너무 작으면 null */
  private shown(): ShapeOutline | null {
    const { stroke, straight } = this.drawing!;
    const pts = stroke.points;
    const [a, b] = [pts[0], pts[pts.length - 1]];
    if (stroke.shape) return shapeOutline(stroke.shape, a, b, straight);
    const line = straight && pts.length > 1 ? straighten(a, b) : pts;
    return { d: smoothPath(line), points: line };
  }

  private redraw(): void {
    this.drawing!.stroke.el.setAttribute('d', this.shown()?.d ?? '');
  }

  private finishStroke(): void {
    if (!this.drawing) return;
    const { stroke, straight, vote } = this.drawing;
    if (vote) this.judge(stroke, vote, true);
    const shown = this.shown();
    if (stroke.shape) {
      const [a, b] = [stroke.points[0], stroke.points[stroke.points.length - 1]];
      stroke.box = [a, shapeEnd(stroke.shape, a, b, straight)];
    }
    this.drawing = null;
    // 도형 도구로 누르기만 했으면 아무것도 남기지 않는다
    if (!shown) {
      stroke.el.remove();
      return;
    }
    stroke.points = shown.points; // 지우개 판정도 보이는 모양으로
    // 따로 스크롤되는 영역 안에 그었으면 그 영역의 글자에 붙인다
    stroke.pin = this.anchors.pin(stroke.el, slotOf(stroke.tool, stroke.dark), stroke.points, stroke.width) ?? undefined;
    this.place(stroke);
    this.strokes.add(stroke);
    this.history.push({ kind: 'add', strokes: [stroke] });
    this.render();
  }

  // ── 손 (옮기기) ─────────────────────────────────────────────
  /** p(선 층 좌표)를 누르면 집히는 맨 위 항목. 펜 층(도형·글 포함)이 형광펜 층 위, 같은 층은 나중에 놓인 것이 위 */
  private pickAt(p: Point): Stroke | null {
    const list = [...this.strokes].reverse();
    for (const layer of ['pen', 'highlighter'] as const) {
      for (const s of list) {
        if (s.tool !== layer) continue;
        // 영역에 붙은 선은 영역이 스크롤한 만큼 옮겨 판정한다 (영역 밖으로 잘려 안 보이는 부분은 집지 않는다)
        const q = s.pin ? this.anchors.toStroke(s.pin, p) : p;
        if (q && grabs(s, q)) return s;
      }
    }
    return null;
  }

  /** 요소를 points 자리에 보이게: 옮긴 거리(shift)와 영역에 붙인 자리(pin.at)를 transform 하나로. extra: 끄는 중인 거리 */
  private place(s: Stroke, extra?: Point): void {
    const x = (s.shift?.x ?? 0) + (extra?.x ?? 0) - (s.pin?.at.x ?? 0);
    const y = (s.shift?.y ?? 0) + (extra?.y ?? 0) - (s.pin?.at.y ?? 0);
    if (x || y) s.el.setAttribute('transform', `translate(${x} ${y})`);
    else s.el.removeAttribute('transform');
  }

  /** 끄는 동안은 transform 만 바꾼다 (점·경로는 놓을 때 한 번) */
  private dragTo(e: PointerEvent): void {
    const m = this.moving!;
    m.delta = moveDelta(m.start, this.toPoints(e).at(-1)!, e.shiftKey);
    this.place(m.stroke, m.delta);
    this.showHandles(m.delta);
  }

  /** 놓은 자리로 점을 옮기고, 그 자리 기준으로 영역에 다시 붙인다 (영역 밖으로 꺼냈으면 문서에, 영역 안으로 넣었으면 그 영역에).
   *  맨 위로 올라오고, 되돌리기 한 단위로 남는다. 움직이지 않았으면 아무것도 남기지 않는다 */
  private finishMove(): void {
    if (!this.moving) return;
    const { stroke: s, delta } = this.moving;
    this.moving = null;
    if (!delta.x && !delta.y) {
      this.place(s);
      this.showHandles();
      return;
    }
    const from = placementOf(s);
    this.settle(s, delta);
    this.history.push({ kind: 'edit', strokes: [s], from });
    this.render();
  }

  /** delta 만큼 옮겨 놓고 그 자리 기준으로 영역에 다시 붙인다 (옮기기·크기 조절을 놓을 때). 맨 위로 올라온다 */
  private settle(s: Stroke, delta: Point): void {
    this.hide(s);
    // 영역에 붙은 선의 points 는 붙인 때 좌표: 지금 보이는 자리(선 층 좌표)로 바꿔서 다시 붙인다.
    // 그 사이 영역이 사라졌으면(볼 수 없으면) 붙은 채로 거리만 옮긴다
    const origin = s.pin?.anchor.origin;
    const keepPin = s.pin && !origin;
    const d = s.pin && origin ? { x: delta.x + origin.x - s.pin.at.x, y: delta.y + origin.y - s.pin.at.y } : delta;
    s.points = offset(s.points, d);
    if (s.box) s.box = offset(s.box, d) as Box;
    s.shift = { x: (s.shift?.x ?? 0) + d.x, y: (s.shift?.y ?? 0) + d.y };
    if (!keepPin) s.pin = this.anchors.pin(s.el, slotOf(s.tool, s.dark), s.points, s.width) ?? undefined;
    if (!s.pin || keepPin) this.show(s);
    this.place(s);
    this.strokes.delete(s);
    this.strokes.add(s);
    this.showHandles();
  }

  // ── 고르기·크기 조절·굵기 ────────────────────────────────────
  /** 손으로 누른 항목을 고른다 (빈 곳이면 null 로 풀기). 도형이면 손잡이도 생긴다 */
  private select(s: Stroke | null): void {
    const changed = s !== this.selected;
    this.selected = s;
    this.showHandles();
    if (changed) this.render(); // 막대의 크기가 고른 것의 크기를 보인다
  }

  /** 고른 도형 앞뒤에 점선 상자·손잡이를 그린다 (같은 영역을 따른다). 고른 도형이 사라졌으면 고르기를 푼다.
   *  extra: 옮기는 중인 거리 */
  private showHandles(extra?: Point): void {
    const s = this.selected;
    if (!s || !this.strokes.has(s) || !s.el.isConnected) {
      if (s) queueMicrotask(() => this.render()); // 고른 것이 사라졌다: 막대의 크기를 도구 쪽으로 (부른 쪽이 그리는 중일 수 있어 뒤로)
      this.selected = null;
      this.handles.remove();
      this.frame.remove();
      return;
    }
    if (this.handles.previousSibling !== s.el) s.el.after(this.handles);
    if (this.frame.nextSibling !== s.el) s.el.before(this.frame);
    // 상자는 points 좌표: shift 없이 영역 자리(pin.at)와 끄는 거리만
    const x = (extra?.x ?? 0) - (s.pin?.at.x ?? 0);
    const y = (extra?.y ?? 0) - (s.pin?.at.y ?? 0);
    for (const g of [this.handles, this.frame]) {
      if (x || y) g.setAttribute('transform', `translate(${x} ${y})`);
      else g.removeAttribute('transform');
    }
    const shaped = s.shape && s.box;
    this.layer.drawHandles(this.frame, this.handles, this.frameOf(s), shaped ? handlesOf(s.shape!, s.box!) : []);
  }

  /** 고른 것 둘레 점선 상자 (points 좌표). 원은 손잡이 상자, 선·글은 둘레에 조금 띄워서.
   *  사각형은 테두리가 곧 상자, 화살표는 양 끝 손잡이로 충분해 없음 */
  private frameOf(s: Stroke): Box | null {
    if (s.shape) return s.shape === 'ellipse' ? s.box! : null;
    const pad = s.width / 2 + 3;
    const xs = s.points.map((p) => p.x);
    const ys = s.points.map((p) => p.y);
    return [
      { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad },
      { x: Math.max(...xs) + pad, y: Math.max(...ys) + pad },
    ];
  }

  /** 고른 것의 굵기(선·도형)나 글자 크기(글)를 dir pt (+1 크게, -1 작게). 그려 둔 크기가 pt 로 떨어지지 않으면 가까운 pt 에서 센다.
   *  누를 때마다 되돌리기 한 단위, 누르고 있는 동안(repeat)은 한 단위 */
  private stepSelected(dir: number, repeat: boolean): void {
    const s = this.selected;
    if (!s || this.moving || this.resizing) return;
    const { kind, px } = this.sizeOfStroke(s);
    const next = ptPx(clampPt(kind, pxPt(px) + dir));
    if (Math.abs(next - px) < 1e-6) return;
    const from = placementOf(s);
    this.applySize(s, next);
    this.settle(s, { x: 0, y: 0 }); // 커져서 영역 밖으로 나가면 문서에 붙는다
    this.record(s, from, 'size', repeat);
    this.render();
  }

  /** 방향키: 고른 것을 d 만큼 옮긴다 (놓은 자리 기준으로 영역에 다시 붙인다). 누르고 있는 동안은 되돌리기 한 단위 */
  private nudge(d: Point, repeat: boolean): void {
    const s = this.selected;
    if (!s || this.moving || this.resizing) return;
    const from = placementOf(s);
    this.settle(s, d);
    this.record(s, from, 'nudge', repeat);
    this.render();
  }

  /** 바꾸기 하나를 되돌리기에 남긴다. repeat 이고 바로 앞이 같은 것의 같은 바꾸기면 앞 단위에 합친다 (처음 자리로 한 번에 돌아간다) */
  private record(s: Stroke, from: Placement, kind: 'size' | 'nudge', repeat: boolean): void {
    const last = this.history.at(-1);
    if (repeat && last?.kind === 'edit' && last.repeat === kind && last.strokes[0] === s) return;
    this.history.push({ kind: 'edit', strokes: [s], from, repeat: kind });
  }

  /** 선·도형은 굵기, 글은 글자 크기 (첫 줄 자리는 그대로, 지우개·손 판정 상자는 새로 잰다) */
  private applySize(s: Stroke, size: number): void {
    if (s.text) {
      const el = s.el as SVGTextElement;
      this.layer.setTextSize(el, size);
      const b = el.getBBox();
      const sh = s.shift ?? { x: 0, y: 0 };
      s.points = [{ x: b.x + sh.x, y: b.y + sh.y }, { x: b.x + b.width + sh.x, y: b.y + b.height + sh.y }];
    } else {
      s.width = size;
      s.el.setAttribute('stroke-width', String(size));
    }
  }

  /** 선 층 좌표 p 를 이 항목의 points 좌표로 (영역에 붙었으면 영역 스크롤만큼). 잘린 바깥도 바꾼다 (손잡이를 영역 밖으로 끌 때) */
  private toItem(s: Stroke, p: Point): Point | null {
    if (!s.pin) return p;
    const o = s.pin.anchor.origin;
    return o ? { x: p.x - o.x + s.pin.at.x, y: p.y - o.y + s.pin.at.y } : null;
  }

  private handleUnder(s: Stroke, p: Point): number {
    if (!s.shape || !s.box) return -1;
    const q = this.toItem(s, p);
    return q ? handleAt(handlesOf(s.shape!, s.box!), q) : -1;
  }

  /** 끄는 동안 도형을 새 상자로 다시 만든다. path 를 points 좌표로 새로 쓰므로 shift 는 0 */
  private resizeTo(e: PointerEvent): void {
    const { stroke: s, handle, from } = this.resizing!;
    const q = this.toItem(s, this.toPoints(e).at(-1)!);
    if (!q) return;
    const box = resizeBox(s.shape!, from.box!, handle, q, e.shiftKey);
    const outline = shapeOutline(s.shape!, box[0], box[1]);
    if (!outline) return; // 너무 작게 줄이면 마지막 크기에서 멈춘다
    s.el.setAttribute('d', outline.d);
    s.points = outline.points;
    s.box = box;
    s.shift = undefined;
    this.place(s);
    this.showHandles();
  }

  /** 크기 조절을 끝낸다: 바뀐 크기 기준으로 영역에 다시 붙이고 되돌리기 한 단위로. 그대로면 아무것도 남기지 않는다 */
  private finishResize(): void {
    if (!this.resizing) return;
    const { stroke: s, from } = this.resizing;
    this.resizing = null;
    if (s.box === from.box) return;
    this.settle(s, { x: 0, y: 0 });
    this.history.push({ kind: 'edit', strokes: [s], from });
    this.render();
  }

  // ── 영역 캡처 ───────────────────────────────────────────────
  /** 캡처 고르기를 켜고 끈다. 켜면 쓰던 글을 남기고 손으로 고른 것을 푼다 (점선 상자·손잡이가 찍히지 않게) */
  private setCapture(on: boolean): void {
    if (on === this.capturing || (on && this.shotBusy)) return;
    if (on) {
      this.setPass(false);
      this.finishText();
      this.select(null);
      this.toolbar.setGrab(null);
    }
    this.capturing = on;
    this.shooting = null;
    this.toolbar.showShot(null);
    this.render();
    this.peekOn(on);
  }

  // 캡처 확대 창: 고르기를 시작할 때 보이는 화면을 한 장 찍어 두고 커서 주변을 크게 그린다.
  // 페이지 픽셀은 content script 가 읽을 수 없어 service worker 가 찍는다. 스크롤·창 크기가 바뀌면 다시 찍는다
  private peekOn(on: boolean): void {
    const opts = { capture: true, passive: true } as const;
    if (on) {
      addEventListener('scroll', this.onPeekStale, opts);
      addEventListener('resize', this.onPeekStale, opts);
      this.takePeek();
    } else {
      removeEventListener('scroll', this.onPeekStale, opts);
      removeEventListener('resize', this.onPeekStale, opts);
      this.dropPeek();
      this.pointer = null;
      this.showLoupe();
    }
  }

  private takePeek(): void {
    const n = ++this.peekAsk;
    this.toolbar.bare(true); // 어둡게 덮은 판 없이 찍는다
    void nextPaint()
      .then(() => ask({ type: 'inkline-snapshot' }))
      .then((r) => createImageBitmap(dataUrlBlob(r.url)))
      .then((bmp) => {
        if (n !== this.peekAsk || !this.capturing) return bmp.close();
        this.peek = bmp;
        this.showLoupe();
      })
      .catch(() => {}) // 못 찍으면 확대 창 없이 고른다
      .finally(() => n === this.peekAsk && this.toolbar.bare(false));
  }

  /** 찍어 둔 화면을 버리고 확대 창을 숨긴다. 오는 중인 답도 버린다 */
  private dropPeek(): void {
    this.peekAsk++;
    clearTimeout(this.peekTimer);
    this.peek?.close();
    this.peek = null;
    this.toolbar.bare(false);
    this.showLoupe();
  }

  /** 스크롤·창 크기 변경: 찍어 둔 화면이 맞지 않는다. 멈추고 잠시 뒤 다시 찍는다 */
  private readonly onPeekStale = (): void => {
    if (!this.capturing) return;
    this.dropPeek();
    this.peekTimer = window.setTimeout(() => this.capturing && this.takePeek(), 300);
  };

  private showLoupe(): void {
    this.toolbar.showLoupe(this.capturing ? this.peek : null, this.pointer, this.shooting?.start);
  }

  /** 누른 곳부터 지금 포인터까지의 사각형 (화면 좌표, 창 안으로 자름) */
  private shotOf(e: PointerEvent): Rect {
    return shotRect(this.shooting!.start, { x: e.clientX, y: e.clientY }, innerWidth, innerHeight);
  }

  /** 막대·판을 숨기고 찍어 r 만 잘라 클립보드에 복사한다. 클립보드를 못 쓰면(http 페이지·권한) 파일로 저장한다.
   *  클립보드 쓰기는 놓는 순간(사용자 동작) 바로 시작하고 이미지는 나중에 채운다 (기다린 뒤에 쓰면 거절될 수 있다) */
  private capture(r: Rect): void {
    this.capturing = false;
    this.peekOn(false);
    this.shotBusy = true;
    this.render();
    void this.deliver(this.grab(r), new Date(), t('captureFailed')).finally(() => (this.shotBusy = false));
  }

  /** 이미지를 클립보드에 복사하고 알린다 (알림에 "파일로 저장"). 못 쓰면(http 페이지·권한) 파일로 저장한다.
   *  클립보드 쓰기는 누른 순간(사용자 동작) 바로 시작하고 이미지는 나중에 채운다 (기다린 뒤에 쓰면 거절될 수 있다).
   *  그래서 부르는 쪽은 이벤트 처리 안에서 기다리지 않고 바로 부른다. failed: 이미지를 못 얻었을 때 알림 */
  private deliver(png: Promise<Blob>, at: Date, failed: string): Promise<void> {
    png.catch(() => {}); // 실패는 아래에서 한 번만 다룬다
    let copied: Promise<unknown>;
    try {
      copied = navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    } catch (err) {
      copied = Promise.reject(err); // navigator.clipboard 가 없는 페이지 (http)
    }
    const save = (blob: Blob) => ({ label: t('captureSave'), run: () => download(blob, at) });
    return copied
      .then(async () => this.toolbar.toast(t('captureCopied'), save(await png)))
      .catch(async () => {
        const blob = await png.catch(() => null);
        if (!blob) return this.toolbar.toast(failed);
        download(blob, at);
        this.toolbar.toast(t('captureSaved')); // 누르지 않은 저장이라 왜 파일이 생기는지 알린다
      });
  }

  /** 캡처 기록의 한 장을 다시 클립보드에 복사하거나(save 면) 파일로 저장한다 */
  private reuse(shot: ShotInfo, save: boolean): void {
    const png = ask({ type: 'inkline-shot', id: shot.id }).then((r) => dataUrlBlob(r.url));
    const at = new Date(shot.at);
    if (!save) return void this.deliver(png, at, t('captureGone'));
    // 직접 누른 저장은 알리지 않는다: Chrome 이 폴더 창이나 다운로드 표시를 띄우고, 창에서 취소했는지는 알 수 없다
    png.then(
      (blob) => download(blob, at),
      () => this.toolbar.toast(t('captureGone')),
    );
  }

  /** 막대를 숨긴 화면을 service worker 가 찍어 r 만 잘라 준다 */
  private async grab(r: Rect): Promise<Blob> {
    this.toolbar.conceal(true);
    try {
      await nextPaint();
      const res = await ask({ type: 'inkline-capture', rect: r, viewW: innerWidth });
      return dataUrlBlob(res.url);
    } finally {
      this.toolbar.conceal(false);
    }
  }

  // ── 글 ──────────────────────────────────────────────────────
  private startText(e: PointerEvent): void {
    const [at] = this.toPoints(e);
    this.writing = { at };
    this.toolbar.openEditor(e.clientX, e.clientY);
  }

  /** 입력란의 글을 페이지에 남긴다 (되돌리기 한 단위). 비었으면 닫기만 */
  private finishText(): void {
    if (!this.writing) return;
    const { at } = this.writing;
    this.writing = null;
    const lines = this.toolbar.closeEditor().trimEnd().split('\n');
    if (!lines.join('').trim()) return;
    const swatch = this.swatch('pen');
    const color = colorOf(swatch, this.dark);
    const el = this.layer.createText(lines, at, color, this.size('text'));
    const b = el.getBBox();
    const points = [{ x: b.x, y: b.y }, { x: b.x + b.width, y: b.y + b.height }];
    const stroke: Stroke = { tool: 'pen', text: true, swatch, dark: this.dark, width: 0, points, el };
    this.strokes.add(stroke);
    this.history.push({ kind: 'add', strokes: [stroke] });
    this.render();
  }

  private eraseAlong(from: Point, to: Point): void {
    let changed = false;
    const radius = this.size('eraser');
    for (const s of this.strokes) {
      // 영역에 붙은 선은 영역이 스크롤한 만큼 지우개 점을 옮겨 판정한다 (영역 밖으로 잘려 안 보이는 부분은 지우지 않는다)
      const a = s.pin ? this.anchors.toStroke(s.pin, from) : from;
      const b = s.pin ? this.anchors.toStroke(s.pin, to) : to;
      if (!a || !b) continue;
      const hit = s.text
        ? hitsBox(s.points[0], s.points[1], a, b, radius)
        : hitsStroke(s.points, s.width, a, b, radius);
      if (!hit) continue;
      this.strokes.delete(s);
      this.hide(s);
      this.erasing!.removed.push(s);
      changed = true;
    }
    if (changed) this.render();
  }

  // ── 되돌리기·모두 지우기 ─────────────────────────────────────
  private hide(s: Stroke): void {
    if (s.pin) this.anchors.hide(s.el, slotOf(s.tool, s.dark), s.pin);
    else s.el.remove();
  }

  private show(s: Stroke): void {
    if (s.pin) this.anchors.show(s.el, slotOf(s.tool, s.dark), s.pin);
    else this.layer.restore(slotOf(s.tool, s.dark), s.el);
  }

  private paint(s: Stroke): void {
    s.el.setAttribute(s.text ? 'fill' : 'stroke', colorOf(s.swatch, s.dark));
  }

  /** 바탕 밝기를 바꿔 다시 칠한다. 형광펜은 섞는 층도 옮긴다 (보이는 선만, 지운 선은 되살릴 때 새 층으로) */
  private setDark(s: Stroke, dark: boolean): void {
    if (s.dark === dark) return;
    const shown = s.el.parentNode !== null;
    if (shown) this.hide(s);
    s.dark = dark;
    this.paint(s);
    if (shown) this.show(s);
  }

  /** 형광펜 바탕 표본 하나 (창 좌표). at: 이미 잰 판정. 화면을 찍어야 하는 자리면 격자를 한 번 청해 두고, 오면 모아 둔 점을 센다 */
  private sample(s: Stroke, v: Vote, p: Point, at = darkAt(p.x, p.y, this.dark)): void {
    v.samples++;
    v.last = p;
    if (at !== 'screen') return this.count(v, at);
    if (v.grid) return this.count(v, gridDark(v.grid, p.x, p.y));
    v.pending.push(p);
    if (v.asked) return;
    v.asked = true;
    void screenGrid().then((grid) => {
      if (!grid) return;
      v.grid = grid;
      for (const q of v.pending) this.count(v, gridDark(grid, q.x, q.y));
      v.pending = [];
      // 다 그은 뒤에 왔으면 마지막 판정으로
      this.judge(s, v, this.drawing?.stroke !== s);
    });
  }

  private count(v: Vote, dark: boolean | null): void {
    if (dark === true) v.votes.dark++;
    else if (dark === false) v.votes.light++;
  }

  /** 모은 표본으로 섞는 방식을 고친다. 밝은 쪽으로 기운다 (ink/shade.ts decide) */
  private judge(s: Stroke, v: Vote, final: boolean): void {
    this.setDark(s, decide(s.dark, v.votes, final));
  }

  /** 보이는 선과 되돌리기로 살아날 수 있는 선 */
  private allStrokes(): Set<Stroke> {
    const all = new Set(this.strokes);
    for (const a of this.history) for (const st of a.strokes) all.add(st);
    return all;
  }

  /** 쓰는 중이면 쓰던 글만 버린다 (입력란 안의 Ctrl+Z 는 입력란이 받아 글자를 되돌린다) */
  private undo(): void {
    if (this.drawing || this.erasing || this.moving || this.resizing) return;
    if (this.writing) {
      this.writing = null;
      this.toolbar.closeEditor();
      return;
    }
    const action = this.history.pop();
    if (!action) return;
    if (action.kind === 'edit') {
      const [s] = action.strokes;
      const { d, textSize, ...rest } = action.from;
      this.hide(s);
      Object.assign(s, rest);
      if (d != null) s.el.setAttribute('d', d);
      if (textSize) this.layer.setTextSize(s.el as SVGTextElement, textSize);
      else if (!s.text) s.el.setAttribute('stroke-width', String(s.width));
      this.show(s);
      this.place(s);
      this.showHandles();
      this.render();
      return;
    }
    for (const s of action.strokes) {
      if (action.kind === 'add') {
        this.strokes.delete(s);
        this.hide(s);
      } else {
        this.strokes.add(s);
        this.show(s);
      }
    }
    this.showHandles(); // 고른 도형이 되돌리기로 사라졌으면 손잡이도
    this.render();
  }

  private clear(): void {
    this.finishText(); // 쓰던 글도 지울 대상에 넣는다
    if (!this.strokes.size) return;
    const all = [...this.strokes];
    for (const s of all) this.hide(s);
    this.strokes.clear();
    this.select(null);
    this.history.push({ kind: 'remove', strokes: all });
    this.render();
  }

  /** Esc: 손으로 고른 것이 있으면 고르기만 푼다. 아니면 선이 있으면 모두 지우고(Ctrl+Z 로 되돌림), 지울 게 없으면 끈다 */
  private escape(): void {
    this.finishStroke(); // 긋던 선도 지울 대상에 넣는다
    this.finishMove();
    this.finishResize();
    if (this.selected) return this.select(null);
    if (this.strokes.size) this.clear();
    else this.deactivate();
  }

  // ── 키보드 (그리기 모드일 때만) ──────────────────────────────
  /** 쓰는 동안 키는 입력란 몫: 도구 키로 쓰지 않고 페이지 단축키(동영상 k·f 같은)에도 넘기지 않는다.
   *  window capture 에서 멈춰도 글자 입력·줄바꿈·Ctrl+Z(기본 동작)는 그대로 된다.
   *  Enter·Esc 는 끝내기 (쓴 글은 남긴다), Shift+Enter 는 줄바꿈. 한글 조합 중 Enter 는 조합을 끝내는 키라 두고 본다 */
  private onWritingKey(e: KeyboardEvent): void {
    e.stopImmediatePropagation();
    if (e.isComposing) return;
    if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') {
      e.preventDefault();
      this.finishText();
    }
  }

  /** 쓰는 동안 keyup·keypress 도 페이지로 보내지 않는다 */
  private readonly onKeyQuiet = (e: KeyboardEvent): void => {
    if (this.writing && e.isTrusted) e.stopImmediatePropagation();
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    // 페이지 스크립트가 만든 가짜 키(dispatchEvent)로 선을 지우거나 도구를 바꾸지 못하게
    if (!e.isTrusted) return;
    if (this.passing) return; // 페이지 조작 모드: 키는 페이지 입력란·단축키 몫
    // 나중에 열린 모달 대화상자가 판을 덮고 있으면(올리지 못한 경우) 키는 그 대화상자 몫: Esc 로 닫고 입력란에 글자를 친다
    if (this.toolbar.blocked()) return;
    if (this.writing) return this.onWritingKey(e);
    if (e.isComposing) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = keyName(e);
    let handled = true;
    if (e.key === 'Escape') {
      // 열린 목록이 있으면 닫기만, 캡처 고르는 중이면 캡처만 취소
      if (!this.toolbar.closeMenus()) {
        if (this.capturing) this.setCapture(false);
        else this.escape();
      }
    }
    else if (mod && !e.shiftKey && !e.altKey && k === 'KeyZ') this.undo();
    else if (mod || e.altKey) handled = false;
    else if (k in KEY_TOOLS) this.setTool(KEY_TOOLS[k], e.repeat);
    else if (k in KEY_COLORS) {
      const tool = this.settings.inkTool;
      const sw = PALETTE[tool][KEY_COLORS[k]];
      if (sw) this.setColor(tool, sw.id);
    } else if (this.settings.tool === 'hand') {
      // 손: 고른 것이 있으면 방향키로 옮기고(Shift 10px) + 크게, - 작게. 없으면 방향키는 페이지 스크롤 그대로
      const d = KEY_NUDGE[k];
      if (d && this.selected) {
        const n = e.shiftKey ? NUDGE_FAR : 1;
        this.nudge({ x: d.x * n, y: d.y * n }, e.repeat);
      } else if (k in KEY_SIZES && this.selected) this.stepSelected(KEY_SIZES[k], e.repeat);
      else handled = false;
    } else if (k in KEY_SIZES) this.stepSize(KEY_SIZES[k], e.repeat);
    else handled = false;
    if (handled) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };
}
