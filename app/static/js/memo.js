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
  // 형광펜 색: app/memo_html.py의 HIGHLIGHT_CLASSES와 같아야 한다
  var HL_COLORS = [
    { key: 'yellow', label: '노랑' },
    { key: 'green', label: '초록' },
    { key: 'pink', label: '분홍' },
    { key: 'sky', label: '하늘' },
    { key: 'orange', label: '주황' }
  ];
  var COLLAPSE_HEIGHT = 200;   // 본문이 이보다 길면 접고 [더보기] (px)
  var MAX_IMAGE_SIZE = 5 * 1024 * 1024;
  var ZWSP = '\u200b';        // 형광펜 밖으로 커서를 빼낼 때 쓰는 보이지 않는 글자 (서버가 저장 때 지움)
  var SIDE_KEY = 'pudin_memo_side';   // 마지막으로 작업한 메모의 쪽 (단축키용)
  var DATE_KEY = 'pudin_memo_date';   // 'hidden'이면 메모 날짜 숨김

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

    // 윗줄: 옮기기 손잡이 · 저장 상태 · 삭제 (작성일은 맨 아래에 작게)
    var head = h('div', 'memo-head');
    head.title = '끌어서 위치·순서 바꾸기';
    var handle = h('span', 'memo-handle', '⠿');
    var status = h('span', 'memo-status');
    var del = h('button', 'memo-icon-btn memo-delete', '삭제');
    del.type = 'button';
    head.append(handle, status, del);
    var more = h('button', 'memo-more', '더보기');
    more.type = 'button';
    var time = h('div', 'memo-time');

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
    // 형광펜: 글자를 드래그해 고른 뒤 색을 누른다
    var hlBox = h('div', 'memo-hl');
    hlBox.appendChild(h('span', 'memo-hl-label', '형광펜'));
    var hlBtns = HL_COLORS.map(function (col) {
      var b = h('button', 'memo-hl-dot hl-' + col.key);
      b.type = 'button';
      b.title = '형광펜 ' + col.label + ' (글자를 드래그한 뒤 누르기)';
      b.setAttribute('aria-label', b.title);
      b.addEventListener('click', function () { applyHighlight(c, col.key); });
      hlBox.appendChild(b);
      return b;
    });
    var hlClear = h('button', 'memo-icon-btn memo-hl-clear', '지우기');
    hlClear.type = 'button';
    hlClear.title = '고른 글자의 형광펜 지우기';
    hlClear.addEventListener('click', function () { applyHighlight(c, null); });
    hlBox.appendChild(hlClear);
    var imgBtn = h('button', 'memo-icon-btn memo-img-btn', '이미지');
    imgBtn.type = 'button';
    imgBtn.title = '이미지 넣기 (Ctrl+V로 붙여넣기도 됨, 5MB까지)';
    var imgInput = h('input');
    imgInput.type = 'file';
    imgInput.accept = 'image/png,image/jpeg,image/gif,image/webp';
    imgInput.hidden = true;
    tools.append(colorBox, fontSel, sizeSel, hlBox, imgBtn, imgInput);

    card.append(head, body, more, time, tools);

    var c = { memo: memo, el: card, body: body, time: time, status: status, more: more,
              colorBtns: colorBtns, fontSel: fontSel, sizeSel: sizeSel,
              timer: null, saving: null, dirty: false, expanded: false, savedRange: null };
    cards.set(memo.id, c);
    applyStyle(c);

    body.addEventListener('input', function () {
      scheduleSave(c);
      updateCollapse(c);
      requestAnimationFrame(function () { keepPage(c.memo.page_no); });
    });
    body.addEventListener('blur', function () { flushSave(c); });
    body.addEventListener('keydown', function (e) {
      // 형광펜 끝에서 글자를 치면 형광펜 밖에 써지게 (한글 입력은 key가 'Process')
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length === 1 || e.key === 'Process' || e.key === 'Enter') escapeMark(c);
    });
    body.addEventListener('paste', function (e) {
      // 이미지는 업로드해서 넣고, 글자는 서식 없이 (다른 사이트의 서식 방지)
      e.preventDefault();
      var cd = e.clipboardData || window.clipboardData;
      var files = Array.prototype.filter.call(cd.files || [], function (f) { return /^image\//.test(f.type); });
      if (files.length) {
        c.savedRange = currentRange(c);
        files.forEach(function (f) { insertImage(c, f); });
        return;
      }
      document.execCommand('insertText', false, cd.getData('text/plain'));
    });
    body.addEventListener('load', function () { updateCollapse(c); }, true);  // 이미지 로드 후 길이 다시 재기
    more.addEventListener('mousedown', function (e) { e.preventDefault(); });
    more.addEventListener('click', function () { c.expanded = !c.expanded; updateCollapse(c); });
    card.addEventListener('focusin', function () { updateCollapse(c); rememberSide(c.memo.side); });
    card.addEventListener('focusout', function () { setTimeout(function () { updateCollapse(c); }, 0); });
    imgBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
    imgBtn.addEventListener('click', function () { c.savedRange = currentRange(c); imgInput.click(); });
    imgInput.addEventListener('change', function () {
      if (imgInput.files[0]) insertImage(c, imgInput.files[0]);
      imgInput.value = '';
    });
    hlBtns.concat(hlClear).forEach(function (b) {
      // mousedown에서 막아야 본문의 글자 선택이 풀리지 않는다
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
    });
    // 드래그: 윗줄(삭제 버튼 제외)을 잡았을 때만 카드를 끌 수 있다 (본문 글자 선택과 겹치지 않게)
    head.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || e.target.closest('.memo-delete')) return;
      card.draggable = true;
      document.addEventListener('mouseup', function () { card.draggable = false; }, { once: true });
    });
    card.addEventListener('dragstart', function (e) { onDragStart(c, e); });
    card.addEventListener('dragend', function () { onDragEnd(); });
    del.addEventListener('click', function () { deleteMemo(c); });
    colorBtns.forEach(function (b) {
      b.addEventListener('click', function () { updateStyle(c, { bg_color: b.dataset.color }); });
    });
    fontSel.addEventListener('change', function () { updateStyle(c, { font_family: fontSel.value || null }); });
    sizeSel.addEventListener('change', function () { updateStyle(c, { font_size: Number(sizeSel.value) }); });

    return card;
  }

  function placeCard(card, memo) {
    var slot = getSlot(memo.page_no, memo.side);
    if (!slot) return false;
    var addBtn = slot.querySelector('.memo-slot-add');
    slot.insertBefore(card, addBtn);
    var c = cards.get(memo.id);
    if (c) updateCollapse(c);
    return true;
  }

  // ── 더보기/접기 ────────────────────────────────────────
  // 편집 중에는 전부 보이고, 편집이 끝나면 길이에 따라 다시 접는다
  function updateCollapse(c) {
    var editing = c.el.contains(document.activeElement);
    var long = c.body.scrollHeight > COLLAPSE_HEIGHT + 24;
    if (!long) c.expanded = false;
    c.el.classList.toggle('is-clamped', long && !c.expanded && !editing);
    c.more.hidden = !long || editing;
    c.more.textContent = c.expanded ? '접기' : '더보기';
  }

  // ── 형광펜 ─────────────────────────────────────────────
  // 글자(text node)마다 따로 <mark>로 감싼다. 줄(div)을 통째로 감싸면
  // 줄바꿈된 글자에서 빈 줄이 생기고 그 줄에 형광펜이 칠해지던 문제가 있었다.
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

  function hasContent(node) {
    return node.textContent.replace(/\u200b/g, '') !== '' ||
      (node.querySelector && !!node.querySelector('img'));
  }

  function currentRange(c) {
    var sel = window.getSelection();
    if (!sel.rangeCount) return null;
    var r = sel.getRangeAt(0);
    return c.body.contains(r.commonAncestorContainer) ? r.cloneRange() : null;
  }

  // 선택 범위에 걸친 글자 조각들 (경계에서 잘라서 돌려준다)
  function selectedTextNodes(range, body) {
    var segs = [];
    var walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    var n;
    while ((n = walker.nextNode())) {
      if (!range.intersectsNode(n)) continue;
      var a = n === range.startContainer ? range.startOffset : 0;
      var b = n === range.endContainer ? range.endOffset : n.length;
      if (a >= b || n.data.slice(a, b).replace(/\u200b/g, '') === '') continue;
      segs.push([n, a, b]);
    }
    return segs.map(function (s) {
      var t = s[0];
      if (s[2] < t.length) t.splitText(s[2]);
      if (s[1] > 0) t = t.splitText(s[1]);
      return t;
    });
  }

  // mark 안에서 t 앞뒤 부분을 같은 색의 다른 mark로 떼어 내, mark에 t만 남긴다
  function isolate(t, m) {
    var r = document.createRange();
    r.setStart(m, 0);
    r.setEndBefore(t);
    var before = r.extractContents();
    if (hasContent(before)) {
      var mb = m.cloneNode(false);
      mb.appendChild(before);
      m.parentNode.insertBefore(mb, m);
    }
    r = document.createRange();
    r.setStartAfter(t);
    r.setEnd(m, m.childNodes.length);
    var after = r.extractContents();
    if (hasContent(after)) {
      var ma = m.cloneNode(false);
      ma.appendChild(after);
      m.parentNode.insertBefore(ma, m.nextSibling);
    }
  }

  // 붙어 있는 같은 색 mark는 합치고, 빈 mark는 지운다
  function tidyMarks(body) {
    body.querySelectorAll('mark').forEach(function (m) {
      if (!m.parentNode) return;
      if (!hasContent(m)) { unwrap(m); return; }
      var next = m.nextSibling;
      while (next && next.nodeType === 1 && next.tagName === 'MARK' && next.className === m.className) {
        while (next.firstChild) m.appendChild(next.firstChild);
        next.parentNode.removeChild(next);
        next = m.nextSibling;
      }
    });
    body.normalize();
  }

  // color: 'yellow' 등 = 칠하기, null = 지우기
  function applyHighlight(c, color) {
    var range = currentRange(c);
    if (!range) return;
    var cls = color ? 'hl-' + color : '';
    var sel = window.getSelection();

    if (range.collapsed) {
      // 커서만 형광펜 위에 있으면 그 형광펜 전체의 색을 바꾸거나 지운다
      var m = closestMark(range.startContainer, c.body);
      if (!m) return;
      if (color) m.className = cls; else unwrap(m);
    } else {
      var nodes = selectedTextNodes(range, c.body);
      if (!nodes.length) return;
      nodes.forEach(function (t) {
        var m = closestMark(t, c.body);
        if (m) {
          isolate(t, m);
          if (color) m.className = cls; else unwrap(m);
        } else if (color) {
          var mk = document.createElement('mark');
          mk.className = cls;
          t.parentNode.insertBefore(mk, t);
          mk.appendChild(t);
        }
      });
      // 칠한 뒤에는 선택을 풀고 커서를 끝에 둔다 (이어서 치는 글자는 escapeMark가 형광펜 밖으로)
      var last = nodes[nodes.length - 1];
      var r = document.createRange();
      r.setStartAfter(last);
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
    }
    tidyMarks(c.body);
    scheduleSave(c);
  }

  // 커서가 형광펜의 맨 끝(또는 맨 앞)에 있으면 형광펜 바깥으로 옮긴다
  function escapeMark(c) {
    var sel = window.getSelection();
    if (!sel.rangeCount || !sel.isCollapsed) return;
    var m = closestMark(sel.anchorNode, c.body);
    if (!m) return;
    var caret = sel.getRangeAt(0);
    var r = document.createRange();
    r.setStart(caret.startContainer, caret.startOffset);
    r.setEnd(m, m.childNodes.length);
    var atEnd = !hasContent(r.cloneContents());
    r = document.createRange();
    r.setStart(m, 0);
    r.setEnd(caret.startContainer, caret.startOffset);
    var atStart = !atEnd && !hasContent(r.cloneContents());
    if (!atEnd && !atStart) return;
    var z = document.createTextNode(ZWSP);
    m.parentNode.insertBefore(z, atEnd ? m.nextSibling : m);
    var nr = document.createRange();
    nr.setStart(z, 1);
    nr.collapse(true);
    sel.removeAllRanges();
    sel.addRange(nr);
  }

  // ── 이미지 ─────────────────────────────────────────────
  function insertImage(c, file) {
    if (file.size > MAX_IMAGE_SIZE) { alert('이미지는 5MB 이하만 넣을 수 있습니다.'); return; }
    var range = c.savedRange;
    setStatus(c, '이미지 올리는 중…');
    var fd = new FormData();
    fd.append('file', file);
    fetch('/api/memo-images', { method: 'POST', body: fd, credentials: 'same-origin' })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error(typeof data.detail === 'string' ? data.detail : '요청 실패 (' + res.status + ')');
          return data;
        });
      })
      .then(function (data) {
        if (!cards.has(c.memo.id)) return;
        var img = document.createElement('img');
        img.src = data.url;
        img.alt = '';
        if (range && c.body.contains(range.commonAncestorContainer)) {
          range.deleteContents();
          range.insertNode(img);
        } else {
          c.body.appendChild(img);
        }
        // 다음 이미지·글자는 이 이미지 뒤에
        var r = document.createRange();
        r.setStartAfter(img);
        r.collapse(true);
        c.savedRange = r;
        scheduleSave(c);
        updateCollapse(c);
      })
      .catch(function (err) { setStatus(c, '이미지 실패: ' + err.message, true); });
  }

  // ── 드래그로 위치·순서 바꾸기 ──────────────────────────
  var dragC = null;
  var dropMarker = h('div', 'memo-drop-marker');

  function onDragStart(c, e) {
    if (!c.el.draggable) return;
    dragC = c;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-pudin-memo', String(c.memo.id));
    setTimeout(function () { c.el.classList.add('is-dragging'); }, 0);
  }

  function onDragEnd() {
    if (dragC) {
      dragC.el.classList.remove('is-dragging');
      dragC.el.draggable = false;
    }
    dragC = null;
    dropMarker.remove();
  }

  // 마우스 높이에 따라 끼워 넣을 자리 (그 앞에 넣을 카드, 없으면 [+ 메모] 버튼)
  function dropBefore(slot, y) {
    var list = slot.querySelectorAll('.memo-card');
    for (var i = 0; i < list.length; i++) {
      if (list[i] === dragC.el) continue;
      var rect = list[i].getBoundingClientRect();
      if (y < rect.top + rect.height / 2) return list[i];
    }
    return slot.querySelector('.memo-slot-add');
  }

  document.addEventListener('dragover', function (e) {
    if (!dragC) return;
    var slot = e.target.closest && e.target.closest('.memo-slot');
    if (!slot) { dropMarker.remove(); return; }
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    var before = dropBefore(slot, e.clientY);
    if (dropMarker.nextSibling !== before || dropMarker.parentNode !== slot) slot.insertBefore(dropMarker, before);
  });

  document.addEventListener('drop', function (e) {
    if (!dragC) return;
    var slot = e.target.closest && e.target.closest('.memo-slot');
    if (!slot) return;
    e.preventDefault();  // 본문(contenteditable)에 글자로 들어가지 않게
    var c = dragC;
    if (dropMarker.parentNode === slot) slot.insertBefore(c.el, dropMarker);
    onDragEnd();
    saveOrder(c, slot);
  });

  function saveOrder(c, slot) {
    var page = Number(slot.dataset.page);
    var side = slot.dataset.side;
    var ids = Array.prototype.map.call(slot.querySelectorAll('.memo-card'), function (el) { return Number(el.dataset.memoId); });
    setStatus(c, '저장 중…');
    api('PUT', '/api/documents/' + documentId + '/memos/order', { page_no: page, side: side, memo_ids: ids })
      .then(function () {
        c.memo.page_no = page;
        c.memo.side = side;
        rememberSide(side);
        if (!c.dirty) setStatus(c, '저장됨');
      })
      .catch(function (err) { setStatus(c, '이동 저장 실패: ' + err.message, true); });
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

  // 메모를 추가·입력하느라 화면이 밀려도 현재 페이지가 그 메모의 페이지에서 벗어나지 않게 한다.
  // viewer.js는 #pdf-viewer 세로 중앙선에 걸친 행을 현재 페이지로 보므로, 중앙선을 그 행 안으로 되돌린다.
  function keepPage(page) {
    var root = document.getElementById('pdf-viewer');
    var slot = document.querySelector('.memo-slot[data-page="' + page + '"]');
    var row = slot && slot.closest('.page-row');
    if (!root || !row) return;
    var half = root.clientHeight / 2;
    var top = row.offsetTop;
    var bottom = row.offsetTop + row.offsetHeight - 1;
    var y = root.scrollTop + half;
    if (y < top) root.scrollTop = Math.max(0, top - half);
    else if (y > bottom) root.scrollTop = bottom - half;
  }

  // 새 카드가 보이도록 먼저 메모 칸(slot) 안에서만 스크롤하고, 그래도 안 보일 때만 화면 전체를 움직인다
  function showInSlot(card) {
    var root = document.getElementById('pdf-viewer');
    var slot = card.parentNode;
    if (!root || !slot) return;
    var rr = root.getBoundingClientRect();
    var sr = slot.getBoundingClientRect();
    var top = Math.max(rr.top, sr.top);
    var bottom = Math.min(rr.bottom, sr.bottom);
    var cr = card.getBoundingClientRect();
    if (cr.bottom > bottom) slot.scrollTop += Math.min(cr.bottom - bottom, cr.top - top);
    cr = card.getBoundingClientRect();
    if (cr.top < rr.top || cr.top > rr.bottom - 40) card.scrollIntoView({ block: 'nearest' });
  }

  function createMemo(page, side) {
    if (!documentId || !page) return;
    rememberSide(side);
    return api('POST', '/api/documents/' + documentId + '/memos', { page_no: page, side: side, content: '' })
      .then(function (memo) {
        var card = renderCard(memo);
        if (placeCard(card, memo)) {
          showInSlot(card);
          cards.get(memo.id).body.focus({ preventScroll: true });
          keepPage(page);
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

  // 단축키 Alt+M: 지금 보는 페이지에, 마지막으로 작업한 메모의 쪽(처음엔 오른쪽)으로 추가.
  // 작업 = 메모 만들기, 메모를 눌러 입력·편집하기, 메모 옮기기
  function rememberSide(side) {
    try { localStorage.setItem(SIDE_KEY, side); } catch (e) { /* 저장 못 해도 동작 */ }
  }
  function lastSide() {
    try { return localStorage.getItem(SIDE_KEY) === 'left' ? 'left' : 'right'; } catch (e) { return 'right'; }
  }
  document.addEventListener('keydown', function (e) {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== 'KeyM') return;
    if (!documentId) return;
    e.preventDefault();
    var page = window.PudinViewer ? window.PudinViewer.getCurrentPage() : 0;
    if (page) createMemo(page, lastSide());
  });

  // 메모 날짜: 도구줄 버튼으로 숨김 / 하단에 작게
  function bindDateToggle() {
    var btn = document.getElementById('memo-date-toggle');
    if (!btn) return;
    function apply(hidden) {
      document.body.classList.toggle('memo-date-hidden', hidden);
      btn.textContent = hidden ? '날짜 보이기' : '날짜 숨기기';
      btn.setAttribute('aria-pressed', String(hidden));
    }
    var hidden = false;
    try { hidden = localStorage.getItem(DATE_KEY) === 'hidden'; } catch (e) { /* 기본: 보이기 */ }
    apply(hidden);
    btn.addEventListener('click', function () {
      hidden = !hidden;
      apply(hidden);
      try { localStorage.setItem(DATE_KEY, hidden ? 'hidden' : 'shown'); } catch (e) { /* 무시 */ }
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindDateToggle);
  } else {
    bindDateToggle();
  }
})();
