
document.addEventListener("DOMContentLoaded", () => {
  const docList = document.getElementById("doc-list");
  const uploadBtn = document.getElementById("upload-pdf-btn");
  const fileInput = document.getElementById("pdf-file-input");
  const message = document.getElementById("dashboard-message");

  const categoryList = document.getElementById("category-list");
  const categoryInput = document.getElementById("category-name-input");
  const addCategoryBtn = document.getElementById("add-category-btn");

  let documents = [];
  let categories = [];
  let selectedCategoryId = "all";

  // PDF 제목 검색: 입력하는 대로 현재 카테고리 안에서 거른다
  const titleSearch = document.getElementById("doc-title-search");
  if (titleSearch) titleSearch.addEventListener("input", () => renderDocuments());

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.style.color = isError ? "#c0392b" : "#6b8e23";
  }

  function formatDate(dateString) {
    if (!dateString) return "";

    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return "";

    return date.toLocaleDateString("ko-KR");
  }

  async function fetchJSON(url, options = {}) {
    const response = await fetch(url, options);

    if (response.status === 401) {
      window.location.href = "/login";
      throw new Error("로그인이 필요합니다.");
    }

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.detail || "요청 처리에 실패했습니다.");
    }

    return result;
  }

  // 카테고리 목록 조회
  async function loadCategories() {
    const data = await fetchJSON("/api/categories");
    categories = data.categories || [];
    renderCategories();
  }

  // 카테고리 사이드바 표시
  function renderCategories() {
    categoryList.replaceChildren();

    const allItem = document.createElement("li");
    const allButton = document.createElement("button");

    allButton.type = "button";
    allButton.className =
      "filter-btn" + (selectedCategoryId === "all" ? " active" : "");
    allButton.textContent = "전체 문서";

    allButton.addEventListener("click", () => {
      selectedCategoryId = "all";
      renderCategories();
      renderDocuments();
    });

    allItem.appendChild(allButton);
    categoryList.appendChild(allItem);

    categories.forEach((category) => {
      const item = document.createElement("li");
      const row = document.createElement("div");
      row.className = "category-item";

      const button = document.createElement("button");
      button.type = "button";
      button.className =
        "filter-btn" +
        (String(selectedCategoryId) === String(category.id) ? " active" : "");
      button.textContent = category.name;

      button.addEventListener("click", () => {
        selectedCategoryId = category.id;
        renderCategories();
        renderDocuments();
      });

      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "category-delete-btn";
      deleteButton.textContent = "×";
      deleteButton.title = "카테고리 삭제";

      deleteButton.addEventListener("click", async () => {
        const confirmed = confirm(
          `"${category.name}" 카테고리를 삭제할까?\n이 카테고리에 속한 문서는 미분류 상태가 돼.`
        );

        if (!confirmed) return;

        try {
          await fetchJSON(`/api/categories/${category.id}`, {
            method: "DELETE"
          });

          if (String(selectedCategoryId) === String(category.id)) {
            selectedCategoryId = "all";
          }

          showMessage("카테고리가 삭제되었습니다.");
          await loadCategories();
          await loadDocuments();
        } catch (error) {
          showMessage(error.message, true);
        }
      });

      row.append(button, deleteButton);
      item.appendChild(row);
      categoryList.appendChild(item);
    });
  }

  // 카테고리 생성
  addCategoryBtn.addEventListener("click", async () => {
    const name = categoryInput.value.trim();

    if (!name) {
      showMessage("카테고리 이름을 입력해 주세요.", true);
      categoryInput.focus();
      return;
    }

    try {
      addCategoryBtn.disabled = true;

      await fetchJSON("/api/categories", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ name })
      });

      categoryInput.value = "";
      selectedCategoryId = "all";

      showMessage("카테고리가 추가되었습니다.");
      await loadCategories();
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      addCategoryBtn.disabled = false;
    }
  });

  // 문서 목록 조회
  async function loadDocuments() {
    docList.replaceChildren();

    const loading = document.createElement("p");
    loading.textContent = "문서 목록을 불러오는 중입니다.";
    docList.appendChild(loading);

    try {
      const data = await fetchJSON("/api/documents");
      documents = data.documents || [];
      renderDocuments();
    } catch (error) {
      docList.replaceChildren();

      const errorText = document.createElement("p");
      errorText.textContent = error.message;
      docList.appendChild(errorText);
    }
  }

  // 문서 카테고리 변경
  async function updateDocumentCategory(documentId, categoryId, select) {
    try {
      select.disabled = true;

      await fetchJSON(`/api/documents/${documentId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          category_id: categoryId === "" ? null : Number(categoryId)
        })
      });

      showMessage("문서 분류가 변경되었습니다.");
      await loadDocuments();
    } catch (error) {
      showMessage(error.message, true);
      await loadDocuments();
    }
  }

  // 문서 카드 표시
  function renderDocuments() {
    docList.replaceChildren();

    const keyword = titleSearch ? titleSearch.value.trim().toLowerCase() : "";
    const filteredDocuments = documents.filter(
      (doc) =>
        (selectedCategoryId === "all" ||
          String(doc.category_id) === String(selectedCategoryId)) &&
        (!keyword || doc.title.toLowerCase().includes(keyword))
    );

    if (filteredDocuments.length === 0) {
      const empty = document.createElement("p");
      empty.textContent =
        documents.length === 0
          ? "아직 업로드한 PDF가 없습니다."
          : keyword
          ? "제목에 '" + keyword + "'이(가) 들어간 문서가 없습니다."
          : "이 카테고리에 등록된 문서가 없습니다.";

      docList.appendChild(empty);
      return;
    }

    filteredDocuments.forEach((doc) => {
      const card = document.createElement("article");
      card.className = "doc-card";

      const info = document.createElement("div");

      const badge = document.createElement("span");
      badge.className = "doc-badge";
      badge.textContent = "PDF 문서";

      const title = document.createElement("h2");
      title.className = "doc-title";
      title.textContent = doc.title.toLowerCase().endsWith(".pdf")
        ? doc.title
        : `${doc.title}.pdf`;

      const meta = document.createElement("p");
      meta.className = "doc-meta";
      meta.textContent =
        `${doc.total_pages}페이지 · ${formatDate(doc.uploaded_at)} 업로드`;

      // 문서 카테고리 선택
      const categorySelect = document.createElement("select");
      categorySelect.className = "document-category-select";

      const noCategoryOption = document.createElement("option");
      noCategoryOption.value = "";
      noCategoryOption.textContent = "분류 없음";
      categorySelect.appendChild(noCategoryOption);

      categories.forEach((category) => {
        const option = document.createElement("option");
        option.value = category.id;
        option.textContent = category.name;
        categorySelect.appendChild(option);
      });

      categorySelect.value =
        doc.category_id == null ? "" : String(doc.category_id);

      categorySelect.addEventListener("change", () => {
        updateDocumentCategory(
          doc.id,
          categorySelect.value,
          categorySelect
        );
      });

      const actions = document.createElement("div");
      actions.className = "doc-actions";

      // PDF 열기
      const openLink = document.createElement("a");
      openLink.className = "btn-open";
      openLink.href = `/workspace/${doc.id}`;
      openLink.textContent = "열기";

      // PDF 삭제
      const deleteBtn = document.createElement("button");
      deleteBtn.type = "button";
      deleteBtn.className = "btn-delete";
      deleteBtn.textContent = "삭제";

      deleteBtn.addEventListener("click", async () => {
        const confirmed = confirm(
          `"${doc.title}" 문서를 삭제할까?\n연결된 메모도 함께 삭제돼.`
        );

        if (!confirmed) return;

        try {
          deleteBtn.disabled = true;

          await fetchJSON(`/api/documents/${doc.id}`, {
            method: "DELETE"
          });

          showMessage("문서가 삭제되었습니다.");
          await loadDocuments();
        } catch (error) {
          showMessage(error.message, true);
          deleteBtn.disabled = false;
        }
      });

      info.append(badge, title, meta, categorySelect);
      actions.append(openLink, deleteBtn);
      card.append(info, actions);
      docList.appendChild(card);
    });
  }

  // PDF 업로드 버튼
  uploadBtn.addEventListener("click", () => {
    fileInput.click();
  });

  // PDF 업로드
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];

    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".pdf")) {
      showMessage("PDF 파일만 업로드할 수 있습니다.", true);
      fileInput.value = "";
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    uploadBtn.disabled = true;
    showMessage("PDF를 업로드하고 있습니다.");

    try {
      await fetchJSON("/api/documents", {
        method: "POST",
        body: formData
      });

      showMessage("PDF 업로드가 완료되었습니다.");
      selectedCategoryId = "all";
      renderCategories();
      await loadDocuments();
    } catch (error) {
      showMessage(error.message, true);
    } finally {
      uploadBtn.disabled = false;
      fileInput.value = "";
    }
  });

  // 초기 화면 로딩
  async function initializeDashboard() {
    try {
      await loadCategories();
      await loadDocuments();
    } catch (error) {
      showMessage(error.message, true);
    }
  }

  initializeDashboard();
});