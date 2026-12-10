# 문서 뷰어 — HWP · 엑셀 · PDF

휴대폰(아이폰 사파리 · 안드로이드 크롬)과 컴퓨터에서 한글·엑셀·PDF 파일을 바로 열어 보는 웹앱입니다.
**파일은 기기 안에서만 열리고 어디로도 전송되지 않습니다** (모든 파싱이 브라우저에서 이루어짐).

주소: https://scalaria1225.github.io/family-dashboard/doc-viewer/

## 지원 형식

| 형식 | 확장자 | 처리 |
| --- | --- | --- |
| 한글 | `.hwp` (HWP 5.0), `.hwpx` | hwp-convert (HWP → HWPX 변환 후 본문·표·그림 HTML 렌더) |
| 엑셀 | `.xlsx`, `.xls`, `.csv` | SheetJS (시트 탭, 병합 셀, 숫자 서식, 열 너비) |
| PDF | `.pdf` | PDF.js (쪽 넘김, 확대/축소, 글자 선택·복사) |

## 파일 구성

    doc-viewer/
      index.html              화면 뼈대 (상단 툴바 · 첫 화면 · 보기 영역 · PDF 하단 바)
      style.css               모바일 우선 스타일, 인쇄(PDF 저장) 스타일
      app.js                  파일 형식 판별 · 화면 전환 · 글자 크기 · 복사 · 인쇄 · 공유 수신
      view-hwp.js             한글 문서 렌더 + 표 폭 계산
      view-sheet.js           엑셀 문서 렌더 + 시트 탭 + 열 폭 계산
      view-pdf.js             PDF 렌더 + 쪽 이동/확대 + 텍스트 레이어
      sw.js                   서비스 워커 (다른 앱에서 '공유'로 넘어온 파일 받기만 담당)
      manifest.webmanifest    PWA 정보 (홈 화면 추가, share_target)
      icon-180.png 등         홈 화면 아이콘
      vendor/                 외부 라이브러리 (CDN 없이 로컬에서만 불러옴)

## 외부 라이브러리 (vendor/)

- `hwp-convert.browser.mjs` 1.13.0 — MIT, https://github.com/shyang1012/hwp-convert
- `xlsx.full.min.js` 0.18.5 — Apache-2.0, https://sheetjs.com
- `pdf/pdf.min.mjs`, `pdf/pdf.worker.min.mjs`, `pdf/cmaps/`, `pdf/standard_fonts/` — Apache-2.0, pdfjs-dist 4.10.38

## 따로 떼어 쓰기

이 폴더는 다른 파일과 섞이지 않은 독립 폴더입니다. 다른 저장소로 옮길 때는 `doc-viewer/` 폴더를
그대로 새 저장소 루트로 복사하면 됩니다(경로는 모두 상대 경로).

## 고친 뒤 확인하기

- 처음으로 버튼(툴바 왼쪽): 열려 있던 문서를 정리(destroy)하고 첫 화면으로 돌아간다. 파일명·제목·
  본문·오류 화면을 모두 처음 상태로 되돌리고, 열다 만 작업은 `loadToken`으로 버린다.
- 형식 판별: 파일 앞부분 시그니처(PDF `%PDF-`, OLE2 `D0CF11E0`, ZIP `PK`)로 판단하고, 확장자로 보조.
- 표 폭: 글자 폭을 재서 칸 최소 폭을 정하고, 화면에 거의 들어가면 조금 줄여 가로 스크롤을 피함.
- 인쇄: 각 형식의 `@media print` 규칙으로 종이/PDF로 저장할 때 툴바·탭을 숨김.
