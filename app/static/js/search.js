
document.addEventListener("DOMContentLoaded", () => {
    const searchInput = document.getElementById("memo-search-input");
    const searchButton = document.getElementById("memo-search-btn");
    const resultsContainer = document.getElementById("memo-search-results");
    const viewer = document.getElementById("pdf-viewer");

    if (!searchInput || !searchButton || !resultsContainer || !viewer) return;

    const documentId = viewer.dataset.documentId;

    async function searchMemos() {
        const keyword = searchInput.value.trim();

        if (!keyword) {
            alert("검색어를 입력해 주세요.");
            return;
        }

        resultsContainer.textContent = "검색 중...";

        try {
            const response = await fetch(
                `/api/memos/search?q=${encodeURIComponent(keyword)}&document_id=${documentId}`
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
    const targetPage = viewer.querySelectorAll(".page-row")[pageNumber - 1];

    if (!targetPage) {
        alert(`${pageNumber}페이지를 찾을 수 없습니다.`);
        return;
    }

    targetPage.scrollIntoView({
        behavior: "smooth",
        block: "center"
    });
});

                resultsContainer.appendChild(button);
            });

        } catch (error) {
            console.error(error);
            resultsContainer.textContent = "검색 중 오류가 발생했습니다.";
        }
    }

    searchButton.addEventListener("click", searchMemos);

    searchInput.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            searchMemos();
        }
    });
});
