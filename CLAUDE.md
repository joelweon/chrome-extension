# extension

## 프로젝트
- 목적: Chrome MV3 확장 모음. TypeScript + Vite로 만들며 확장 API를 익힌다
  - **Dusk** (`dusk/`): 어떤 사이트든 다크 테마로 바꿔 준다. 단축키: Ctrl+Shift+S 이 사이트 (설정 화면·전체 켜기/끄기는 기본 단축키 없음, 툴바 아이콘으로 설정 화면)
  - **Inkline** (`inkline/`): 단축키(Ctrl+Shift+X)나 아이콘으로 현재 탭에 펜·형광펜·도형(사각형·원·화살표)·텍스트를 띄워 밑줄을 긋고 표시한다. 손 도구로 넣은 것을 끌어 옮긴다
- 이슈 키: EXT (예: EXT-1). 보드 `docs/data/board.json` (DEV Studio)
- 구성: 루트 `package.json` 은 npm workspaces (`dusk`, `inkline`). `npm install` 은 루트에서 한 번, 의존성은 루트 `node_modules/` 에 모인다
- 실행: `npm run build -w <폴더>` → Chrome `chrome://extensions` > 압축해제된 확장 로드 > `<폴더>/dist/` (개발 중 `npm run dev -w <폴더>` 는 watch, 바꾼 뒤 확장 카드 새로고침). 루트 `npm run build` 는 둘 다
- 머지 뒤 빌드: 브랜치를 main 에 합쳤으면(사용자가 "머지했어"라고 하거나 Claude 가 합쳤을 때) 묻지 않고 프로젝트 폴더에서 바로 빌드한다. 평소에는 웹 스토어판을 쓰고, 프로젝트 폴더의 `<폴더>/dist/` 는 배포 전 테스트에만 Chrome 에 올린다. 빌드해 두어야 그 테스트와 릴리즈가 합친 코드로 된다
  - 먼저 `git log -1` 로 머지 커밋이 main 에 있는지 확인하고, `git diff --name-only HEAD^1 HEAD` 에 바뀐 확장 폴더(`dusk/`·`inkline/`)만 `npm run build -w <폴더>` (둘 다 바뀌었거나 루트 `package.json`·`scripts/` 가 바뀌었으면 루트 `npm run build`)
  - 이어서 같은 범위로 `npm test`·`npm run e2e` 를 돌려 결과를 알리고, 배포 전 테스트할 때는 `chrome://extensions` 에서 개발판 카드를 새로고침하라고 안내한다 (개발판을 켜는 동안 스토어판은 끈다)
- 배포: 절차는 아래 "릴리즈" 절. 새 버전은 루트 `npm run release -- <폴더> <patch|minor|major|x.y.z|current>` (검사·E2E 통과 뒤 버전 올리고 zip, git 은 안 건드림). `npm run pack` → `release/<폴더>-<버전>.zip` (웹 스토어용), `npm run store-assets -- <폴더> [언어...]` → `release/store/<폴더>/<언어 이름 – 코드>/` 스크린샷 (작업한 확장만 찍는다. 폴더를 빼면 실패) (폴더 이름은 대시보드 언어 목록과 같게, 예 `네덜란드어 – nl`) (일본어·중국어는 `~/.local/share/fonts` 의 Noto Sans CJK, 태국어는 Noto Sans Thai 필요). 등록 안내 `docs/STORE_LISTING.md`(공통), 확장별 등록 문구 `docs/store/<폴더>.md`, 개인정보처리방침 `docs/privacy/<폴더>.md`
- 테스트: 루트에서 `npm test`·`npm run typecheck`·`npm run e2e` 는 두 확장 모두, 하나만은 `-w dusk` / `-w inkline`
  - E2E 는 빌드한 `<폴더>/dist/` 를 Playwright Chromium 에 올려 `<폴더>/e2e/pages/` 를 판정, 스크린샷 `<폴더>/e2e/out/`
  - E2E 의 Chromium 은 WSL 에 없는 라이브러리(libnss3 등)를 `~/.cache/dusk-e2e-libs` 에서 읽는다 (root 없이 `apt-get download` 로 풀어 둠, 두 확장 공용). 한글 글꼴은 `~/.local/share/fonts`
  - 최근 Chromium 은 `--load-extension` 을 무시해서 DevTools 프로토콜 `Extensions.loadUnpacked` 로 올린다
  - headless 는 CDP 키 입력을 확장 단축키로 처리하지 않는다. 툴바 아이콘 클릭은 `Extensions.triggerAction`(tab 타깃)으로 흉내 낸다 (activeTab 도 준다)
- 설계 근거: `docs/DARK_MODE_RESEARCH.md` (Dusk: 경쟁 확장 분석과 결정), 구조: `docs/ARCHITECTURE.md`

## 릴리즈 (웹 스토어에 낼 zip·스크린샷)
사용자가 릴리즈·배포·zip·제출을 말하거나 "배포해도 돼?"라고 물으면 이 순서로 하고, 4) 검사를 실제로 돌린 뒤 답한다.
1. 기준: **프로젝트 폴더의 main** 에서만 만든다. `git status` 에 그 확장 폴더의 커밋 안 된 변경이 없고, `git rev-list --left-right --count origin/main...main` 이 `0 0` 이어야 한다. 워크트리·진행 중 브랜치의 작업은 넣지 않는다
2. 버전: 스토어에 낸 버전·날짜는 `docs/RELEASE_NOTES.md` 에서 본다. 이미 낸 버전이면 올리고(스토어는 더 높은 번호만 받는다, 릴리즈 노트 "진행 중" 절에 적힌 번호), 아직 안 냈으면 `current`
3. 만들기: 무조건 둘 다 만들지 않는다. zip·스크린샷이 각각 필요한지 판단해 보여 주고, 체크박스(`1) 릴리즈 zip` / `2) 스크린샷`, 필요한 것에 "추천")로 고른 것만 만든다. 절차는 `/release` (`.claude/skills/release/SKILL.md`)
   - zip: `npm run release -- <폴더> <버전>` (타입 검사·단위·빌드·E2E 가 통과해야 zip)
   - 스크린샷: 같은 빌드로 `npm run store-assets -- <폴더>` (**모든 언어**). 마지막으로 찍은 뒤 화면(`<폴더>/src`·`public`·`scripts/store`)이 바뀌었으면 필요, 버전만 바뀌었으면 불필요
4. 검사 (하나라도 어긋나면 다시 만든다)
   - zip 의 `manifest.json` 버전 = `<폴더>/package.json`, zip 안 `_locales` 수 = 지원 언어 수 (`pack` 출력의 언어 목록)
   - `release/store/<폴더>/` 언어 폴더 수 = 지원 언어 수, 폴더마다 2장, 찍은 시각이 zip 보다 뒤
   - 몇 언어(영어·새로 더한 언어·CJK)는 이미지를 열어 글자 깨짐·넘침을 본다
   - `docs/store/<폴더>.md` 상세 설명이 지원 언어 수만큼 있고 지금 기능과 맞는다, 개인정보처리방침 URL 이 열린다
5. 문서·보드: `docs/RELEASE_NOTES.md` 의 "진행 중" 절을 그 버전으로 정리(제출 날짜는 사용자가 제출했다고 하면 적는다), `docs/STORE_LISTING.md` 패키지 칸의 zip 이름, 보드 제출 이슈 `guide` 의 zip 이름·언어 수
6. 제출은 사용자가 대시보드에서 한다 (보드 이슈 `guide`). 커밋·태그·push 는 사용자가 요청할 때만

주의
- `release/` 는 git 에 없다 (`.gitignore`). 워크트리에서 만든 zip·스크린샷은 병합해도 프로젝트 폴더로 오지 않고, 워크트리를 지우면 함께 사라진다. 워크트리에서는 확인용으로만 찍고, 제출용은 병합 뒤 프로젝트 폴더에서 다시 만든다
- `release/` 에 zip·스크린샷이 있어도 마지막 병합보다 먼저 만든 것이면 다시 만든다 (새 언어·고친 문구가 빠진다). 비교: 파일 시각 vs `git log -1 --format=%ci -- <폴더>/ scripts/store/`
- 언어를 더할 때 고칠 곳: 두 확장 `public/_locales/<코드>/`, 두 `i18n.test.ts`, `docs/store/<폴더>.md`(대시보드 언어 목록 순서), `scripts/store-assets.mjs` `LOCALES`, `scripts/store/text.json`, 스크린샷 글꼴(`~/.local/share/fonts`), 언어 목록·개수를 적은 README·`docs/STORE_LISTING.md`·이 파일·`docs/RELEASE_NOTES.md`

## 스택
| 역할 | 선택 | 비고 |
|---|---|---|
| 언어 | TypeScript | |
| 번들러 | Vite | |
| 확장 규격 | Chrome Manifest V3 | Edge 호환 |
| 패키지 관리 | npm workspaces | Node 20+ |
| 테스트 | Vitest + Playwright | 단위는 Vitest, 확장 E2E 는 Playwright Chromium |

## 디렉터리
- `docs/` 설계·구조 문서. 확장 폴더 밖, 루트에 둔다
- `scripts/` 루트 도구: `pack.mjs`(스토어 zip), `store-assets.mjs`(스토어 이미지, 데모 페이지 `scripts/store/`)
- `dusk/` 다크 모드 확장
  - `src/color/` 색 파싱·OKLCH 역할별 변환·CSS 값 치환 (순수 함수, 단위 테스트 대상)
  - `src/content/` content script: 사이트 판정, 동적 엔진(`dynamic/`), 필터 엔진, 다크 사이트 감지
  - `src/main-world/` 페이지(MAIN world) 훅: CSSOM·shadow root 변경 알림
  - `src/background/` service worker: 깜빡임 방지 CSS 등록, 교차 출처 CSS fetch, 단축키, 아이콘
  - `src/popup/` 설정 화면. 툴바 아이콘으로 열면 content script(`src/content/panel.ts`)가 **페이지 오른쪽 위에 iframe 으로** 띄운다. 팝업은 쓰지 않는다 (새 창이 느린 PC 에서 10초 넘게 걸림). content script 가 못 들어가는 페이지(chrome://, 웹 스토어, 로컬 파일)만 사이드 패널. 단축키 안내는 `chrome.commands.getAll()` 로 실제 값을 보여 준다, `src/shared/` 설정·메시지 형식, `src/manifest.json` (버전은 빌드가 `package.json` 에서 채움)
  - `public/` 아이콘·깜빡임 방지 CSS (그대로 `dist/` 로 복사), `scripts/` 빌드·아이콘 생성, `e2e/` E2E 실행기와 테스트 페이지
- `inkline/` 펜·형광펜 확장
  - `src/ink/` 선 다듬기·직선·도형·지우개·손(옮기기) 판정, 색 밝기, 도구·색 정의 (순수 함수, 단위 테스트 대상)
  - `src/content/` content script: 그리기 본체(`app.ts`), SVG 선 층(`layer.ts`), 도구 막대·글 입력란(`toolbar.ts`), 페이지 밝기(`page.ts`), 휠 넘기기(`scroll.ts`), 스크롤 영역에 선 붙이기(`anchor.ts`), 둘의 DOM 도우미(`dom.ts`)
  - `src/background/` service worker: 단축키·아이콘 → 현재 탭에 `content.js` 실행 (activeTab, 상주 content script 없음)
  - `src/shared/settings.ts` 마지막 도구·색 저장, `public/icons/` (`npm run icons -w inkline`), `e2e/`

## 코드 규칙
- 화면 문구는 코드에 쓰지 않고 `<폴더>/public/_locales/<언어>/messages.json` (en 기본, ko, ja, zh_CN, zh_TW, es, de, fr, pt_BR, ru, uk, pl, it, nl, pt_PT, id, vi, tr, th) 에 넣고 `src/shared/i18n.ts` 의 `t()` 로 읽는다. 키를 더하면 19개 언어 모두에 넣는다 (`i18n.test.ts` 가 맞춰 본다). 매니페스트는 `__MSG_키__`
  - E2E 는 `LANGUAGE=ko` 로 띄워 한국어 문구로 판정한다 (Linux Chromium 은 `--lang` 을 무시한다)
- 스토어 스크린샷 언어 폴더(`release/store/<폴더>/<언어>/`) 이름은 개발자 대시보드 언어 목록처럼 한글 이름을 먼저 쓴다: `<언어 이름> – <코드>` (예 `네덜란드어 – nl`, 기본 언어는 `영어 – en (기본 언어)`). 튀르키예는 대시보드의 "터키어" 대신 `튀르키예어 – tr`. 이름은 `scripts/store-assets.mjs` 의 `LOCALES.name` 한곳에서 정하고, 언어를 더하면 거기에 넣는다
- content script 에는 U+FFFF 같은 유니코드 비문자를 넣지 않는다 (Chrome 이 확장 로드를 거부). 빌드가 검사해 실패시킨다
- 다른 확장(Dark Reader 등)의 코드를 옮기지 않는다. 기법만 참고한다
- 페이지 원본 스타일·인라인 값은 바꾸지 않는다. 덮어쓰기 스타일·`data-dusk*` 표시·`--dusk-*` 변수만 더하고, 끄면 모두 걷어 낸다. 설정 화면을 띄울 때만 `<html>` 끝에 `dusk-panel`(닫힌 shadow root + 확장 페이지 iframe)을 붙이고 닫으면 걷는다
- Inkline 은 페이지 DOM 을 건드리지 않고 `<html>` 끝에 자기 요소(`inkline-ink`, `inkline-ui`)만 붙인다. shadow root 는 닫아 두고(다른 확장·페이지가 선 색을 못 바꾸게), 스타일은 CSSOM·constructable stylesheet 로 넣는다 (페이지 CSP·Trusted Types 와 무관)
- 확장 폴더끼리 코드를 import 하지 않는다. 같은 도우미가 필요하면 복사하거나 공용 workspace 를 따로 만든다

## 기본 원칙
- 응답은 한국어, 실무형으로 짧게. 필요한 결정이 있으면 추천안과 이유를 한두 줄로 말한다.
- 작업 결과는 원인 → 결과 → 효과 → 테스트 → 남은 일 순서로 짧게 알린다.
- 완료 판단은 실제 명령(테스트, curl, 빌드, `docker compose ps` 등)으로 한다.
- 비밀값은 `.env`에 두고 커밋하지 않는다.
- 브랜치·커밋에 보드 이슈 키(EXT-n)를 넣는다. 이슈가 없으면 먼저 만들어 키를 받은 뒤 브랜치를 딴다
  - 브랜치: `EXT-n-설명` (예 `EXT-53-inkline-capture`). 워크트리는 `git worktree add ../chrome-extension.wt/<브랜치> -b <브랜치>`
  - 커밋 제목: `EXT-n 내용` (예 `EXT-50 Inkline: 도구를 한 번 더 누르면 반듯하게 고정`), 머지 커밋: `Merge branch '<브랜치>' (EXT-n)`. 이슈가 여럿이면 모두
- 요청 범위를 넘는 기능이나 구조 변경은 하지 않고, 필요하면 제안만 한다.
- **사용자에게 터미널 출력을 복사하게 하지 않는다.** Claude Code는 긴 줄을 화면 폭에 맞춰 실제 줄바꿈과 공백으로 끊어 그리므로,
  복사한 코드·설정·명령은 깨진다.
  - 파일 생성·수정은 Claude가 직접 하고 실행 결과로 확인한다.
  - 대화의 내용을 꼭 가져가야 하면 `/copy`(마지막 응답을 원문 그대로 클립보드로)를 안내한다.
