import { describe, expect, it } from 'vitest';
import manifest from '../manifest.json';
import en from '../../public/_locales/en/messages.json';
import ja from '../../public/_locales/ja/messages.json';
import ko from '../../public/_locales/ko/messages.json';
import zh_CN from '../../public/_locales/zh_CN/messages.json';
import zh_TW from '../../public/_locales/zh_TW/messages.json';
import es from '../../public/_locales/es/messages.json';
import de from '../../public/_locales/de/messages.json';
import fr from '../../public/_locales/fr/messages.json';
import pt_BR from '../../public/_locales/pt_BR/messages.json';
import ru from '../../public/_locales/ru/messages.json';
import id from '../../public/_locales/id/messages.json';
import it_IT from '../../public/_locales/it/messages.json'; // `it` 은 vitest 이름
import pl from '../../public/_locales/pl/messages.json';
import tr from '../../public/_locales/tr/messages.json';
import vi from '../../public/_locales/vi/messages.json';
import uk from '../../public/_locales/uk/messages.json';
import nl from '../../public/_locales/nl/messages.json';
import pt_PT from '../../public/_locales/pt_PT/messages.json';
import th from '../../public/_locales/th/messages.json';

type Messages = Record<string, { message: string }>;
const LOCALES: Record<string, Messages> = {
  en, ko, ja, zh_CN, zh_TW, es, de, fr, pt_BR,
  ru, id, it: it_IT, pl, tr, vi, uk, nl, pt_PT, th,
};
const base: Messages = en;
const placeholders = (m: string) => [...m.matchAll(/\$(\d)/g)].map((x) => x[1]).sort().join(',');

describe('다국어 문구', () => {
  it('기본 언어는 영어', () => expect(manifest.default_locale).toBe('en'));

  it('매니페스트가 쓰는 __MSG_키__ 가 영어 파일에 있다', () => {
    const used = [...JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const key of used) expect(base, key).toHaveProperty(key);
  });

  for (const [lang, m] of Object.entries(LOCALES)) {
    describe(lang, () => {
      it('키가 영어 파일과 같다', () => expect(Object.keys(m).sort()).toEqual(Object.keys(base).sort()));
      it('빈 문구가 없고 자리표시자($1…)가 영어와 같다', () => {
        for (const [key, { message }] of Object.entries(m)) {
          expect(message.trim(), `${lang}.${key}`).not.toBe('');
          expect(placeholders(message), `${lang}.${key}`).toBe(placeholders(base[key].message));
        }
      });
      it('웹 스토어 길이 제한: 이름 75자, 설명 132자', () => {
        expect(m.extName.message.length).toBeLessThanOrEqual(75);
        expect(m.extDescription.message.length).toBeLessThanOrEqual(132);
      });
    });
  }
});
