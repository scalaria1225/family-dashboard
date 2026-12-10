# 우리 집 책장 (`reading-shelf/`)

가족 독서 기록 웹앱. 원래 ChatGPT Sites에 있던 앱(`our-reading-shelf-tcddp6.vision2388.chatgpt.site`)의
화면·코드·책 데이터를 그대로 옮겨 GitHub Pages에서 돌아가게 한 것입니다.

- 주소: `https://scalaria1225.github.io/family-dashboard/reading-shelf/#family=<가족키>`
- 가족키(원본과 동일): `d1dac21adb385994ca103e30dd4e4d05bcbcbab46deef536`
  - 키가 없거나 다르면 "가족용 링크를 확인해 주세요"로 열리지 않습니다.
- `noindex, nofollow, noarchive` + `robots.txt`로 검색 노출은 막혀 있습니다.

## 파일

| 파일 | 설명 |
|---|---|
| `index.html` | 화면 구조 (원본과 동일, 경로만 상대경로로 변경) |
| `style.css` | 원본 스타일 그대로 |
| `client.js` | 원본 앱 번들 그대로 (화면·바코드 스캔·상태 관리). 손대지 않음 |
| `shelf-data.js` | 데이터 계층. 원본의 `/api/*` 호출을 가로채 로컬 저장 + Supabase 동기화로 처리 |
| `seed.json` | 2026-12-10 원본에서 뽑은 책 440권(예현 35 · 예서 405) 초기 데이터 |

## 저장·동기화 방식

- `client.js`는 데이터를 `/api/access`, `/api/records`, `/api/records/move`, `/api/books?isbn=`로만
  주고받습니다. `shelf-data.js`가 `window.fetch`를 감싸 이 경로들을 직접 처리합니다(앱 코드 수정 없음).
- 저장: 기기 `localStorage`(`reading-shelf:v1`) + 가족 공용 Supabase
  `family_state` 테이블의 **`reading_shelf` 행**(기존 `main`·`yeseo`·`gallery` 행과 분리된 네임스페이스).
- 병합: 레코드 id별로 `updatedAt`이 최신인 쪽이 이깁니다. 저장할 때 서버 상태를 먼저 받아 합친 뒤
  올리므로 두 기기에서 동시에 기록해도 서로의 기록이 지워지지 않습니다.
- 동기화 시점: 앱을 열 때, 저장/이동 직후, 20초 주기(화면이 보일 때), 탭 포커스·복귀 시.
- 처음 여는 기기도 `seed.json` + 서버 행으로 440권을 그대로 받습니다.

## 책 정보(ISBN) 조회

서버가 없으므로 브라우저에서 조회합니다. 2026-12-11에 한글책 조회가 느리다는 요청으로
아래처럼 바꿨습니다(이전: 알라딘 `r.jina.ai` 마크다운 경유 단계별 시도 → 한글책 7~20초).

1. **이미 책장에 있는 ISBN → 0ms.** `seed.json`+가족 동기화 기록(440권)을 ISBN 색인으로
   만들어 두고, 바코드를 찍은 책이 책장에 있으면 네트워크 요청 없이 바로 채웁니다.
2. **가족 공용 캐시(Supabase `bookCache`)에 있는 ISBN → 0ms.** 한 번 조회한 책은 다시 조회하지 않습니다.
3. **처음 보는 책은 병렬 경쟁.** 아래 세 경로를 동시에 던지고, 제목·지은이·출판사·쪽수가
   갖춰진 결과가 오는 즉시 반환합니다.
   - 알라딘 상품 페이지를 `r.jina.ai` **HTML 모드**(`x-respond-with: html`, 렌더링 생략)로 읽기 — 주 경로.
     마크다운 모드보다 6~8배 빠릅니다(실측 1.5~3.5초).
   - Open Library (영어책에 강함)
   - Google Books (`volumes?q=isbn:`) — 키 없이 호출(할당량이 남아 있을 때)
4. 1.6초가 지나도 확정 결과가 없으면 `r.jina.ai`로 알라딘 **모바일 주소**를 한 번 더, 그리고
   `api.allorigins.win/raw`(알라딘 원문 HTML) 경로를 붙이고, **전체 5.2초**에서 그때까지의 최선 결과로
   마무리합니다(이전에는 실패 시 27초 이상 대기).
5. **한글책 ISBN(97889·97911)은 알라딘 결과를 우선합니다.** Open Library·구글 북스는 국내서를
   영문 음차로 돌려줄 때가 있어(예: 1984 → "World Literature Collection 77") 알라딘이 실패했을 때만 씁니다.
   알라딘에서 ISBN이 일치하지 않는 페이지(없는 ISBN)는 버립니다. 다 실패하면 앱이 원래 하던 대로
   "책 정보를 직접 입력" 폼을 ISBN과 함께 열어 줍니다.
6. 쪽수가 비었거나 제목이 영문으로 캐시된 책은 10분 뒤 조용히 다시 확인해 스스로 고칩니다.

표지는 알라딘/예스24/교보 이미지 주소를 그대로 쓰고(`referrerpolicy=no-referrer`), 깨지면 "표지 없음"으로 표시됩니다.

## 원본과 다른 점

- 없음(화면·동작 동일). 데이터 저장 위치만 ChatGPT 서버 → Supabase 가족 공용 행으로 바뀌었습니다.
