/**
 * 단축키 판정에 쓸 키 이름 (`KeyQ`, `Digit1` 꼴).
 * 글자가 영문·숫자면 글자(e.key)를 따른다: QWERTZ·AZERTY 자판에서도 Q·Z 라고 적힌 키가 Q·Z 다.
 * 그 밖(한글·키릴 입력, AZERTY 숫자 줄의 & é 처럼 기호가 나오는 키)은 자판 위치(e.code)를 쓴다.
 */
export function keyName(e: { key: string; code: string }): string {
  if (/^[a-z]$/i.test(e.key)) return `Key${e.key.toUpperCase()}`;
  if (/^[0-9]$/.test(e.key)) return `Digit${e.key}`;
  return e.code;
}
