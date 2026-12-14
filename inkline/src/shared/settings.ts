// 마지막으로 고른 도구·색·크기를 기억한다 (chrome.storage.local). 그린 선은 저장하지 않는다.
import { isHexColor } from '../ink/color';
import { CUSTOM, DEFAULT_PT, LOCK_TOOLS, PALETTE, SIZE_KINDS, SIZE_RANGE, TOOLS, clampPt, inkOf, pxPt, type InkTool, type LockTool, type SizeKind, type Tool } from '../ink/palette';

export interface Settings {
  tool: Tool;
  /** 지금(지우개면 그 전) 도구의 색 묶음. 색 목록·Q~T 키가 이 묶음의 색을 바꾼다 (도형·글은 펜) */
  inkTool: InkTool;
  /** 묶음마다 고른 색: 기본색 id, 또는 색 고르기로 고른 색이면 'custom' */
  colors: Record<InkTool, string>;
  /** 묶음마다 색 고르기로 고른 색 (#rrggbb). 고른 적 없으면 null */
  custom: Record<InkTool, string | null>;
  /** 크기 묶음마다 고른 크기 (pt, 정수) */
  pt: Record<SizeKind, number>;
  /** 도구마다 반듯하게 고정 (고른 도구를 한 번 더 누르면 켜고 끈다): 펜·형광펜은 직선, 사각형·원은 정사각형·정원, 화살표는 45° */
  locked: Record<LockTool, boolean>;
}

export const DEFAULT_SETTINGS: Settings = {
  tool: 'pen',
  inkTool: 'pen',
  colors: { pen: 'red', highlighter: 'yellow' },
  custom: { pen: null, highlighter: null },
  pt: { ...DEFAULT_PT },
  locked: { pen: false, highlighter: false, rect: false, ellipse: false, arrow: false },
};

/** 1.0.x 의 크기 단계표 (CSS px). 예전 저장값 sizes(단계 번호)를 가까운 pt 로 옮길 때만 쓴다 */
const LEGACY_STEPS: Record<SizeKind, number[]> = {
  pen: [1.5, 2.5, 4, 6, 9, 14],
  highlighter: [8, 12, 18, 26, 36, 48],
  text: [12, 16, 20, 28, 40, 56],
  eraser: [5, 10, 16, 24, 36, 50],
};

const KEY = 'inkline';

/** 저장값이 깨졌거나 옛 형식이어도 쓸 수 있는 값으로 맞춘다 */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw ?? {}) as Partial<Settings> & { sizes?: Partial<Record<SizeKind, number>> };
  const tool = TOOLS.includes(r.tool as Tool) ? (r.tool as Tool) : DEFAULT_SETTINGS.tool;
  const last = r.inkTool === 'pen' || r.inkTool === 'highlighter' ? r.inkTool : 'pen';
  const inkTool = inkOf(tool, last);
  const custom = (t: InkTool) => {
    const hex = r.custom?.[t];
    return isHexColor(hex) ? hex.toLowerCase() : null;
  };
  const color = (t: InkTool) => {
    const id = r.colors?.[t];
    if (id === CUSTOM && custom(t)) return CUSTOM;
    return PALETTE[t].some((s) => s.id === id) ? (id as string) : DEFAULT_SETTINGS.colors[t];
  };
  const size = (k: SizeKind) => {
    const pt = r.pt?.[k];
    const [min, max] = SIZE_RANGE[k];
    if (Number.isInteger(pt) && pt! >= min && pt! <= max) return pt!;
    const step = r.sizes?.[k]; // 예전 형식: 단계 번호
    if (r.pt == null && Number.isInteger(step) && step! >= 0 && step! < LEGACY_STEPS[k].length) return clampPt(k, pxPt(LEGACY_STEPS[k][step!]));
    return DEFAULT_PT[k];
  };
  return {
    tool,
    inkTool,
    colors: { pen: color('pen'), highlighter: color('highlighter') },
    custom: { pen: custom('pen'), highlighter: custom('highlighter') },
    pt: Object.fromEntries(SIZE_KINDS.map((k) => [k, size(k)])) as Record<SizeKind, number>,
    locked: Object.fromEntries(LOCK_TOOLS.map((t) => [t, r.locked?.[t] === true])) as Record<LockTool, boolean>,
  };
}

export async function loadSettings(): Promise<Settings> {
  try {
    const got = await chrome.storage.local.get(KEY);
    return normalizeSettings(got[KEY]);
  } catch {
    return DEFAULT_SETTINGS; // 확장을 다시 불러와 끊긴 content script 등
  }
}

export function saveSettings(s: Settings): void {
  try {
    chrome.storage.local.set({ [KEY]: s }).catch(() => {});
  } catch {
    // 끊긴 content script: 저장만 못 할 뿐 그리기는 계속된다
  }
}
