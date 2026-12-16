# 완북 (`wanbook/`)

다 푼 문제집을 차곡차곡 책기둥으로 쌓는 아이들 기록 웹앱.

- 주소: `https://scalaria1225.github.io/family-dashboard/wanbook/#family=d1dac21adb385994ca103e30dd4e4d05bcbcbab46deef536`
- 가족키가 없거나 다르면 "가족용 링크를 확인해 주세요"로 열리지 않습니다.
- `noindex, nofollow, noarchive` — 검색에 노출되지 않습니다.

## 화면

- **탱탱(Tintin) 그림과 노란 바탕**: 첨부 그림(`assets/tintin-reading.jpg`)의 노란 배경(#F5CE80)에 맞춰 바탕을 `#F4CE80` 계열로 맞췄습니다.
  그림 속 빨간 안락의자 `#C83E2B`, 초록 책 `#2E6F40`, 하늘색 셔츠 `#79B4D9`, 잉크 블랙 `#1D1B18`을 그대로 팔레트로 씁니다.
- **선·테두리 최소화**: 굵은 테두리·카드 박스·구분선 없이 글자 크기·굵기·여백·부드러운 색면만으로 구분합니다.
  아이 탭(예현/예서)과 찾기 방법 탭은 진한 잉크(선택)·옅은 톤(비선택)과 작은 빨간 점으로 표시합니다.
- **아이 구분**: 상단 `예현` / `예서` 탭. 마지막으로 고른 아이는 기기에 기억됩니다.
- **문제집 올리기**: ① 제목으로 찾기(알라딘, `r.jina.ai` 원문 HTML 경유) ② 바코드 카메라 스캔(ZXing, ISBN 직접 입력 포함) ③ 제목만 직접 쓰기.
  시작한 날 · 끝낸 날(기본값 오늘)을 넣어 기록합니다.
- **책기둥**: 다 푼 문제집이 아래에서 위로 쌓입니다. 책등에는 제목과 완료일(`12.16`). 색은 레드/그린/스카이/머스터드/크림/네이비 순환.
  책등을 누르면 표지·제목·출판사·기간·걸린 일수가 열리고 고치기/지우기가 됩니다.
- **이미지로 남기기**: 1080px 폭 PNG(아이 이름 + `완북` + `총 N권` + 책기둥)를 만들어 미리보기·저장·공유합니다.
  아이폰에서는 이미지를 길게 눌러 사진첩에 저장할 수 있고, `navigator.share`가 되면 공유 시트로도 보냅니다.
- **홈 화면 추가(PWA)**: `manifest.webmanifest`, `apple-mobile-web-app-*` 메타, `apple-touch-icon.png`(180px)·192/512 아이콘.

## 저장

- 이 기기: `localStorage` `wanbook:v1`
- 가족 공용: Supabase `family_state` 테이블의 **`wanbook_records`** 행
  (`data = { _rev, app:'wanbook', updatedAt, records:[...] }`)
- 항목 id별 `updatedAt` 최신 우선으로 합치고, 삭제는 `deleted: true` tombstone으로 남겨 다른 기기에서도 되살아나지 않습니다.
- `reading_shelf`, `reading_wishlist` 등 다른 행은 읽지도 쓰지도 않습니다.

## 파일

| 파일 | 설명 |
|---|---|
| `index.html` | 화면 구조 |
| `style.css` | 땡땡 팔레트·테두리 없는 스타일·반응형 |
| `app.js` | 기록·동기화·알라딘 검색·바코드 스캔·PNG 생성 |
| `vendor/zxing.min.js` | `@zxing/library` 0.21.3 (바코드 카메라) |
| `assets/tintin-reading.jpg` | 사용자 첨부 그림 (가장자리를 바탕색에 부드럽게 이어 붙임) |
| `manifest.webmanifest`, `icon-*.png`, `apple-touch-icon.png`, `favicon-32.png` | 홈 화면 추가·아이콘 |
