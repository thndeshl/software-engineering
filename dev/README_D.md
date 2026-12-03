# 담당 D (메모) 작업 메모

기준 문서: `pudin_dev_plan_draft.md` (6-2 memos, 6-3 API, 6-4 연결 규칙, 7장 담당 D), `dev/README_C.md`(B안 약속)

## memos 테이블 (`app/models/memo.py`)

| 컬럼 | 타입 | 설명 |
|---|---|---|
| `id` | INT PK | |
| `document_id` | INT FK → `documents.id` **ON DELETE CASCADE** | 문서를 지우면 메모도 DB에서 함께 지워짐 |
| `user_id` | INT FK → `users.id` ON DELETE CASCADE | |
| `page_no` | INT | 1부터 |
| `side` | VARCHAR(5) | `left` / `right` |
| `sort_order` | INT | 같은 페이지·쪽 안의 순서 (0부터, 새 메모는 맨 아래) |
| `content` | TEXT | 서식 포함 HTML. 서버가 허용 태그(`mark` `b` `strong` `i` `em` `u` `br` `div` `p`)만 속성 없이 남김 |
| `content_text` | TEXT | 서식 뺀 글자. **검색은 이 칸으로** (서버가 `content`에서 만듦) |
| `bg_color` | VARCHAR(20) | `yellow` `mint` `pink` `sky` `white` |
| `font_family` | VARCHAR(50) NULL | `sans` `serif` `mono`, NULL = 기본 |
| `font_size` | INT NULL | 10~32, NULL = 기본(14) |
| `created_at`, `updated_at` | DATETIME | `updated_at`은 카드의 작성일 표시 |

인덱스: `(document_id, page_no)`

### B(문서 삭제·메모 검색)에게

- 문서 삭제: CASCADE로 메모가 함께 지워집니다. 명시적으로 지우려면 문서 삭제 전에 `db.query(Memo).filter(Memo.document_id == id).delete()`.
- 메모 검색: `Memo.user_id == current_user.id` 조건 + `Memo.content_text.like(f"%{q}%")`. 결과의 `page_no`로 `PudinViewer.goToPage()`.
- D는 `GET /api/memos/{id}`를 만들지 않으므로 `GET /api/memos/search`와 겹치지 않습니다.

## API (`app/routers/memos.py`)

| 메서드 | 주소 | 설명 |
|---|---|---|
| GET | `/api/documents/{id}/memos?page=` | `page` 선택. 없으면 문서 전체. 정렬: page_no → left/right → sort_order |
| POST | `/api/documents/{id}/memos` | `{page_no, side?, content?, bg_color?, font_family?, font_size?}` → 201 |
| PATCH | `/api/memos/{memo_id}` | 보낸 칸만 수정 |
| DELETE | `/api/memos/{memo_id}` | 204 |
| PUT | `/api/documents/{id}/memos/order` | 드래그 이동: `{page_no, side, memo_ids}` = 옮긴 뒤 그 칸의 메모 id를 위에서부터 순서대로 |
| POST | `/api/memo-images` | 메모 이미지 업로드(form `file`, PNG/JPG/GIF/WEBP, 5MB) → `{url}` |
| GET | `/api/memo-images/{name}` | 본인 이미지만. 파일은 `uploads/memo_images/` |

- 로그인(`access_token` 쿠키) 필요, 없으면 401. 남의 문서·메모는 404 (B와 같은 방식).
- `page_no`가 문서 페이지 수를 넘으면 400, 형식이 틀리면 422.

## 화면 (`app/static/js/memo.js`, `app/static/css/memo.css`)

- `pudin:pagesready` 때 문서 전체 메모를 불러 `.memo-slot[data-page][data-side]`에 `.memo-card .memo-{색}` 카드로 넣습니다.
- 추가: 슬롯에 마우스를 올리면 보이는 `+ 메모`, 단축키 `Alt + M`은 현재 페이지(`PudinViewer.getCurrentPage()`)에 마지막으로 작업(생성·입력·이동)한 메모의 쪽(처음엔 오른쪽, localStorage `pudin_memo_side`).
- 이동: 카드 윗줄(삭제 버튼 제외)을 끌어 좌우·위아래·다른 페이지로 옮깁니다.
- 본문이 200px를 넘으면 접고 `더보기`/`접기` (편집 중에는 전부 보임). 작성일은 카드 아래에 작게, 도구줄 `날짜 숨기기`로 감춤(localStorage `pudin_memo_date`).
- 수정: 카드 본문을 바로 편집, 입력을 멈추고 1초 뒤 자동 저장(칸을 벗어날 때, 페이지를 떠날 때도 저장).
- 카드를 편집하는 동안 색상·글씨체·크기·형광펜·이미지 줄이 보입니다. 형광펜은 글자를 드래그한 뒤 색(5종)을 누르면 그 글자만 칠하고(`<mark class="hl-색">`, 글자 조각마다 따로 감쌈), `지우기`로 지웁니다. 칠한 뒤 이어서 치는 글자는 형광펜 밖에 써집니다.
- 이미지는 `이미지` 버튼이나 Ctrl+V로 넣습니다. 글자 붙여넣기는 서식 없이 들어갑니다.
