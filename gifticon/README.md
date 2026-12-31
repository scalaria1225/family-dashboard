# 🎟️ 기프티콘함

모바일 우선 개인 기프티콘 보관함 · https://scalaria1225.github.io/family-dashboard/gifticon/

## 핵심 원칙 — 개인정보

- 기프티콘 사진·바코드 번호·사용 내역은 **전부 이 브라우저의 IndexedDB(`gifticon-box`)에만** 저장됩니다. 외부 서버·Supabase로 전송하지 않습니다.
- 이 저장소는 공개 저장소이므로 **실제 기프티콘 사진이나 실제 바코드 번호를 코드·커밋에 절대 넣지 않습니다.** (테스트도 더미 번호만 사용)
- `index.html`에 `noindex, nofollow, noarchive` 메타를 넣어 검색 노출을 막았습니다.

## 기능

- **사진 등록**: 앨범·카메라에서 여러 장 선택 → 클라이언트에서 최대 1400px · JPEG q0.85로 압축 저장.
- **자동 인식(OCR)**: tesseract.js(한국어+영어)를 필요할 때만 CDN에서 불러와 브라우저에서 실행. 바코드 번호(12~16자리)·유효기간(범위면 종료일)·금액·브랜드/상품명·업종을 폼에 미리 채웁니다. CDN/오프라인 실패 시에도 직접 입력으로 그대로 저장됩니다.
- **업종 분류**: 카페·음료 / 베이커리·디저트 / 편의점·마트 / 외식·배달 / 상품권·기타. 칩 필터·검색·정렬(유효기간 임박순 기본 / 최근 등록순 / 금액 큰순).
- **D-Day**: KST 기준. D-0~7 코랄, D-8~14 앰버, D-15+ 회색, 지난 것 `만료`. `사용가능` / `사용완료·만료` 탭.
- **잔액관리형(금액권)**: 총액과 사용 기록을 저장해 남은 금액을 자동 계산(`남은 금액 = 총액 - 사용 합계`). 금액 입력·빠른 칩(+1,000/+5,000/전액)·메모·날짜, 기록 삭제 시 즉시 재계산. 0원이 되면 자동으로 사용완료 처리되고, 기록을 지우면 다시 사용가능으로 돌아옵니다.
- **상세 보기**: 사진 크게 보기(탭 확대/축소), 큰 바코드 숫자와 `번호 복사`, 정가/남은 금액, 사용 완료 전환, 정보 수정, 삭제(자체 확인 대화상자).
- **백업·복원**: JSON 내보내기(사진 포함/상품 정보만 선택), 불러오기(합치기/덮어쓰기). 기기 이동용.

## 파일

| 파일 | 역할 |
| --- | --- |
| `index.html` | 화면 뼈대(목록·등록/수정 시트·상세 시트·백업 시트·대화상자·라이트박스) |
| `style.css` | 웜 오프화이트 `#f7f6f2` + 화이트 카드, 최소한의 선 디자인, 모바일/iPad 대응 |
| `app.js` | IndexedDB, OCR·파싱, 렌더링, 모든 상호작용 |
| `manifest.webmanifest` | 홈 화면 추가용 PWA 매니페스트 |
| `apple-touch-icon.png`, `icon-192.png`, `icon-512.png`, `favicon-32.png` | 앱 아이콘 |

## 저장소 스키마 (IndexedDB `gifticon-box`, v1)

- `coupons`: `{ id, brand, product, category, type: 'exchange'|'balance', barcode, expiry: 'YYYY-MM-DD'|'', faceValue, initialAmount, usages: [{ id, amount, date, memo, createdAt }], status: 'active'|'used', autoUsed, usedAt, memo, imageId, createdAt, updatedAt }`
- `images`: `{ id, dataUrl }` (JPEG data URL)
