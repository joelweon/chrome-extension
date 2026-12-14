import { describe, expect, it } from 'vitest';
import { keyName } from './keys';

describe('keyName', () => {
  it('QWERTY: 글자 그대로', () => {
    expect(keyName({ key: 'q', code: 'KeyQ' })).toBe('KeyQ');
    expect(keyName({ key: 'Z', code: 'KeyZ' })).toBe('KeyZ');
    expect(keyName({ key: '1', code: 'Digit1' })).toBe('Digit1');
  });
  it('QWERTZ(독일어): Z 라고 적힌 키는 위치가 KeyY 여도 Z', () => {
    expect(keyName({ key: 'z', code: 'KeyY' })).toBe('KeyZ');
    expect(keyName({ key: 'y', code: 'KeyZ' })).toBe('KeyY');
  });
  it('AZERTY(프랑스어): Q·Z 는 적힌 글자, 숫자 줄은 기호가 나와도 위치로', () => {
    expect(keyName({ key: 'q', code: 'KeyA' })).toBe('KeyQ');
    expect(keyName({ key: 'a', code: 'KeyQ' })).toBe('KeyA');
    expect(keyName({ key: 'z', code: 'KeyW' })).toBe('KeyZ');
    expect(keyName({ key: '&', code: 'Digit1' })).toBe('Digit1');
    expect(keyName({ key: 'é', code: 'Digit2' })).toBe('Digit2');
  });
  it('한글·키릴 입력과 글자가 아닌 키는 자판 위치', () => {
    expect(keyName({ key: 'ㅂ', code: 'KeyQ' })).toBe('KeyQ');
    expect(keyName({ key: 'й', code: 'KeyQ' })).toBe('KeyQ');
    expect(keyName({ key: 'End', code: 'Numpad1' })).toBe('Numpad1');
  });
  it('숫자 키패드는 숫자로', () => expect(keyName({ key: '2', code: 'Numpad2' })).toBe('Digit2'));
  it('- 는 Minus, + = 는 Plus: US·독일어 자판, 숫자 키패드', () => {
    expect(keyName({ key: '-', code: 'Minus' })).toBe('Minus');
    expect(keyName({ key: '=', code: 'Equal' })).toBe('Plus');
    expect(keyName({ key: '+', code: 'Equal' })).toBe('Plus');
    expect(keyName({ key: '+', code: 'BracketRight' })).toBe('Plus');
    expect(keyName({ key: '-', code: 'Slash' })).toBe('Minus');
    expect(keyName({ key: '-', code: 'NumpadSubtract' })).toBe('Minus');
    expect(keyName({ key: '+', code: 'NumpadAdd' })).toBe('Plus');
  });
  it('AZERTY 숫자 줄의 - 는 숫자 키(도구)로', () => expect(keyName({ key: '-', code: 'Digit6' })).toBe('Digit6'));
  it('[ ] 는 크기 키가 아니다', () => {
    expect(keyName({ key: '[', code: 'BracketLeft' })).toBe('BracketLeft');
    expect(keyName({ key: ']', code: 'BracketRight' })).toBe('BracketRight');
  });
});
