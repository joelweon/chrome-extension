// 지금 보이는 페이지 배경이 어두운지. 다크 모드 확장(Dusk 등)이 켜진 상태도 계산된 색으로 잡힌다.
// 필터 방식 다크 모드(<html> 에 invert)는 계산된 색이 원래 색 그대로라 따로 뒤집어 본다.
// Inkline 의 선·막대는 최상위 층(top layer)에 있어 <html> 의 filter 를 받지 않는다: 보이는 그대로 어두운 페이지로 칠하면 된다
// (곱하기로 칠하면 뒤집힌 화면 위에서 거의 안 보인다).
import { invertsColors, isDarkShade, parseCssColor, type Shade } from '../ink/color';
import { medianLuminance, type ShadeGrid } from '../ink/shade';
import type { ShadeReply } from '../shared/messages';
import { elementAt } from './dom';
import { ask } from './image';

/** el 부터 위로 올라가며 처음 만나는 불투명한 배경 */
function backgroundOf(el: Element | null): boolean | null {
  for (let e = el; e; e = e.parentElement) {
    const shade = parseCssColor(getComputedStyle(e).backgroundColor);
    if (shade && shade.alpha >= 0.5) return isDarkShade(shade);
  }
  return null;
}

export function pageIsDark(): boolean {
  return backgroundIsDark() !== invertsColors(getComputedStyle(document.documentElement).filter);
}

/** 계산된 배경색 기준 (filter 적용 전) */
function backgroundIsDark(): boolean {
  // 화면 세 곳에서 다수결 (본문 배경이 html/body 가 아니라 큰 div 에 칠해진 사이트가 많다)
  let dark = 0;
  let seen = 0;
  for (const [fx, fy] of [[0.5, 0.5], [0.3, 0.3], [0.7, 0.75]]) {
    const v = backgroundOf(document.elementFromPoint(innerWidth * fx, innerHeight * fy));
    if (v === null) continue;
    seen++;
    if (v) dark++;
  }
  if (seen) return dark * 2 > seen;
  // 배경을 칠한 요소가 없으면 캔버스 색: color-scheme 이 dark 만이거나, light dark 인데 시스템이 다크
  const scheme = getComputedStyle(document.documentElement).colorScheme;
  if (!scheme.includes('dark')) return false;
  return !scheme.includes('light') || matchMedia('(prefers-color-scheme: dark)').matches;
}

// ── 그은 자리 바탕 ────────────────────────────────────────────
// 어두운 페이지 안의 밝은 이미지(첨부 미리보기 창 등)처럼 한 화면에 밝은 곳과 어두운 곳이 섞이면
// 페이지 하나로 정한 밝기로는 한쪽에서 형광펜이 사라진다. 그래서 형광펜은 획이 지나간 바탕을 모아 다수결로 정한다 (ink/shade.ts).

/** CSS 배경이 아니라 픽셀을 봐야 하는 요소 */
const MEDIA = new Set(['img', 'canvas', 'video']);
/** 이미지는 한 픽셀이 아니라 점 둘레 이만큼(CSS px, 반지름)의 밝기 중앙값을 본다 (글자 획 위에서 시작해도 바탕을 읽게) */
const AREA = 8;
/** 둘레를 줄여 그려 읽을 판의 최대 한 변 (px) */
const AREA_PX = 16;

/** 이미지 둘레를 그려 읽을 판 (처음 쓸 때 만든다, AREA_PX × AREA_PX) */
let probe: OffscreenCanvasRenderingContext2D | null = null;

/** 이미지의 (x, y) 둘레 밝기. 그 점이 이미지 밖이거나 투명하면 null (뒤 배경을 본다).
 *  읽을 수 없으면 'screen': 다른 출처 이미지(캔버스가 막힌다)나 자리를 셈하기 어려운 이미지(object-fit·transform) */
function imageShade(img: HTMLImageElement, x: number, y: number): Shade | null | 'screen' {
  if (!img.complete || !img.naturalWidth) return null;
  const cs = getComputedStyle(img);
  const r = img.getBoundingClientRect();
  if (cs.objectFit !== 'fill' || Math.abs(r.width - img.offsetWidth) > 1 || Math.abs(r.height - img.offsetHeight) > 1) return 'screen';
  const pad = (side: string) => parseFloat(cs.getPropertyValue(`padding-${side}`)) || 0;
  const left = r.left + img.clientLeft + pad('left');
  const top = r.top + img.clientTop + pad('top');
  const w = img.clientWidth - pad('left') - pad('right');
  const h = img.clientHeight - pad('top') - pad('bottom');
  if (w <= 0 || h <= 0 || x < left || y < top || x >= left + w || y >= top + h) return null;
  // 둘레 상자 (이미지 안으로 자른 CSS px) → 이미지 px
  const kx = img.naturalWidth / w;
  const ky = img.naturalHeight / h;
  const x1 = Math.max(left, x - AREA);
  const y1 = Math.max(top, y - AREA);
  const sw = Math.max(1, (Math.min(left + w, x + AREA) - x1) * kx);
  const sh = Math.max(1, (Math.min(top + h, y + AREA) - y1) * ky);
  const dw = Math.min(AREA_PX, Math.ceil(sw));
  const dh = Math.min(AREA_PX, Math.ceil(sh));
  probe ??= new OffscreenCanvas(AREA_PX, AREA_PX).getContext('2d', { willReadFrequently: true });
  if (!probe) return 'screen';
  probe.clearRect(0, 0, AREA_PX, AREA_PX);
  probe.drawImage(img, (x1 - left) * kx, (y1 - top) * ky, sw, sh, 0, 0, dw, dh);
  let px: Uint8ClampedArray;
  try {
    px = probe.getImageData(0, 0, dw, dh).data;
  } catch {
    return 'screen'; // 다른 출처 이미지
  }
  const lum = medianLuminance(px);
  return lum === null ? null : { luminance: lum, alpha: 1 };
}

/**
 * 창 기준 (x, y) 아래 바탕이 어두운지. 이미지는 그 둘레 픽셀, 나머지는 위로 올라가며 처음 만나는 배경색을 본다.
 * 화면을 찍어 봐야 알 수 있으면(다른 출처 이미지·캔버스·동영상) 'screen' (screenGrid). 모르면 fallback (켤 때 정한 페이지 밝기)
 */
export function darkAt(x: number, y: number, fallback: boolean): boolean | 'screen' {
  const el = elementAt(document, x, y);
  if (!el) return fallback;
  const flip = invertsColors(getComputedStyle(document.documentElement).filter);
  if (MEDIA.has(el.localName)) {
    const px = el.localName === 'img' ? imageShade(el as HTMLImageElement, x, y) : 'screen';
    if (px === 'screen') return px;
    if (px) return isDarkShade(px) !== flip;
  }
  const bg = backgroundOf(el);
  return bg === null ? fallback : bg !== flip;
}

/** Chrome 은 화면 캡처를 초당 2번까지만 받는다 */
const SCREEN_GAP = 550;
/** 스크롤하지 않았으면 이 시간(ms) 안의 다음 획도 같은 격자를 쓴다. 그 뒤에는 놓아 메모리에서 풀리게 한다 */
const GRID_TTL = 1500;
let lastGrid: { at: number; sx: number; sy: number; grid: Promise<ShadeGrid | null> } | null = null;
let dropTimer = 0;

function decodeGrid(r: ShadeReply): ShadeGrid {
  const bin = atob(r.lum);
  const lum = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) lum[i] = bin.charCodeAt(i);
  return { cell: r.cell, w: r.w, h: r.h, lum };
}

/**
 * 보이는 화면을 찍어 줄인 밝기 격자 (화면에 보이는 그대로라 html filter 는 이미 들어 있다). 찍지 못하면 null.
 * 형광펜 선은 찍혀도 판정을 뒤집지 않는다: 밝은 바탕에 곱한 밝은 색은 밝고, 어두운 바탕에 밝게 섞은 짙은 색은 어둡다
 */
export function screenGrid(): Promise<ShadeGrid | null> {
  const now = performance.now();
  if (lastGrid && now - lastGrid.at < GRID_TTL && lastGrid.sx === scrollX && lastGrid.sy === scrollY) return lastGrid.grid;
  if (lastGrid && now - lastGrid.at < SCREEN_GAP) return Promise.resolve(null);
  const grid = ask({ type: 'inkline-shade', viewW: innerWidth }).then(decodeGrid, () => null);
  lastGrid = { at: now, sx: scrollX, sy: scrollY, grid };
  clearTimeout(dropTimer);
  dropTimer = window.setTimeout(() => (lastGrid = null), GRID_TTL);
  return grid;
}
