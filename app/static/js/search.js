
// 대시보드 검색 결과로 들어온 경우(/workspace/{id}?page=N): 페이지가 준비되면 N쪽으로 이동
window.addEventListener("pudin:pagesready", () => {
    const page = Number(new URLSearchParams(window.location.search).get("page"));
    if (page > 0 && window.PudinViewer) {
        window.PudinViewer.goToPage(page);
    }
});

document.addEventListener("DOMContentLoaded", () => {
    const searchInput = document.getElementById("memo-search-input");
    const searchButton = document.getElementById("memo-search-btn");
    const resultsContainer = document.getElementById("memo-search-results");
    const viewer = document.getElementById("pdf-viewer");

    if (!searchInput || !searchButton || !resultsContainer) return;

    // 워크스페이스: 현재 문서 안에서 검색 / 대시보드(#pdf-viewer 없음): 내 모든 문서에서 검색
    const documentId = viewer ? viewer.dataset.documentId : null;

    async function searchMemos() {
        const keyword = searchInput.value.trim();

        if (!keyword) {
            alert("검색어를 입력해 주세요.");
            return;
        }

        resultsContainer.textContent = "검색 중...";

        try {
            const response = await fetch(
                `/api/memos/search?q=${encodeURIComponent(keyword)}` +
                (documentId ? `&document_id=${documentId}` : "")
            );

            if (!response.ok) {
                throw new Error("검색 요청에 실패했습니다.");
            }

            const data = await response.json();
            resultsContainer.replaceChildren();

            if (!data.results || data.results.length === 0) {
                resultsContainer.textContent = "검색 결과가 없습니다.";
                return;
            }

            data.results.forEach(item => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "memo-search-result";

                const title = document.createElement("strong");
                title.textContent = item.document_title;

                const page = document.createElement("span");
                page.textContent = ` · ${item.page_no}페이지`;

                const content = document.createElement("p");
                content.textContent = item.snippet || item.content || "";

                button.append(title, page, content);

                button.addEventListener("click", () => {
    const pageNumber = Number(item.page_no);

    // 대시보드: 해당 문서의 워크스페이스를 열고 그 페이지로 이동
    if (!viewer) {
        window.location.href =
            `/workspace/${encodeURIComponent(item.document_id)}?page=${pageNumber}`;
        return;
    }
    const targetPage = viewer.querySelectorAll(".page-row")[pageNumber - 1];

    if (!targetPage) {
        alert(`${pageNumber}페이지를 찾을 수 없습니다.`);
        return;
    }

    targetPage.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });

    resultsContainer.replaceChildren();  // 펼침 목록 닫기
});

                resultsContainer.appendChild(button);
            });

        } catch (error) {
            console.error(error);
            resultsContainer.textContent = "검색 중 오류가 발생했습니다.";
        }
    }

    searchButton.addEventListener("click", searchMemos);

    // 워크스페이스: 검색창 바깥을 누르면 펼침 목록 닫기
    if (viewer) {
        document.addEventListener("click", event => {
            if (!event.target.closest("#search-box")) {
                resultsContainer.replaceChildren();
            }
        });
    }

    searchInput.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            searchMemos();
        }
    });
});
