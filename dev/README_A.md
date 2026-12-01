# Phase 2~3 통합 및 P3 테스트 기록

## 1. 작업 및 병합 요약
- **브랜치:** `feat/phase2-prep`
- **통합 내역:**
  - `origin/feature/document`, `origin/feature/memo`, `origin/feature/c-viewer` 병합 완료
  - `app/main.py` 내 `user`, `document`, `category`, `memo` 모델 및 라우터 통합
  - `app/templates/dashboard.html` 업로드·목록 API(`POST /api/documents`, `GET /api/documents`) 및 새 스키마 연동
  - MySQL `documents` 테이블 스키마 갱신 후 전체 테이블 정상 생성 확인

---

## 2. P3 전체 흐름 통합 테스트 시나리오 및 결과

- **테스트 환경:** FastAPI (`uvicorn app.main:app --reload`, `http://127.0.0.1:8000`) + MySQL

| 구분 | 테스트 시나리오 | 확인 항목 | 결과 |
| :--- | :--- | :--- | :---: |
| **1. 인증 및 테마 설정** | 로그인 후 `/dashboard` 진입 및 테마 변경 | 다크/라이트모드 토글 시 즉시 반영, `PATCH /api/users/me/settings` 호출 및 새로고침 후 테마 유지 | **PASS** |
| **2. PDF 업로드 및 조회** | 대시보드에서 PDF 파일 업로드 및 문서 목록 확인 | `POST /api/documents` 업로드 성공, `GET /api/documents` 목록 카드(제목·페이지 수·등록일) 렌더링 | **PASS** |
| **3. 뷰어 및 메모 연동** | 문서 카드 `열기` 클릭 후 워크스페이스 진입 | `/workspace/{id}` 이동, PDF 뷰어(`GET /api/documents/{id}/file`) 표시, 메모 작성·조회 및 새로고침 유지 | **PASS** |