// 마지막으로 고른 도구·색·크기를 기억한다 (chrome.storage.local). 그린 선은 저장하지 않는다.
import { isHexColor } from '../ink/color';
import { CUSTOM, DEFAULT_SIZES, PALETTE, SIZES, SIZE_KINDS, TOOLS, inkOf, type InkTool, type SizeKind, type Tool } from '../ink/palette';

export interface Settings {
  tool: Tool;
  /** 지금(지우개면 그 전) 도구의 색 묶음. 색 목록·Q~T 키가 이 묶음의 색을 바꾼다 (도형·글은 펜) */
  inkTool: InkTool;
  /** 묶음마다 고른 색: 기본색 id, 또는 색 고르기로 고른 색이면 'custom' */
  colors: Record<InkTool, string>;
  /** 묶음마다 색 고르기로 고른 색 (#rrggbb). 고른 적 없으면 null */
  custom: Record<InkTool, string | null>;
  /** 크기 묶음마다 고른 단계 (SIZES 의 몇 번째) */
  sizes: Record<SizeKind, number>;
}

export const DEFAULT_SETTINGS: Settings = {
  tool: 'pen',
  inkTool: 'pen',
  colors: { pen: 'red', highlighter: 'yellow' },
  custom: { pen: null, highlighter: null },
  sizes: { ...DEFAULT_SIZES },
};

const KEY = 'inkline';

/** 저장값이 깨졌거나 옛 형식이어도 쓸 수 있는 값으로 맞춘다 */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw ?? {}) as Partial<Settings>;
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
    const step = r.sizes?.[k];
    return Number.isInteger(step) && step! >= 0 && step! < SIZES[k].length ? step! : DEFAULT_SIZES[k];
  };
  return {
    tool,
    inkTool,
    colors: { pen: color('pen'), highlighter: color('highlighter') },
    custom: { pen: custom('pen'), highlighter: custom('highlighter') },
    sizes: Object.fromEntries(SIZE_KINDS.map((k) => [k, size(k)])) as Record<SizeKind, number>,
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
