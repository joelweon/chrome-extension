# Dusk 다크 모드 개인정보처리방침

시행일: 2026-12-09

Dusk 다크 모드(이하 "확장")는 사용자의 개인정보를 수집하지 않습니다.

## 저장하는 정보

확장은 아래 설정만 사용자 브라우저 안(`chrome.storage.local`)에 저장합니다. 이 정보는 사용자의 기기를 떠나지 않으며 개발자를 포함한 누구에게도 전송되지 않습니다.

- 다크 모드를 켜거나 끈 사이트의 도메인 이름 (예: `example.com`)
- 사이트별·전체 밝기, 대비, 세피아, 흑백, 적용 방식 설정

확장을 삭제하면 이 정보도 함께 지워집니다.

## 페이지 내용 처리

다크 테마를 입히기 위해 확장은 사용자가 연 페이지의 스타일(CSS)을 브라우저 안에서 읽고 색을 바꿉니다. 페이지가 다른 도메인에서 불러오는 스타일시트는 색을 바꾸기 위해 그 주소에서 쿠키 없이 다시 받아 옵니다. 이 과정에서 읽은 내용은 화면에 색을 입히는 데만 쓰고, 저장하거나 외부로 보내지 않습니다.

## 제3자 제공·분석 도구

확장에는 분석, 광고, 추적 도구가 없습니다. 어떤 정보도 판매하거나 제3자에게 제공하지 않습니다.

## 문의

https://github.com/joelweon/chrome-extension/issues

---

# Dusk Dark Mode Privacy Policy

Effective date: 2026-12-09

Dusk Dark Mode ("the extension") does not collect any personal information.

## What is stored

The extension stores only the following settings, inside the user's browser (`chrome.storage.local`). This information never leaves the user's device and is not sent to anyone, including the developer.

- Domain names of sites where the user turned dark mode on or off (for example, `example.com`)
- Per-site and global brightness, contrast, sepia, grayscale and mode settings

Removing the extension deletes this information.

## How page content is handled

To apply a dark theme, the extension reads the styles (CSS) of the page the user opens, inside the browser, and converts their colors. Stylesheets that the page loads from other domains are fetched again from the same address, without cookies, so their colors can be converted. Anything read this way is used only to color the screen; it is never stored or sent anywhere.

## Third parties and analytics

The extension contains no analytics, advertising or tracking tools. No information is sold or shared with third parties.

## Contact

https://github.com/joelweon/chrome-extension/issues
