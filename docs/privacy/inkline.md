# Inkline 펜·형광펜 개인정보처리방침

시행일: 2026-12-15

Inkline 펜·형광펜(이하 "확장")은 사용자의 개인정보를 수집하지 않습니다.

## 저장하는 정보

확장은 다음 두 가지만 사용자 브라우저 안에 저장합니다.

- 마지막으로 고른 도구(펜·형광펜·지우개·도형·텍스트), 색(직접 고른 색 포함), 크기 (`chrome.storage.local`)
- 사용자가 캡처 버튼으로 직접 찍은 화면 이미지 최근 10장과 찍은 시각 (확장 전용 저장소 IndexedDB, 캡처 기록). 웹 페이지는 이 저장소를 읽을 수 없고, 한 장씩 지우거나 도구 막대의 "기록 지우기"로 언제든 모두 지울 수 있습니다

이 정보는 사용자의 기기를 떠나지 않으며 개발자를 포함한 누구에게도 전송되지 않습니다. 확장을 삭제하면 함께 지워집니다.

## 페이지 접근

확장은 사용자가 단축키나 툴바 아이콘을 누른 탭에만 들어가며(activeTab), 그 페이지 위에 그리기 도구를 띄웁니다. 사용자가 캡처 버튼을 눌러 영역을 고를 때 그 탭의 보이는 화면을 찍어(위 캡처 기록) 클립보드에 복사합니다. 또 사용자가 다른 사이트에서 불러온 이미지·동영상 위에 형광펜을 그을 때는, 바탕이 밝은지 어두운지 보아 형광펜 색을 정하려고 보이는 화면을 찍어 곧바로 밝기만 남긴 작은 격자로 줄이고 원본은 버립니다. 이 격자는 그 획의 색을 정하는 데만 잠깐 쓰고 버리며, 저장하거나 보내지 않습니다. 그 밖에는 페이지 내용을 읽어 저장하거나 보내지 않습니다. 사용자가 그은 선은 저장되지 않으며 페이지를 새로 고치면 사라집니다.

## 제3자 제공·분석 도구

확장에는 분석, 광고, 추적 도구가 없습니다. 어떤 정보도 판매하거나 제3자에게 제공하지 않습니다.

## 문의

https://github.com/joelweon/chrome-extension/issues

---

# Inkline Pen & Highlighter Privacy Policy

Effective date: 2026-12-15

Inkline Pen & Highlighter ("the extension") does not collect any personal information.

## What is stored

The extension stores only the following, inside the user's browser:

- The last tool (pen, highlighter, eraser, shapes, text), colors (including a custom color the user picked) and sizes the user chose (`chrome.storage.local`)
- The 10 most recent screen images the user took with the capture button, with the time they were taken (the extension's own IndexedDB storage, capture history). Web pages cannot read this storage, and the user can delete images one by one or all at any time with "Clear history" on the toolbar

This information never leaves the user's device and is not sent to anyone, including the developer. Removing the extension deletes it.

## Page access

The extension runs only on the tab where the user pressed the shortcut or clicked the toolbar icon (activeTab), and shows its drawing tools on that page. When the user selects an area with the capture button, it takes an image of the visible part of that tab (stored in the capture history above) and copies it to the clipboard. When the user draws a highlighter mark over an image or video loaded from another site, it also takes an image of the visible part of the tab and immediately reduces it to a small grid of brightness values, discarding the original, so the highlighter suits a light or dark background; the grid is used only briefly for that mark and is never stored or sent. Otherwise it does not read, store or send page content. Lines the user draws are not saved and disappear when the page is reloaded.

## Third parties and analytics

The extension contains no analytics, advertising or tracking tools. No information is sold or shared with third parties.

## Contact

https://github.com/joelweon/chrome-extension/issues
