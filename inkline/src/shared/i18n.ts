// 화면 문구: public/_locales/<언어>/messages.json 에서 브라우저 언어에 맞는 것을 고른다 (없는 언어는 영어).
// 키 목록은 영어 파일이 기준이다. 다른 언어 파일의 키·자리표시자($1…)는 i18n.test.ts 가 맞춰 본다.
import type en from '../../public/_locales/en/messages.json';

export type MessageKey = keyof typeof en;

export const t = (key: MessageKey, ...subs: (string | number)[]): string =>
  chrome.i18n.getMessage(key, subs.map(String));
