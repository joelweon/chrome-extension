# 아키텍처

이 저장소는 Chrome MV3 확장 두 개를 npm workspaces 로 묶는다. 두 확장은 코드를 나누지 않고, 루트에는 workspaces 설정과 문서(`docs/`)만 있다.

- **Dusk** (`dusk/`): 어떤 웹 페이지든 다크 테마로 바꾼다. 설정을 관리하는 **service worker**, 페이지마다 돌며 색을 바꾸는 **content script**, 페이지 JS 의 CSSOM 변경을 알려 주는 **MAIN world 훅**, 사용자가 조절하는 **설정 화면**(페이지 위에 띄우는 iframe, 못 들어가는 페이지는 사이드 패널)으로 나뉘고, 넷은 `chrome.storage.local` 의 설정 하나를 공유한다.
- **Inkline** (`inkline/`): 단축키나 툴바 아이콘을 누른 탭에만 content script 를 실행해 펜·형광펜 도구 막대를 띄운다. 상주 content script 와 사이트 권한이 없고(`activeTab`), 그린 선은 페이지 위 SVG 층에만 있다.

## 구조도
### Dusk
```mermaid
flowchart LR
  user["사용자"] -->|"아이콘"| sw
  sw -->|"패널 열기·닫기"| content
  content -->|"iframe 으로 띄움"| popup
  popup["설정 화면 (popup/)"] -->|"설정 저장"| store[("chrome.storage.local")]
  popup -->|"상태 질의·닫기·높이"| content
  sw["service worker (background/)"] -->|"설정 감시"| store
  sw -->|"깜빡임 방지 CSS 등록"| reg["registerContentScripts"]
  reg -->|"document_start CSS"| page["웹 페이지"]
  content["content script (content/)"] -->|"설정 읽기·감시"| store
  content -->|"교차 출처 CSS 요청"| sw
  sw -->|"fetch"| web["CSS 서버"]
  hook["MAIN world 훅 (main-world/)"] -->|"DOM 이벤트"| content
  content -->|"덮어쓰기 style"| page
  hook -.->|"CSSOM 감싸기"| page
```

### Inkline
```mermaid
flowchart LR
  user["사용자"] -->|"Ctrl+Shift+X 또는 아이콘"| isw["service worker (inkline/background)"]
  isw -->|"executeScript content.js, activeTab"| icontent["content script (inkline/content)"]
  icontent -->|"마지막 도구·색"| istore[("chrome.storage.local")]
  icontent -->|"영역 캡처 요청 (사각형)"| isw
  icontent -->|"도구 막대·입력 판"| ui["inkline-ui (닫힌 shadow)"]
  icontent -->|"선 path"| ink["inkline-ink SVG 층 x2"]
  ui -.->|"fixed, 그리기 중만"| ipage["웹 페이지"]
  ink -.->|"문서 좌표, 스크롤 따라감"| ipage
```

## 구성요소
### Dusk
| 구성요소 | 위치 | 역할 | 주요 기술 |
|---|---|---|---|
| service worker | `dusk/src/background/index.ts` | 깜빡임 방지 CSS 등록·해제, 교차 출처 CSS 대리 fetch, 단축키, 툴바 아이콘(클릭 → 설정 화면, 툴팁에 실제 단축키), 설치 직후 열린 탭에 주입 | `chrome.scripting`, `chrome.commands`, `chrome.action` |
| content script | `dusk/src/content/index.ts` | 사이트 판정, 엔진 선택(동적/필터), 다크 사이트 감지, `<html data-dusk>` 상태 관리 | ISOLATED world, `document_start`, 모든 프레임 |
| 동적 엔진 | `dusk/src/content/dynamic/` | 스타일시트·인라인 스타일·shadow root·adoptedStyleSheets 를 따라가며 색 선언만 바꾼 덮어쓰기 스타일 유지 | CSSOM, MutationObserver |
| 필터 엔진 | `dusk/src/content/filter.ts` | `<html>` 반전 + 미디어 재반전 | CSS `filter` |
| 다크 사이트 감지 | `dusk/src/content/detector.ts` | 우리 스타일을 끈 채 화면 7개 지점 배경 휘도 측정. 로드 때와 테마 신호(data-theme·dark/light class·color-scheme 변경) 때만 | `elementsFromPoint` |
| MAIN world 훅 | `dusk/src/main-world/hook.ts` | `insertRule`·`replaceSync`·`adoptedStyleSheets`·`attachShadow` 호출을 DOM 이벤트로 알림 | MAIN world content script |
| 색 엔진 | `dusk/src/color/` | CSS 색 파싱, OKLCH 역할별(배경·글자·테두리) 변환, 값 안의 색·`var()`·채널 튜플 치환 | 순수 함수, Vitest |
| 설정 | `dusk/src/shared/settings.ts` | 설정 형식·기본값·정규화, 사이트 규칙 판정(`decide`), 켜기/끄기 규칙 | `chrome.storage.local` |
| 설정 화면 | `dusk/src/popup/`, 띄우기 `dusk/src/content/panel.ts` | 페이지 오른쪽 위 iframe(`?tab=&overlay=1`, 바깥 클릭·Esc·닫기 버튼으로 닫힘). 못 들어가는 페이지는 사이드 패널(활성 탭을 따라감). 전체·사이트 토글, 모드, 밝기·대비·세피아·흑백, 자동(시스템 따름), 감지 옵션 | HTML + TS (Vite) |
| 정적 CSS | `dusk/public/fallback.css`, `dusk/public/fallback-system.css` | content script 준비 전 첫 프레임을 어둡게 | `html:not([data-dusk])` |

### Inkline
| 구성요소 | 위치 | 역할 | 주요 기술 |
|---|---|---|---|
| service worker | `inkline/src/background/index.ts` | 단축키(`toggle-ink`)·아이콘 클릭 → 그 탭에 `content.js` 실행, 못 들어가는 페이지는 배지 `!`, 툴팁에 실제 단축키, 영역 캡처 요청 → 보이는 화면을 찍어 사각형만 PNG 로 잘라 돌려줌, 확대 창 요청(`inkline-snapshot`) → 보이는 화면 전체를 PNG 로 (초당 2회 제한에 걸리면 기다렸다 다시 찍음), 밝기 격자 요청(`inkline-shade`) → JPEG 로 찍어 8px 칸마다 밝기 한 바이트로 줄이고 원본은 버림 | `chrome.commands`, `chrome.action`, `chrome.scripting`, `chrome.tabs.captureVisibleTab`, `OffscreenCanvas` |
| 캡처 기록 | `inkline/src/background/shots.ts` | 찍은 캡처를 확장 출처 IndexedDB 에 최근 10장 (`shots`: 시각·크기·작은 그림, `images`: 원본 PNG). 목록은 작은 그림만, 다시 복사·저장할 때 원본 한 장만 읽는다 | IndexedDB, `OffscreenCanvas` |
| content 진입점 | `inkline/src/content/index.ts` | 실행될 때마다 켜기/끄기. 인스턴스는 isolated world 전역에 하나, 빌드 표시가 다르면(확장 다시 불러옴) 새로 만든다 | IIFE |
| 그리기 본체 | `inkline/src/content/app.ts` | 도구 상태, 포인터로 선·도형 긋기·글 쓰기·지우기·손으로 옮기기·고르기(도형은 손잡이로 크기 조절, 막대 − +·- + 로 고른 것의 굵기·글자 크기 1pt 씩, 방향키로 1px·Shift 10px 옮기기, 놓은 자리 기준으로 영역에 다시 붙임), 되돌리기, 키보드(1~8 도구, Q·W·E·R 색, Ctrl+Z, Esc 는 선이 있으면 모두 지우기·없으면 끄기) | Pointer Events, `getCoalescedEvents` |
| 선 층 | `inkline/src/content/layer.ts` | 문서 원점의 0x0 요소 안 `overflow: visible` SVG. 형광펜 층 둘(밝은 바탕은 밝은 색 multiply, 어두운 바탕은 짙은 색 lighten: 밝은 글자는 그대로. 획마다 지나간 바탕의 다수결로 고른다(`inkline/src/ink/shade.ts`: 24px 마다 표본, 밝은 쪽으로 기운다: 그리는 중 밝게는 1표·어둡게는 2표 앞서면 바꾸고, 다 그으면 어두운 쪽이 더 많을 때만 어둡게). 표본은 `inkline/src/content/page.ts` `darkAt`: CSS 배경색, 이미지는 둘레 16px 밝기 중앙값(캔버스), 다른 출처 이미지·캔버스·동영상은 화면을 찍어 8px 칸 밝기 격자)과 펜 층(선·도형·글, 글은 테두리 없는 `<text>`). shadow 안 `div[popover]` 로 최상위 층(top layer)에 올려 모달·전체 화면 위에도 보이고 `<html>` 의 filter 를 받지 않는다 | SVG, 닫힌 shadow root, popover |
| 영역에 붙이기 | `inkline/src/content/anchor.ts` | 다 그은 선이 따로 스크롤되는 영역(본문 상자·body·열린 shadow root 안·같은 출처 iframe 문서) 안에 통째로 들어 있으면 그 영역에 붙인다. 선 층 안에 영역마다 보이는 상자 크기로 잘라 보이는 SVG 를 두고 영역 스크롤을 따라 옮긴다. 영역은 WeakRef, 붙은 선이 보일 때만 scroll·resize 를 듣는다 | SVG, WeakRef, requestAnimationFrame |
| 휠 넘기기 | `inkline/src/content/scroll.ts`, 공용 `inkline/src/content/dom.ts` | 입력 판이 가로막은 휠을 그 아래 스크롤 상자(같은 영역들)로 대신 굴린다. 없으면 기본 동작(문서 스크롤) | `elementsFromPoint`, `scrollBy` |
| 도구 막대 | `inkline/src/content/toolbar.ts` | 펜·형광펜·지우개, 도형(사각형·원·화살표)·텍스트, 색 드롭다운(기본색 5개 Q~T·고른 색·색 고르기 input type=color), 크기 − 2pt +(펜·도형/형광펜/글/지우개마다 pt 로 저장, 1pt 씩, 누르고 있으면 반복, - + 키(+ 는 = 로도). 손으로 고른 것이 있으면 그것의 크기), 글 입력란(쓰는 동안 키는 window capture 에서 멈춰 도구 키·페이지 단축키로 가지 않는다), 되돌리기·모두 지우기·닫기, 손잡이로 옮기기, 화면 전체 입력 판 | constructable stylesheet, innerHTML 없음 |
| 페이지 밝기 | `inkline/src/content/page.ts`, `inkline/src/ink/color.ts` | 화면 세 지점 배경색 다수결로 어두운 페이지 판단 (Dusk 가 켜진 페이지 포함) | `elementFromPoint` |
| 선 계산 | `inkline/src/ink/geometry.ts`, `inkline/src/ink/shapes.ts`, `inkline/src/ink/move.ts`, `inkline/src/ink/resize.ts` | 점 거르기, 중점 2차 베지어, Shift 직선(±8° 수평·수직), 지우개 선분 거리 판정. 도형 path 와 테두리 꺾은선(지우개 판정), Shift 정사각형·정원·45° 화살표, 글 상자 지우개 판정. 손 도구 집기(테두리·글 상자)와 Shift 가로·세로 고정. 고른 도형의 손잡이 자리와 크기 조절 상자(맞은편 모서리·반대쪽 끝 고정) | 순수 함수, Vitest |

## 주요 흐름

### Dusk: 페이지 열기 (흰 화면 깜빡임 없이)
1. 브라우저가 문서를 만들자마자 service worker 가 등록해 둔 `fallback.css` 를 주입한다. `html:not([data-dusk])` 일 때만 효력이 있어 화면 전체를 기본 다크 색으로 덮는다. 꺼 둔 사이트는 `excludeMatches` 로 빠진다 (`dusk/src/background/index.ts` `fallbackScript`).
2. `document_start` 에 `hook.js`(MAIN)와 `content.js`(ISOLATED)가 실행된다. content script 는 `chrome.storage.local` 을 직접 읽고 `decide()` 로 적용 여부를 정한다.
3. 적용이면 `DynamicEngine.start()`: 문서 맨 앞에 `@layer dusk-base` 기본 스타일, 이후 들어오는 `<style>`·`<link>` 마다 바로 뒤에 덮어쓰기 `<style data-dusk-style="override">` 를 넣는다 (`dusk/src/content/dynamic/engine.ts`).
   - shadow root 에는 `<style>` 을 넣지 않고 공유 시트 하나를 adoptedStyleSheets 로 붙인다. 페이지가 여러 컴포넌트에 같은 생성자 시트를 쓰면 변환 시트도 하나만 만들어 함께 쓴다 (WeakMap). host 가 문서에서 떨어지면 그 root 의 observer·시트·표시를 놓아준다 (메모리).
   - CSS-in-JS 가 규칙을 하나씩 넣으면 다음 프레임에 모아 한 번 처리하고, 뒤에 붙기만 했으면 새 규칙만 덮어쓰기 시트에 더한다.
   - `document.open()/write()` 로 `<html>` 이 바뀌면 다시 시작한다.
4. `DOMContentLoaded`·`load` 에 다크 사이트 감지. 어두우면 엔진을 걷고 `data-dusk="off"`. 그 뒤에는 사이트가 테마를 명시적으로 바꿀 때만 다시 잰다 (스크롤 중 어두운 영역을 지나도 뒤집히지 않게).
5. 불러오던 시트·교차 출처 CSS 가 다 처리되면(최대 1.5초, 안전장치 3초) `data-dusk="on"` 으로 정적 CSS 를 끈다.

### Dusk: 색 하나가 바뀌는 과정
1. `generateRules()` 가 규칙을 돌며 같은 선택자·같은 `@media`/`@layer` 구조로 다시 쓴다 (`dusk/src/content/dynamic/generate.ts`).
2. 선언마다 `COLOR_PROPERTIES` 로 역할을 정하고 `rewriteValue()` 가 값 안의 색과 `var()` 를 바꾼다 (`dusk/src/color/value.ts`).
3. 색은 `createColorTransformer().css()` 가 OKLCH 로 옮겨 역할별 명도 매핑 → 밝기·대비·세피아·흑백 행렬 → 캐시 (`dusk/src/color/transform.ts`).
4. CSS 변수 정의 `--x` 는 `--dusk-bg--x`·`--dusk-fg--x`·`--dusk-bd--x` 파생 변수를 같은 선택자에 만들고, 사용처는 `var(--dusk-<역할>--x, var(--x))` 로 바꾼다.

### Dusk: 교차 출처 CSS
1. `sheet.cssRules` 가 SecurityError → `RemoteSheets.get()` 이 `dusk:fetch-css` 메시지 (`dusk/src/content/dynamic/remote.ts`).
2. service worker 가 `credentials: omit` 으로 fetch, `text/css` 만, 사설망 주소는 페이지도 사설망일 때만 허용 (리다이렉트 뒤 최종 주소도 다시 검사), 한 파일 4MB 까지만 읽음, 메모리 캐시 64개 (`dusk/src/background/index.ts` `fetchCss`, `dusk/src/shared/net.ts`).
3. content script 가 생성자 스타일시트로 파싱(`@import` 는 따로 추출) → 원래 `<link>` 를 다시 처리.

### Dusk: 설정 화면 열기
1. 툴바 아이콘(단축키를 지정했다면 `_execute_action` 도) → `chrome.action.onClicked` (`dusk/src/background/index.ts`).
2. http(s) 페이지면 그 탭 최상위 프레임에 `dusk:panel` 메시지. content script 가 없으면 넣고 다시 보낸다. 그래도 안 되면 설정 화면을 탭으로 연다.
3. chrome://·웹 스토어·로컬 파일은 클릭 순간에 `chrome.sidePanel.open` (await 뒤에는 Chrome 이 거부한다).
4. content script 가 `<html>` 끝에 `dusk-panel` 을 붙이고, 닫힌 shadow root 안 iframe 으로 `popup/index.html?tab=<id>&overlay=1` 을 띄운다 (`dusk/src/content/panel.ts`). 필터 모드면 패널을 한 번 더 반전한다.
   - 설정 화면은 `use_dynamic_url` 로만 열린다 (Chrome 130+, 그래서 최소 버전 130). 주소가 세션마다 바뀌어 다른 사이트가 설치 여부를 알아내거나 설정 화면을 iframe 으로 띄워 클릭을 유도할 수 없다.
5. 설정 화면은 닫기·내용 높이를 `chrome.tabs.sendMessage` 로 그 탭 content script 에 알린다 (페이지 스크립트는 흉내 낼 수 없다).

### Dusk: 설정 바꾸기
1. 설정 화면이 `chrome.storage.local` 에 저장 (슬라이더는 150ms 모아서).
2. 모든 탭의 content script 가 `storage.onChanged` 로 받아 `engine.update()`(테마만) 또는 엔진 교체·해제.
3. service worker 가 같은 이벤트로 정적 CSS 등록과 툴바 아이콘을 갱신.

### Inkline: 켜고 긋기
1. 사용자가 Ctrl+Shift+X 를 누르거나 아이콘을 누르면 `chrome.commands.onCommand`/`chrome.action.onClicked` → `executeScript({ files: ['content.js'] })`. 이때 받은 `activeTab` 으로 그 탭에만 들어간다 (`inkline/src/background/index.ts`).
2. `content.js` 는 매번 다시 실행되지만 전역 `__inkline` 인스턴스가 있으면 `toggle()` 만 부른다 (`inkline/src/content/index.ts`).
3. 켜질 때 페이지 밝기를 재고(`pageIsDark`: 배경 휘도, `<html>` 이 invert 필터로 뒤집혀 있으면 반대로), 선 층을 `<html>` 끝에 붙이고, 입력 판과 도구 막대를 최상위 층에 띄운다. 페이지 모달 대화상자에 막혀 눌리지 않으면 우리 대화상자를 모달로 띄워 그 위로 올라간다. 켜 있는 동안만 모달 열림·전체 화면·창 크기·화면 이동(Navigation API, 주소가 바뀌면 선을 지우고 Ctrl+Z 로 되살릴 수 있게)을 듣는다.
4. 포인터를 누르면 `client 좌표 - 선 층 원점` 으로 문서 좌표를 얻어 path 를 만들고, 움직일 때마다 `smoothPath()` 로 `d` 를 다시 쓴다. Shift 를 누르고 있거나 그 도구를 반듯하게 고정했으면(고른 도구를 한 번 더 누르면 켜고 끈다, 설정 `locked`) `straighten()`, 도형은 정사각형·정원·45°. 오른쪽 버튼은 그리지 않는다. 가운데 버튼은 window capture 에서 받아 페이지로 보내지 않고 페이지 조작 모드를 켜고 끈다: 판에 `pointer-events:none`, 키는 페이지 몫, 막대는 모달 대신 popover 로만 올린다(모달이면 페이지가 inert).
5. 다 그은 선이 따로 스크롤되는 영역 안에 통째로 들어 있으면 그 영역에 붙인다 (`anchor.ts`). 영역에 걸치거나 영역 밖이면 문서 좌표 그대로. 지우개는 영역이 스크롤한 만큼 점을 옮겨 판정한다.
6. 캡처 버튼을 누르면 판이 어두워지고, 끈 사각형만 밝게 보인다. 어둡게 덮기 전에 보이는 화면을 한 장 찍어(`inkline-snapshot`) `ImageBitmap` 으로 들고, 커서 옆 확대 창(canvas)에 커서 주변 15×15 CSS px 를 8배로 그린다 (`inkline/src/ink/capture.ts` `loupeAt`·`loupeSource`, 끄는 중에는 끄는 방향 쪽에). 스크롤·창 크기가 바뀌면 숨겼다가 멈추면 다시 찍고, 캡처가 끝나면 버린다. 놓으면 도구 막대·판(`inkline-ui`)을 `visibility: hidden` 으로 숨기고 두 프레임 뒤 service worker 에 사각형을 보낸다. service worker 는 같은 `activeTab` 으로 `captureVisibleTab` 해서 `이미지 너비 / 창 너비` 배율로 잘라(`inkline/src/ink/capture.ts` `cropBox`) data URL 로 돌려준다. content script 는 놓는 순간 `navigator.clipboard.write` 를 시작해 두고(사용자 동작 안) 이미지를 채운다. 클립보드를 못 쓰면 `a[download]` 로 파일 저장. 선 층은 숨기지 않아 그린 선이 함께 찍힌다. 자른 이미지는 service worker 가 캡처 기록(`shots.ts`)에 남긴다. 캡처 버튼에 붙은 꺾쇠(▾)는 캡처 기록 목록을 연다. 열 때마다 목록(작은 그림)을 묻고, 그림은 페이지 CSP 와 무관하게 canvas 에 그린다 (`inkline/src/content/image.ts`). 사진(줄)을 누르면 크게 보기, 복사 버튼은 원본을 받아 같은 방법으로 클립보드에, 저장 버튼은 파일로, 삭제는 그 한 장만. 크게 보기는 원본을 화면에 맞춰(원본 크기까지) canvas 에 그리고, 닫으면 canvas 를 0 크기로 해 메모리를 놓는다.
7. 닫기 버튼·단축키를 다시 누르면(또는 선이 없을 때 Esc) 입력 판과 도구 막대만 숨긴다. 선이 있을 때 Esc 는 모두 지우기다. 선 층은 남아 스크롤을 따라가고 페이지는 다시 클릭할 수 있다. 새로고침하면 선은 사라진다.

## 데이터
- Dusk: `chrome.storage.local` 키 `settings` 하나 (`Settings`, `dusk/src/shared/settings.ts`): `enabled`, `automation`(always/system), `applyByDefault`, `sites`(호스트 → on/off), `detectDarkSites`, `theme`(mode, 기준 배경·글자색, 밝기·대비·세피아·흑백).
- 페이지 표시: `<html data-dusk="on|off">`, 덮어쓰기 `<style data-dusk-style>`, 인라인 대상 `data-dusk-i` + `--dusk-i-*` 변수.
- Inkline: `chrome.storage.local` 키 `inkline` (`Settings`, `inkline/src/shared/settings.ts`): `tool`(펜·형광펜·지우개·도형 셋·텍스트), `inkTool`, `colors`(펜·형광펜 색 id, 도형·글은 펜 색), `custom`(색 고르기로 고른 색), `pt`(크기 묶음마다 크기 pt, 예전 `sizes` 단계 번호는 읽을 때 pt 로 옮긴다). 그린 선은 저장하지 않고 페이지 메모리에만 있다. 캡처 기록은 확장 출처 IndexedDB `inkline` (저장소 `shots`·`images`, 최근 10장, "기록 지우기"로 비움).

## 외부 연동
| 대상 | 용도 | 위치 |
|---|---|---|
| 페이지가 링크한 CSS 서버 | 교차 출처 스타일시트 재요청 (쿠키 없이) | `dusk/src/background/index.ts` `fetchCss` |

Inkline 은 외부 연동이 없다. 두 확장 모두 텔레메트리·원격 설정·원격 코드는 없다.

## 실행·배포
- 구성: 루트 `package.json` 의 workspaces(`dusk`, `inkline`). `npm install` 은 루트에서, 의존성은 루트 `node_modules/` 에 모인다. 루트 `npm run build|test|typecheck|e2e` 는 두 확장 모두, 하나만은 `-w dusk`/`-w inkline`
- 빌드: `npm run build -w <폴더>` → `<폴더>/dist/` (`<폴더>/scripts/build.mjs` 가 Vite 를 진입점마다 실행, `src/manifest.json` 에 `package.json` 버전 기록, 유니코드 비문자 검사). Dusk 는 설정 화면 ES 모듈, content·hook IIFE, service worker. Inkline 은 content IIFE, service worker, 빌드 표시 `__INKLINE_BUILD__`
- 개발: `npm run dev -w <폴더>` (watch), Chrome `chrome://extensions` > 압축해제된 확장 로드 > `<폴더>/dist`
- 테스트: `npm test` (Vitest, `src/**/*.test.ts`), `npm run typecheck`, `npm run e2e` (Playwright Chromium 에 `Extensions.loadUnpacked` 로 올려 `<폴더>/e2e/pages/` 검사, 스크린샷 `<폴더>/e2e/out/`). Inkline E2E 는 headless 가 확장 단축키를 받지 않아 `Extensions.triggerAction` 으로 아이콘을 누르고, 닫힌 shadow root 는 CDP `DOM.getDocument({ pierce: true })` 로 본다
- 아이콘: `npm run icons -w <폴더>` (`scripts/make-icons.mjs`, 의존성 없는 PNG 생성)
- 배포 패키징: 아직 없음 (EXT-8)

## 확인 필요
- 페이지 CSP 가 content script 가 넣은 `<style>` 을 막는 사이트가 있는지 (테스트 페이지에서는 문제 없음)
- 실제 대형 사이트에서의 첫 적용 시간: 개발 환경에서 외부 HTTPS 를 열 수 없어 미측정 (EXT-6)
- `adoptedStyleSheets.push()` 처럼 대입 없이 배열을 바꾸는 경우는 훅이 알리지 못한다
- Inkline: 다른 출처 iframe 안, 스크롤을 직접 구현한 앱(지도·스프레드시트)에서는 켠 동안 휠이 먹지 않고 선이 글자를 따라가지 않는다. 영역 두 곳에 걸쳐 그은 선은 화면(문서)에 붙는다. 글(텍스트 도구)은 아직 영역에 붙지 않는다
- Inkline: 실제 키보드 단축키 동작은 headless 에서 확인할 수 없어 사용자 확인이 필요하다 (같은 함수를 아이콘 경로로 E2E 확인)

## 메모
