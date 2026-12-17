# Chrome 웹 스토어 등록 자료

Dusk 와 Inkline 을 웹 스토어 개발자 대시보드에 올릴 때 두 확장에 공통인 것을 모았다. 확장마다 넣을 문구(카테고리, 19개 언어 상세 설명, 개인정보 보호 탭)는 따로 있다. 대시보드는 https://chrome.google.com/webstore/devconsole 이다.

| 확장 | 등록 문구 | 개인정보처리방침 |
|---|---|---|
| Dusk | [store/dusk.md](store/dusk.md) | [privacy/dusk.md](privacy/dusk.md) |
| Inkline | [store/inkline.md](store/inkline.md) | [privacy/inkline.md](privacy/inkline.md) |

## 올릴 파일 만들기

```bash
npm run pack           # 빌드 + release/dusk-<버전>.zip, release/inkline-<버전>.zip
npm run store-assets -- <폴더>   # 그 확장의 스크린샷 (언어별) · 프로모션 타일 → release/store/<폴더>/ (뒤에 언어 코드를 주면 그 언어만)
```

- 버전은 `<폴더>/package.json` 의 `version` 을 따른다. 스토어는 이미 올린 버전보다 높은 번호만 받으므로, 다시 올릴 때는 먼저 올린다
- `release/` 는 커밋하지 않는다 (`.gitignore`)
- 일본어·중국어 스크린샷은 Noto Sans CJK 글꼴이 있어야 글자가 제대로 나온다 (`~/.local/share/fonts/NotoSansCJK-*.ttc`)
- 폴란드어·튀르키예어·우크라이나어 데모 페이지는 Noto Sans CJK 에 없는 글자(ć·ş·і 등)가 있어 Ubuntu Sans(없으면 DejaVu Sans)로 찍는다

| 대시보드 칸 | Dusk | Inkline |
|---|---|---|
| 패키지 | `release/dusk-1.0.1.zip` | `release/inkline-1.3.0.zip` |
| 스토어 아이콘 128x128 | `dusk/public/icons/icon-128.png` | `inkline/public/icons/icon-128.png` |
| 스크린샷 1280x800 (언어마다) | `release/store/dusk/<언어>/screenshot-1~2.png` (적용 전후 비교, 설정 화면) | `release/store/inkline/<언어>/screenshot-1~2.png` |
| 작은 프로모션 타일 440x280 (선택, 언어 공통) | `release/store/dusk/promo-small.png` | `release/store/inkline/promo-small.png` |

`<언어>` 폴더 이름은 대시보드 언어 목록과 같다: `<언어 이름> – <코드>` (예: `네덜란드어 – nl`, 기본 언어는 `영어 – en (기본 언어)`, 튀르키예는 대시보드의 "터키어" 대신 `튀르키예어 – tr`). 대시보드에서 고른 언어와 같은 이름의 폴더에서 스크린샷을 올리면 된다. 이름은 `scripts/store-assets.mjs` 의 `LOCALES` 표에 있다. 프로모션 타일은 스토어가 언어별로 받지 않아 영어 하나만 만든다.

## 처음 한 번: 개발자 계정

1. 대시보드에 Google 계정으로 들어가 등록비 5달러를 낸다 (한 번만 낸다)
2. 연락처 이메일을 인증한다
3. 판매자(trader) 여부를 묻는다. 돈을 받지 않는 무료 확장이면 "판매자 아님(non-trader)"을 고른다

## 언어

확장은 영어(기본), 한국어, 일본어, 중국어 간체, 중국어 번체, 스페인어, 독일어, 프랑스어, 포르투갈어(브라질), 러시아어, 우크라이나어, 폴란드어, 이탈리아어, 네덜란드어, 포르투갈어(포르투갈), 인도네시아어, 베트남어, 튀르키예어, 태국어 19개 언어를 지원한다. 브라우저 언어에 맞춰 확장 이름·설명·설정 화면·도구 막대·단축키 설명이 바뀌고, 목록에 없는 언어는 영어로 보인다. 문구는 `<폴더>/public/_locales/<언어>/messages.json` 에 있다.

스토어에서는 이렇게 맞춘다.

- 이름과 요약은 zip 의 `_locales` 에서 언어별로 자동으로 가져온다. 따로 넣지 않는다
- **상세 설명과 스크린샷**은 "스토어 등록정보" 탭 위쪽의 언어 선택에서 언어를 바꿔 가며 언어마다 넣는다. 확장별 문서의 "설명" 절에 19개 언어를 모았다 (대시보드 언어 목록과 같은 순서: 영어(기본) 다음 가나다순. 튀르키예어는 대시보드에 "터키어"로 나온다)
- 개인정보 탭(단일 목적·권한 사유)은 언어가 하나뿐이다. 심사자가 읽기 쉽게 영어 문장을 넣는다

---

## 배포 범위

대시보드의 "배포" 탭에서 **공개**를 고른다. 누구나 스토어에서 검색해 설치할 수 있다.

- 지역은 "모든 지역"으로 둔다
- 개발자 연락처 이메일은 등록 페이지에 보일 수 있다. 공개해도 되는 주소로 등록한다

## 심사

- 제출하면 보통 며칠 안에 끝난다. Dusk 는 `<all_urls>` 호스트 권한이 있어 Inkline 보다 오래 걸릴 수 있다
- 반려되면 메일로 사유가 온다. 권한 사유와 개인정보 탭 답이 실제 동작과 맞는지가 가장 흔한 반려 사유다
- 다음 버전은 `npm run release -- <폴더> <patch|minor|major>` 로 만든 zip 을 "패키지" 탭에 새로 올린다. 설치한 사용자에게는 자동으로 업데이트된다
  - 타입 검사·단위 테스트·빌드·E2E 가 모두 통과해야 `<폴더>/package.json`·`package-lock.json` 의 버전을 올리고 zip 을 만든다. 실패하면 아무것도 바뀌지 않는다
  - 미리 보기는 `--dry-run`, 버전을 그대로 두고 검사·zip 만 하려면 `current` (첫 출시)
  - 커밋·태그·push 는 하지 않는다. 끝나면 할 일을 보여 준다 (`git tag <폴더>-v<버전>`)
  - 권한을 늘리면 업데이트 뒤 Chrome 이 확장을 끄고 다시 허락을 받는다. 최소 Chrome 버전을 올리면 그보다 낮은 브라우저는 옛 버전에 머문다

## 사용량 보기

대시보드의 확장 항목 > "분석"에서 주간 사용자·설치·삭제 수를 본다. 지역·언어·OS 별로도 나뉜다.
