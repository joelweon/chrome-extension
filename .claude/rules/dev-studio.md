<!-- dev-studio:rules version=0.22.0 -->
<!-- dev-studio 가 관리하는 파일이다. Studio 를 시작할 때 라이브러리 버전이 바뀌었으면 새 내용으로 덮어쓴다. 고치지 말고 프로젝트 규칙은 CLAUDE.md 에 쓴다. 관리를 그만두려면 첫 줄을 지운다. -->
# DEV Studio 작업 규칙

이 프로젝트는 DEV Studio(보드·작업일지·파일·웹 터미널을 한 화면에서 쓰는 로컬 콘솔)로 작업한다.
프로젝트 고유 규칙(목적·스택·명령·디렉터리)은 프로젝트 `CLAUDE.md`에 있고, 둘이 다르면 `CLAUDE.md`를 따른다.

## Studio
- 실행: 프로젝트 폴더에서 `dev-studio start` → http://localhost:<포트>. 포트는 `dev-studio port` (설정: `.studio.json`의 `port`, `dev-studio init`이 비어 있는 포트로 정함)
- Studio 는 이 프로젝트 밖의 라이브러리(dev-studio, `npm link`로 설치)다. 이 저장소에는 데이터(`docs/data/`)와 설정(`.studio.json`, `.studio/ext/`, 이 파일)만 있다. 라이브러리 코드는 이 프로젝트에서 고치지 않는다.
- 메뉴: 홈 · 내 차례 · 보드 · 백로그 · 작업일지 · 문서(로드맵 · 아키텍처 · 파일 · Claude가 하는 일 · Git) · 터미널(Claude / Shell / 다중창 / 티켓별 Claude) · 설정
- 서버는 127.0.0.1 에만 바인딩하고 Host/Origin 과 접속 토큰을 검사한다 (웹 터미널 = 원격 셸). 브라우저가 처음이면 `dev-studio open`, API 는 `-H "X-Studio-Token: $(dev-studio token)"`.
- tmux 세션은 프로젝트 전용 소켓 `-L dev-<폴더 이름>` 에 있다. 소켓 이름은 서버 시작 로그에 나온다: `tmux -L <소켓> ls`.
- 사용법 질문(`.studio.json`, 확장 `.studio/ext/`, 자동 실행, 업데이트, 플러그인·스킬, 접속 토큰, 오류)은 `/dev-studio:help` 로 라이브러리 README 를 찾아 답한다. 설정을 바꾸는 일이면 직접 고치고 확인한다.

## 작업 상태 = 보드 (`docs/data/board.json`)
- 처음 구성 전(`project.initialized` 가 false 이거나 CLAUDE.md 에 `project-init:start` 블록이 있음)이면 다른 작업보다 먼저 `/dev-studio:project-init` 을 제안한다.
- 에픽 = 큰 단계. 활성 스프린트의 `할 일` / `진행 중` 이슈가 지금 할 일이다. 갱신은 `/dev-studio:board` 스킬.
- 웹 보드에서 옮긴 상태와 댓글은 서버가 이 파일에 바로 저장한다. **수정 전에는 항상 파일을 다시 읽는다.**
- Studio 가 떠 있으면 이슈 추가·상태·댓글과 작업일지 항목은 파일을 직접 고치지 않고 서버 API 로 쓴다 (`/dev-studio:board`, `/dev-studio:worklog`). Claude 세션 여럿이 동시에 써도 덮어쓰거나 번호가 겹치지 않는다.
- 사용자가 직접 할 일은 대화에만 쓰지 않고 이슈의 `guide` 필드에 쓴다 (Studio "내 차례" 화면, `#/mine`).
  사용자는 그 화면을 보고 작업한 뒤 "<KEY>-n 끝났어"로 알린다. 다음 할 일 안내와 완료 검증은 `/dev-studio:next-step`.
- 이슈를 `완료`로 옮길 때마다 이슈에 댓글(author `claude`)을 남긴다. 형식은 `/dev-studio:board` 스킬 (원인 / 결과 / 효과 / 테스트 / 남은 일).

## 작업 기록 규칙 (모든 작업)
구현, 설정, 결정, 버그 수정, 실험 모두 세 곳에 남긴다.
1. **대화 응답**: 원인 → 결과 → 효과 → 테스트 → 남은 일 순서로 짧게.
   - 원인: 왜 했는가 (요구사항, 버그 증상, 막힌 지점)
   - 결과: 무엇이 바뀌었는가 (파일, 동작, 결정)
   - 효과: 그래서 사용자·팀에게 무엇이 나아졌는가
   - 테스트: 실제로 실행한 명령과 결과
   - 남은 일: 못 한 테스트와 이유, 사용자가 확인할 것, 후속 이슈 (있을 때만)
2. **보드**: 시작하면 `진행 중`, 검증을 마치면 `완료` + 댓글. 새로 생긴 할 일은 이슈로 추가 (`/dev-studio:board`).
3. **작업일지** `docs/data/worklog.json`: 항목 추가 (`/dev-studio:worklog`). 직접 고쳤으면 JSON 검증.

## 진행하면서 생기는 것 (미리 만들지 않고, 조건이 되면 묻지 않고 만든다)
화면 메뉴 일부는 데이터가 생겨야 나타난다. 빈 파일이나 빈 섹션을 미리 만들지 않는다.
대신 **작업을 마칠 때마다 아래 조건을 확인하고, 맞으면 사용자가 요청하지 않아도 그 자리에서 만들거나 고친 뒤** 응답 끝에 한 줄로 알린다
(예: "구성요소가 둘이 되어 `docs/ARCHITECTURE.md`를 만들었습니다"). 사용자가 시킨 일을 먼저 끝내고 한다.

| 화면 | 조건 | 할 일 |
|---|---|---|
| 작업일지 > 결정 요약 | 대안 두 개 이상을 비교해서 정한 작업 | 작업일지 항목에 `options` (`/dev-studio:worklog`) |
| 작업일지 > 용어 사전 | 프로젝트 고유 용어, 도메인 개념, 팀 약어가 처음 나옴 | 작업일지 항목에 `terms` (`/dev-studio:worklog`) |
| 문서 > 로드맵 | `board.json`의 에픽이 두 개 이상인데 `docs/ROADMAP.md`가 없거나, 에픽을 추가·삭제·재배치함 | `docs/ROADMAP.md` 만들기·고치기 (`/dev-studio:board`) |
| 홈 > 에픽 진행, 내 차례 > 진행 순서 | `board.json`의 `epics`가 없음 | `/dev-studio:project-init`, 이후 `/dev-studio:board` |
| 아키텍처 > 구조 문서 | 구성요소(서버·화면·워커·DB 등)가 두 개 이상인데 `docs/ARCHITECTURE.md`가 없음 | 새로 분석 (`/dev-studio:architecture`) |
| 아키텍처 > 구조 문서 | 첫 줄 주석의 `commit=` 이후 커밋이 10개 이상 (`git rev-list --count <커밋>..HEAD`), 또는 이번 작업에서 구성요소·외부 연동·데이터 저장소가 바뀜 | 바뀐 부분만 반영 (`/dev-studio:architecture`) |
| 설계·결정 문서 | 결정이 커서 작업일지 한 항목으로 부족함 | `docs/` 아래 마크다운. 파일 메뉴에서 바로 보인다 |

## Studio 에서 쓸 때
- **사용자에게 터미널 출력을 복사하게 하지 않는다.** Claude Code는 긴 줄을 화면 폭에 맞춰 실제 줄바꿈과 공백으로 끊어 그리므로,
  복사한 코드·설정·명령은 깨진다.
  - 파일 생성·수정은 Claude가 직접 하고 실행 결과로 확인한다.
  - 사용자가 직접 입력해야 하는 명령은 이슈 `guide`에 쓴다 (Studio "내 차례"에서는 복사·Shell 전송이 깨지지 않는다).
  - 대화의 내용을 꼭 가져가야 하면 `/copy`(마지막 응답을 원문 그대로 클립보드로)를 안내한다.
