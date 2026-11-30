// 담당 D: 메모 (md 6-4, dev/README_C.md의 B안 약속)
// 입력: window 이벤트 'pudin:pagesready' {documentId, totalPages}, PudinViewer.getCurrentPage()
// 출력: 각 .memo-slot[data-page][data-side] 안의 .memo-card
// viewer.js보다 먼저 로드해야 pagesready를 놓치지 않는다.
(function () {
  'use strict';

  var SAVE_DELAY = 1000;  // 입력을 멈추고 이 시간이 지나면 자동 저장 (ms)

  // 선택지는 app/schemas/memo.py와 같아야 한다
  var COLORS = [
    { key: 'yellow', label: '노랑' },
    { key: 'mint', label: '민트' },
    { key: 'pink', label: '분홍' },
    { key: 'sky', label: '하늘' },
    { key: 'white', label: '흰색' }
  ];
  var FONTS = [
    { key: '', label: '기본 글씨체' },
    { key: 'sans', label: '고딕' },
    { key: 'serif', label: '명조' },
    { key: 'mono', label: '고정폭' }
  ];
  var SIZES = [12, 14, 16, 18, 20, 24];
  var DEFAULT_SIZE = 14;

  var documentId = null;
  var cards = new Map();  // memo id → { memo, el, body, status, timer, saving, dirty }

  // ── 서버 통신 ──────────────────────────────────────────
  function api(method, url, body) {
    var opt = { method: method, headers: {}, credentials: 'same-origin' };
    if (body !== undefined) {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(body);
    }
    return fetch(url, opt).then(function (res) {
      if (res.status === 204) return null;
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error((data && typeof data.detail === 'string') ? data.detail : '요청 실패 (' + res.status + ')');
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }

  // ── 화면 ───────────────────────────────────────────────
  function h(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function formatTime(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    function p(n) { return n < 10 ? '0' + n : '' + n; }
    return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function getSlot(page, side) {
    return document.querySelector('.memo-slot[data-page="' + page + '"][data-side="' + side + '"]');
  }

  // 슬롯마다 맨 아래에 [+] 버튼
  function addSlotButtons() {
    document.querySelectorAll('.memo-slot').forEach(function (slot) {
      if (slot.querySelector('.memo-slot-add')) return;
      var btn = h('button', 'memo-slot-add', '+ 메모');
      btn.type = 'button';
      btn.title = slot.dataset.page + '페이지 ' + (slot.dataset.side === 'left' ? '왼쪽' : '오른쪽') + '에 메모 추가';
      btn.addEventListener('click', function () {
        createMemo(Number(slot.dataset.page), slot.dataset.side);
      });
      slot.appendChild(btn);
    });
  }

  function applyStyle(c) {
    var m = c.memo;
    COLORS.forEach(function (col) { c.el.classList.toggle('memo-' + col.key, m.bg_color === col.key); });
    c.el.dataset.font = m.font_family || '';
    c.body.style.fontSize = (m.font_size || DEFAULT_SIZE) + 'px';
    c.time.textContent = formatTime(m.updated_at);
    c.colorBtns.forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.color === m.bg_color)); });
    c.fontSel.value = m.font_family || '';
    c.sizeSel.value = String(m.font_size || DEFAULT_SIZE);
  }

  function setStatus(c, text, isError) {
    c.status.textContent = text;
    c.status.classList.toggle('is-error', !!isError);
  }

  function renderCard(memo) {
    var card = h('div', 'memo-card');
    card.dataset.memoId = memo.id;

    // 윗줄: 작성일 · 저장 상태 · 삭제
    var head = h('div', 'memo-head');
    var time = h('span', 'memo-time');
    var status = h('span', 'memo-status');
    var del = h('button', 'memo-icon-btn memo-delete', '삭제');
    del.type = 'button';
    head.append(time, status, del);

    // 본문: 바로 편집 (contenteditable). content는 서버가 허용 태그만 남긴 HTML
    var body = h('div', 'memo-body');
    body.contentEditable = 'true';
    body.setAttribute('role', 'textbox');
    body.setAttribute('aria-multiline', 'true');
    body.dataset.placeholder = '메모를 입력하세요';
    body.innerHTML = memo.content;

    // 서식 줄: 카드를 편집할 때만 보인다 (memo.css의 :focus-within)
    var tools = h('div', 'memo-tools');
    var colorBox = h('div', 'memo-colors');
    var colorBtns = COLORS.map(function (col) {
      var b = h('button', 'memo-color-dot memo-' + col.key);
      b.type = 'button';
      b.dataset.color = col.key;
      b.title = col.label;
      b.setAttribute('aria-label', col.label);
      colorBox.appendChild(b);
      return b;
    });
    var fontSel = h('select', 'memo-select memo-font');
    fontSel.title = '글씨체';
    FONTS.forEach(function (f) { var o = h('option', null, f.label); o.value = f.key; fontSel.appendChild(o); });
    var sizeSel = h('select', 'memo-select memo-size');
    sizeSel.title = '글씨 크기';
    SIZES.forEach(function (s) { var o = h('option', null, s + 'px'); o.value = String(s); sizeSel.appendChild(o); });
    var mark = h('button', 'memo-icon-btn memo-mark-btn', '형광펜');
    mark.type = 'button';
    mark.title = '글자를 선택하고 누르면 형광펜, 형광펜 위에서 누르면 지움';
    tools.append(colorBox, fontSel, sizeSel, mark);

    card.append(head, body, tools);

    var c = { memo: memo, el: card, body: body, time: time, status: status,
              colorBtns: colorBtns, fontSel: fontSel, sizeSel: sizeSel,
              timer: null, saving: null, dirty: false };
    cards.set(memo.id, c);
    applyStyle(c);

    body.addEventListener('input', function () { scheduleSave(c); });
    body.addEventListener('blur', function () { flushSave(c); });
    body.addEventListener('paste', function (e) {
      // 붙여넣기는 글자만 (다른 사이트의 서식·이미지 방지)
      e.preventDefault();
      var text = (e.clipboardData || window.clipboardData).getData('text/plain');
      document.execCommand('insertText', false, text);
    });
    del.addEventListener('click', function () { deleteMemo(c); });
    colorBtns.forEach(function (b) {
      b.addEventListener('click', function () { updateStyle(c, { bg_color: b.dataset.color }); });
    });
    fontSel.addEventListener('change', function () { updateStyle(c, { font_family: fontSel.value || null }); });
    sizeSel.addEventListener('change', function () { updateStyle(c, { font_size: Number(sizeSel.value) }); });
    // mousedown에서 막아야 본문의 글자 선택이 풀리지 않는다
    mark.addEventListener('mousedown', function (e) { e.preventDefault(); });
    mark.addEventListener('click', function () { toggleHighlight(c); });

    return card;
  }

  function placeCard(card, memo) {
    var slot = getSlot(memo.page_no, memo.side);
    if (!slot) return false;
    var addBtn = slot.querySelector('.memo-slot-add');
    slot.insertBefore(card, addBtn);
    return true;
  }

  // ── 형광펜 ─────────────────────────────────────────────
  function closestMark(node, body) {
    while (node && node !== body) {
      if (node.nodeType === 1 && node.tagName === 'MARK') return node;
      node = node.parentNode;
    }
    return null;
  }

  function unwrap(el) {
    var parent = el.parentNode;
    while (el.firstChild) parent.insertBefore(el.firstChild, el);
    parent.removeChild(el);
  }

  function toggleHighlight(c) {
    var sel = window.getSelection();
    if (!sel.rangeCount) return;
    var range = sel.getRangeAt(0);
    if (!c.body.contains(range.commonAncestorContainer)) return;

    // 형광펜 안에 커서/선택이 있으면 그 형광펜을 지운다
    var existing = closestMark(range.commonAncestorContainer, c.body);
    if (existing) {
      unwrap(existing);
    } else {
      if (range.collapsed) return;
      var frag = range.extractContents();
      // 선택 안에 있던 형광펜은 풀고 하나로 합친다
      frag.querySelectorAll('mark').forEach(unwrap);
      var mark = document.createElement('mark');
      mark.appendChild(frag);
      range.insertNode(mark);
      sel.removeAllRanges();
      var r = document.createRange();
      r.selectNodeContents(mark);
      sel.addRange(r);
    }
    c.body.normalize();
    scheduleSave(c);
  }

  // ── 저장 ───────────────────────────────────────────────
  function scheduleSave(c) {
    c.dirty = true;
    setStatus(c, '입력 중…');
    clearTimeout(c.timer);
    c.timer = setTimeout(function () { flushSave(c); }, SAVE_DELAY);
  }

  // 한 메모에 저장 요청은 하나씩만 보낸다. 보내는 중에 또 바뀌면 끝난 뒤 다시 보낸다.
  function flushSave(c) {
    clearTimeout(c.timer);
    c.timer = null;
    if (!c.dirty || !cards.has(c.memo.id)) return c.saving || Promise.resolve();
    if (c.saving) {
      return c.saving.then(function () { return flushSave(c); });
    }
    c.dirty = false;
    setStatus(c, '저장 중…');
    c.saving = api('PATCH', '/api/memos/' + c.memo.id, { content: c.body.innerHTML })
      .then(function (memo) {
        c.memo.content = memo.content;
        c.memo.updated_at = memo.updated_at;
        c.time.textContent = formatTime(memo.updated_at);
        if (!c.dirty) setStatus(c, '저장됨');
      })
      .catch(function (err) {
        c.dirty = true;  // 다음 입력이나 포커스 해제 때 다시 시도
        setStatus(c, '저장 실패: ' + err.message, true);
      })
      .then(function () { c.saving = null; });
    return c.saving;
  }

  function updateStyle(c, patch) {
    // 화면에 먼저 반영하고, 서버 응답으로 맞춘다
    Object.assign(c.memo, patch);
    applyStyle(c);
    setStatus(c, '저장 중…');
    api('PATCH', '/api/memos/' + c.memo.id, patch)
      .then(function (memo) {
        c.memo.updated_at = memo.updated_at;
        ['bg_color', 'font_family', 'font_size'].forEach(function (k) { c.memo[k] = memo[k]; });
        applyStyle(c);
        if (!c.dirty) setStatus(c, '저장됨');
      })
      .catch(function (err) { setStatus(c, '저장 실패: ' + err.message, true); });
  }

  function createMemo(page, side) {
    if (!documentId || !page) return;
    return api('POST', '/api/documents/' + documentId + '/memos', { page_no: page, side: side, content: '' })
      .then(function (memo) {
        var card = renderCard(memo);
        if (placeCard(card, memo)) {
          card.scrollIntoView({ block: 'nearest' });
          cards.get(memo.id).body.focus();
        }
      })
      .catch(function (err) { alert('메모를 추가하지 못했습니다: ' + err.message); });
  }

  function deleteMemo(c) {
    var hasText = c.body.textContent.trim() !== '';
    if (hasText && !confirm('이 메모를 삭제할까요?')) return;
    clearTimeout(c.timer);
    setStatus(c, '삭제 중…');
    api('DELETE', '/api/memos/' + c.memo.id)
      .then(function () {
        cards.delete(c.memo.id);
        c.el.remove();
      })
      .catch(function (err) {
        if (err.status === 404) { cards.delete(c.memo.id); c.el.remove(); return; }
        setStatus(c, '삭제 실패: ' + err.message, true);
      });
  }

  // 페이지를 떠날 때 저장 안 된 내용을 보낸다
  window.addEventListener('pagehide', function () {
    cards.forEach(function (c) {
      if (!c.dirty && !c.timer) return;
      fetch('/api/memos/' + c.memo.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: c.body.innerHTML }),
        credentials: 'same-origin',
        keepalive: true
      });
    });
  });

  // ── 뷰어 연결 ──────────────────────────────────────────
  window.addEventListener('pudin:pagesready', function (e) {
    documentId = e.detail.documentId;
    addSlotButtons();
    api('GET', '/api/documents/' + documentId + '/memos')  // page 없이 = 문서 전체
      .then(function (memos) {
        memos.forEach(function (memo) { placeCard(renderCard(memo), memo); });
      })
      .catch(function (err) { console.error('[memo] 메모를 불러오지 못했습니다:', err); });
  });

  // 헤더의 [+ 메모 추가]: 현재 페이지 오른쪽에 추가
  function bindHeaderButton() {
    var btn = document.getElementById('add-memo-btn');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var page = window.PudinViewer ? window.PudinViewer.getCurrentPage() : 0;
      if (page) createMemo(page, 'right');
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindHeaderButton);
  } else {
    bindHeaderButton();
  }
})();
