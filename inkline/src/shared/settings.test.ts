import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings';

describe('normalizeSettings', () => {
  it('없으면 기본값', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });
  it('모르는 도구·색은 기본값으로', () => {
    expect(normalizeSettings({ tool: 'laser', colors: { pen: 'gold', highlighter: 'pink' } })).toEqual({
      ...DEFAULT_SETTINGS,
      colors: { pen: 'red', highlighter: 'pink' },
    });
  });
  it('형광펜을 마지막으로 썼으면 그 도구', () => {
    expect(normalizeSettings({ tool: 'highlighter' }).inkTool).toBe('highlighter');
    expect(normalizeSettings({ tool: 'eraser', inkTool: 'highlighter' })).toMatchObject({ tool: 'eraser', inkTool: 'highlighter' });
  });
  it('도형·글 도구는 그대로, 색 묶음은 펜', () => {
    expect(normalizeSettings({ tool: 'arrow', inkTool: 'highlighter' })).toMatchObject({ tool: 'arrow', inkTool: 'pen' });
    expect(normalizeSettings({ tool: 'text', inkTool: 'highlighter' })).toMatchObject({ tool: 'text', inkTool: 'pen' });
  });
  it('옛 형식(크기·고른 색 없음)은 기본 크기', () => {
    expect(normalizeSettings({ tool: 'pen', inkTool: 'pen', colors: { pen: 'ink', highlighter: 'yellow' } })).toEqual({
      ...DEFAULT_SETTINGS,
      colors: { pen: 'ink', highlighter: 'yellow' },
    });
  });
  it('고른 색: #rrggbb 만 받고, 고른 색이 없는데 custom 이면 기본색', () => {
    const s = normalizeSettings({ colors: { pen: 'custom', highlighter: 'custom' }, custom: { pen: '#FF8800', highlighter: 'red' } });
    expect(s.custom).toEqual({ pen: '#ff8800', highlighter: null });
    expect(s.colors).toEqual({ pen: 'custom', highlighter: 'yellow' });
  });
  it('크기 단계: 범위 밖·정수 아님은 기본값', () => {
    const s = normalizeSettings({ sizes: { pen: 5, highlighter: 99, text: 1.5, eraser: 0 } });
    expect(s.sizes).toEqual({ ...DEFAULT_SETTINGS.sizes, pen: 5, eraser: 0 });
  });
});
