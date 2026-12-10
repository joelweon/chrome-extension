// 마지막으로 고른 도구·색을 기억한다 (chrome.storage.local). 그린 선은 저장하지 않는다.
import { PALETTE, TOOLS, inkOf, type InkTool, type Tool } from '../ink/palette';

export interface Settings {
  tool: Tool;
  /** 지금(지우개면 그 전) 도구의 색 묶음. 색 버튼·Q~R 키가 이 묶음의 색을 바꾼다 (도형은 펜) */
  inkTool: InkTool;
  colors: Record<InkTool, string>;
}

export const DEFAULT_SETTINGS: Settings = {
  tool: 'pen',
  inkTool: 'pen',
  colors: { pen: 'red', highlighter: 'yellow' },
};

const KEY = 'inkline';

/** 저장값이 깨졌거나 옛 형식이어도 쓸 수 있는 값으로 맞춘다 */
export function normalizeSettings(raw: unknown): Settings {
  const r = (raw ?? {}) as Partial<Settings>;
  const tool = TOOLS.includes(r.tool as Tool) ? (r.tool as Tool) : DEFAULT_SETTINGS.tool;
  const last = r.inkTool === 'pen' || r.inkTool === 'highlighter' ? r.inkTool : 'pen';
  const inkTool = inkOf(tool, last);
  const color = (t: InkTool) => {
    const id = r.colors?.[t];
    return PALETTE[t].some((s) => s.id === id) ? (id as string) : DEFAULT_SETTINGS.colors[t];
  };
  return { tool, inkTool, colors: { pen: color('pen'), highlighter: color('highlighter') } };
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
