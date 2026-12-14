import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from './settings';

describe('normalizeSettings', () => {
  it('없으면 기본값', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
  });
  it('반듯하게 고정: 도구마다 true 만 켜고, 옛 저장값·모르는 값은 꺼짐', () => {
    expect(normalizeSettings({ tool: 'pen' }).locked).toEqual(DEFAULT_SETTINGS.locked);
    const s = normalizeSettings({ locked: { pen: true, highlighter: 'yes', rect: true, eraser: true } });
    expect(s.locked).toEqual({ pen: true, highlighter: false, rect: true, ellipse: false, arrow: false });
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
  it('크기(pt): 범위 밖·정수 아님은 기본값', () => {
    const s = normalizeSettings({ pt: { pen: 5, highlighter: 99, text: 1.5, eraser: 4 } });
    expect(s.pt).toEqual({ ...DEFAULT_SETTINGS.pt, pen: 5, eraser: 4 });
  });
  it('예전 크기 단계(sizes)는 그 단계 px 에 가까운 pt 로 옮긴다', () => {
    // 펜 5단계 14px → 11pt, 형광펜 0단계 8px → 6pt, 글 4단계 40px → 30pt, 지우개 범위 밖 → 기본값
    const s = normalizeSettings({ sizes: { pen: 5, highlighter: 0, text: 4, eraser: 9 } });
    expect(s.pt).toEqual({ pen: 11, highlighter: 6, text: 30, eraser: DEFAULT_SETTINGS.pt.eraser });
    expect(s).not.toHaveProperty('sizes');
  });
  it('pt 가 저장돼 있으면 예전 sizes 는 보지 않는다', () => {
    expect(normalizeSettings({ pt: { pen: 3 }, sizes: { pen: 5 } }).pt.pen).toBe(3);
    expect(normalizeSettings({ pt: { pen: 99 }, sizes: { pen: 5 } }).pt.pen).toBe(DEFAULT_SETTINGS.pt.pen);
  });
});
