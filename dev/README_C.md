# 담당 C (PDF 뷰어) 작업 메모: Phase 1 — 페이지 행 일체형(B안)

기준 문서: `pudin_dev_plan_draft.md` (0-3 안건 11, 3-2, 6-1, 6-3, 6-4, 7장 담당 C)

PDF는 연속 스크롤로 보고, 각 페이지 옆에 그 페이지의 메모 슬롯이 붙어 함께 스크롤됩니다. 이전/다음 버튼은 보조 기능입니다.

## B안 약속 (md 6-1 · 6-4와 반드시 같아야 함)

### 고정 영역 ID

`#toolbar`, `#search-box`, `#pdf-viewer` (`#memo-left`, `#memo-right`는 폐지)

- `#toolbar` 안 맨 앞에 C가 `.viewer-nav`(◀ 이전 · `n / N` · 다음 ▶)를 넣습니다. D의 버튼과 B의 `#search-box`는 그 뒤에 둡니다.
- `#pdf-viewer`는 스크롤 컨테이너입니다. `data-document-id`, `data-pdf-url` 속성에서 문서 ID와 PDF 주소를 읽습니다.

### 페이지 행 (C가 페이지 수만큼 만듦)

```html
<div class="page-row" data-page="n">
  <div class="memo-slot" data-side="left"  data-page="n"></div>   <!-- D가 채움 -->
  <div class="page-canvas-wrap"><canvas></canvas></div>            <!-- C가 채움 -->
  <div class="memo-slot" data-side="right" data-page="n"></div>   <!-- D가 채움 -->
</div>
```

- 행 높이 = 해당 PDF 페이지의 표시 높이. 메모가 넘치면 **슬롯 안에서만** 세로 스크롤합니다.
- `.page-canvas-wrap` 안의 `<canvas>`는 화면 근처일 때만 있습니다. 멀어지면 비워집니다. D는 이 안을 건드리지 않습니다.
- 슬롯은 처음부터 끝까지 그대로 있으므로, D가 넣은 메모는 스크롤해도 지워지지 않습니다.

### 이벤트 (`window`에 `CustomEvent`)

| 이벤트 | detail | 발생 시점 |
|---|---|---|
| `pudin:pagesready` | `{ documentId, totalPages }` | 모든 행과 슬롯을 만든 직후 **1번** |
| `pudin:pagechange` | `{ documentId, page, totalPages }` | 처음 열 때(`pagesready` 바로 뒤), 현재 페이지가 바뀔 때. 같은 페이지면 다시 보내지 않음 |

- 현재 페이지 기준: `#pdf-viewer`의 **세로 중앙선에 걸친 행** (행 사이 틈은 위 행에 포함). 맨 위(scrollTop 0)는 1페이지.
- 리스너는 `viewer.js`보다 **먼저** 등록해야 처음 이벤트를 놓치지 않습니다.

### 함수

- `PudinViewer.goToPage(n)`: 해당 행으로 스크롤합니다. 1~`totalPages` 정수가 아니면 무시하고 `false`, 이동하면 `true`. 호출 직후 `getCurrentPage()`가 `n`을 돌려줍니다.
  - 행 위쪽을 화면 위에 맞추고, 행이 화면 절반보다 낮으면 중앙선에 오도록 가운데로 맞춥니다.
- `PudinViewer.getCurrentPage()`: 현재 페이지 번호 (열기 전이면 `0`).

## 사용 예시

### D (메모)

```js
// viewer.js보다 먼저 로드되는 memo.js
window.addEventListener('pudin:pagesready', async (e) => {
  const { documentId } = e.detail;
  const res = await fetch(`/api/documents/${documentId}/memos`);  // page 없이 = 문서 전체
  for (const m of await res.json()) {
    const slot = document.querySelector(
      `.memo-slot[data-page="${m.page_no}"][data-side="${m.side}"]`);
    if (slot) slot.insertAdjacentHTML('beforeend', `<div class="memo">${m.content}</div>`);
  }
});

// 툴바의 [메모 추가]: 현재 페이지에 추가
const page = PudinViewer.getCurrentPage();
```

### B (검색 결과 클릭)

```js
PudinViewer.goToPage(result.page_no);
```

## 파일

| 경로 | 역할 | md 항목 |
|---|---|---|
| `app/static/js/viewer.js` | 빈 행 생성 → `pagesready`, 근처 페이지만 렌더링, 중앙선 기준 `pagechange`, `PudinViewer`, 툴바 이전/다음 | 6-1, 6-4, 7장 C P1 |
| `app/static/css/workspace.css` | 툴바 + 스크롤 컨테이너, 행 단위 3단 배치, 슬롯 내부 스크롤 | 6-1 그림 |
| `dev/viewer_test.html` | 단독 테스트 페이지. D 흉내(가짜 메모), 이벤트·그려진 페이지 표시, `?autotest=1` 자동 검사 | 7장 C P1 |
| `dev/sample.pdf` | 테스트용 5페이지 PDF | |
| `dev/large.pdf` | 300페이지 PDF (1.2MB) | 7장 C P3 |
| `dev/make_sample_pdf.py` | 위 두 PDF를 만드는 스크립트 (표준 라이브러리만 사용) | |

| `app/templates/workspace.html` | 실제 화면 (`/workspace/{document_id}`, A의 `pages.py`). `base.html`의 `nav`·`content`·`scripts` 블록 사용 | 6-1 |

- `workspace.html`은 A가 처음 만든 화면을 B안 구조로 바꾼 것입니다. 헤더 nav 버튼(내 문서함 · `#add-memo-btn` · `#logout-btn`)과 `auth.js` 로드는 그대로 두었습니다.
- `workspace.css`의 메모 카드 스타일(`.memo-card`, `.memo-yellow`, `.memo-mint`, `.memo-white`, `.memo-time`)은 A 디자인을 유지했습니다. D는 슬롯 안에서 이 클래스를 쓰면 됩니다.
- `.workspace` 높이는 `calc(100vh - 56px - 64px)`입니다 (common.css의 헤더 56px + `.main-container` 위아래 padding). 헤더나 padding이 바뀌면 같이 고칩니다.

## 실행 방법 (Windows 11)

`file://`로 열면 PDF를 불러오지 못하므로 로컬 서버로 엽니다. FastAPI(8000)와 겹치지 않게 8001을 씁니다.

```powershell
cd pudin
python -m http.server 8001
```

- `http://localhost:8001/dev/viewer_test.html?pdf=large.pdf`
- 자동 검사: `http://localhost:8001/dev/viewer_test.html?pdf=large.pdf&autotest=1` → 콘솔(F12 → Console)에 PASS/FAIL (20페이지 이상 PDF 필요)
- PDF 다시 만들기: `python dev/make_sample_pdf.py 300 dev/large.pdf`

콘솔 확인:

```js
PudinViewer.goToPage(10); PudinViewer.getCurrentPage();  // 10
PudinViewer.goToPage(999);                               // false, 무시됨
```

그려진 페이지 번호는 테스트 페이지가 바뀔 때마다 콘솔에 `[test] 그려진 페이지 [...]`로 출력합니다.

## PDF.js

- cdnjs `pdf.js` **3.11.174** (UMD 빌드, `<script>` 한 줄로 `window.pdfjsLib` 생성)
- 버전은 HTML의 `<script src>` 한 곳에만 씁니다. `viewer.js`는 `pdfjsLib.version`을 읽어 같은 버전의 worker 주소를 만듭니다.
- 로드 순서: `pdf.min.js` → `memo.js`(D) → `search.js`(B) → `viewer.js`

## 남은 일

1. **B 스크립트 연결**: `search.js`(B)가 생기면 `workspace.html`의 `scripts` 블록에서 `viewer.js`보다 위에 넣습니다. (`memo.js`는 D가 연결 완료)
2. ~~B `/file` 연결, 401/403 문구~~ → 완료 (아래 "B `/file` 연동 확인").
3. ~~D 메모 UI가 붙은 레이아웃, 다크 테마~~ → 완료 (아래 "D 메모 UI · 다크 테마 확인").
4. **실제 브라우저 창 확인**: 지금까지 헤드리스 Chrome으로만 확인했습니다. Chrome·Edge에서 직접 스크롤해 끊김이 없는지 봅니다.
5. ~~Phase 3 속도 측정~~ → 이미지가 많은 강의자료 흉내 PDF로 완료 (아래 "Phase 3 속도"). 실제 강의자료가 생기면 같은 방법으로 한 번 더 재면 됩니다. `viewer.js`가 `performance.mark('viewer-open-start')`, `performance.mark('viewer-page-rendered', {detail: {page}})`를 남깁니다.

## Phase 3 속도 (2026-12-02, 로컬 FastAPI `/file`, 헤드리스 Chrome 1400×900)

16:9 슬라이드 60쪽, 쪽마다 1600×1000 사진형 JPEG가 들어간 18.5MB PDF(업로드 한도 20MB 근처)를 업로드해 `/workspace/{id}`로 열었습니다. 시간은 페이지 접속부터 1페이지를 다 그릴 때까지입니다.

| 조건 | 1페이지 표시 | 판정 |
|---|---|---|
| 캐시 없음 (3회) | 1257 / 602 / 480 ms | 첫 회만 1초 넘음 (브라우저·서버가 막 켜진 직후) |
| 캐시 있음 (3회) | 524 / 367 / 508 ms | ✅ |

- `/file`은 Range 요청(206)을 지원해서 PDF.js가 필요한 부분(64KB씩)부터 받습니다. 첫 요청은 전체 파일을 계속 받지만, 1페이지는 다 받기 전에 그려집니다.
- 로컬 측정이라 네트워크 지연은 빠져 있습니다. 실제 서버에서는 첫 Range 요청 왕복 시간만큼 늘어납니다.

## 좁은 창 (2026-12-02)

| 창 | 메모 칸 폭 | 페이지 폭 | 가로 넘침 · 툴바 넘침 |
|---|---|---|---|
| 1400×900 | 302px | 634px | 없음 |
| 1024×768 | 208px | 446px | 없음 |
| 800×700 | 152px | 334px | 없음 |

- 800px에서는 가로 슬라이드 글자가 작아집니다. 확대/축소는 범위 밖이라 그대로 둡니다.

## D 메모 UI · 다크 테마 확인 (2026-12-02, `feat/phase2-prep` 기준, 헤드리스 Chrome 1400×900)

| 확인 | 결과 |
|---|---|
| 메모 15개 슬롯 | 행 높이 = 페이지 높이(897px) 유지, 슬롯 안에서만 스크롤 |
| 카드 편집 시 서식 줄 | 슬롯 폭(287px) 안에 들어감, 가로 넘침 없음 |
| 카드 클릭(편집 시작) · 헤더 `+ 메모 추가` | `#pdf-viewer` 스크롤 변화 0px, 현재 페이지 그대로 |
| 다크 테마 | `.workspace`·`#pdf-viewer` 배경을 common.css 다크 톤으로 바꿈. PDF 페이지와 메모 카드는 밝은 그대로 |

- `.memo-time`(카드 날짜)은 `--text-muted`를 쓰면 다크 테마에서 밝은 카드 위에 밝은 글자가 되어 안 보였습니다. 밝은 테마 값(`#795548`)으로 고정했습니다.
- 행이 화면보다 높으면(세로 PDF를 넓은 창에서 볼 때) 슬롯 아래쪽 메모를 보려면 `#pdf-viewer`도 내려야 합니다. B안 구조상 정상입니다.

## B `/file` 연동 확인 (2026-11-30, PR #4를 임시로 합쳐 헤드리스 Chrome으로 확인)

| 상황 | `/file` 응답 | 화면 |
|---|---|---|
| 업로드한 300쪽 PDF 열기 | 200 | `1 / 300`, 1페이지 표시까지 356~539ms (페이지 접속부터, 1초 기준 ✅) |
| 업로드한 5쪽 PDF 열기 | 200 | `1 / 5`, 338ms |
| 없는 문서 (`/workspace/999`) | 404 | 문서를 찾을 수 없습니다. |
| 다른 사용자의 문서 | 404 | 문서를 찾을 수 없습니다. (B의 API는 403 대신 404를 씀) |
| `/file` 요청에 로그인 쿠키 없음 | 401 | 로그인이 필요하거나 권한이 없는 문서입니다. |

- `/file`은 `access_token` 쿠키로 인증합니다. PDF.js는 같은 사이트 요청에 쿠키를 자동으로 보내므로 `viewer.js`는 고칠 것이 없었습니다.

## 페이지 크기가 섞인 PDF (2026-11-30 확인)

세로 A4 사이에 3쪽마다 가로 페이지를 넣은 60쪽 PDF로 확인했습니다.

- **모든 페이지를 같은 폭으로 그립니다.** 처음에는 가로 페이지가 더 넓게 그려져 그 행의 메모 슬롯이 좁아졌습니다(1400px 창에서 314 → 177px). 지금은 페이지마다 폭에 맞춰 배율을 정해 슬롯 폭이 일정합니다.
- **스크롤 튐 없음 (Chrome):** `goToPage` 후 위쪽 행이 그려지며 높이가 바뀌어도 보던 행 위치가 그대로입니다(0px). 브라우저의 스크롤 앵커링 덕분입니다. Safari처럼 앵커링이 없는 브라우저는 확인하지 않았습니다 (`viewer.js`의 `shortcut:` 주석).
- 자동 검사 16항목도 이 PDF로 모두 통과합니다. 같은 PDF는 `make_sample_pdf.py`로 만든 뒤 MediaBox를 바꿔 만들었고, 저장소에는 넣지 않았습니다.

## 열기 실패 시 메시지

| 상황 | 화면 문구 |
|---|---|
| 401 / 403 | 로그인이 필요하거나 권한이 없는 문서입니다. |
| 404 | 문서를 찾을 수 없습니다. |
| PDF가 아닌 파일, 손상된 파일 | PDF 파일이 아니거나 손상된 파일입니다. |
| 암호 PDF | 암호가 걸린 PDF는 열 수 없습니다. |

## 알려진 한계

- 행 높이를 1페이지 비율로 먼저 잡고 그릴 때 실제 높이로 고칩니다. Chrome에서는 튀지 않지만, 스크롤 앵커링이 없는 브라우저(Safari)에서는 그리는 순간 스크롤이 조금 튈 수 있습니다 (`viewer.js`의 `shortcut:` 주석).
- 마지막 페이지도 화면 위로 올릴 수 있도록 맨 아래에 여백(`.viewer-tail`)이 있습니다.
- cdnjs에 연결되어 있어야 PDF.js가 로드됩니다.
- 범위 밖 기능(확대/축소, 키보드 이동, PDF 본문 검색)은 만들지 않았습니다.
