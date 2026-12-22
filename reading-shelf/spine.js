/* =========================================================
   우리 집 책장 — 아이 책장 제목 + 실제 책등(스파인) 보기 (2026-12-22)
   ---------------------------------------------------------
   ① 아이 책장에 들어가면 맨 위 제목(h1)이 '이예현의 책장' /
      '이예서의 책장'이 된다(같은 자리·같은 글씨체·크기). 첫 화면은 그대로.
   ② 목록 위 '책등 / 표지' 토글. 책등 보기는 알라딘 책등 이미지
      (spineflip/{code}_d.jpg)를 실제 크기 비율대로 세워 보여 주고(높이 132~196px,
      너비는 이미지 가로세로 비율 그대로), 책등을 누르면 그 자리에서 표지가
      펼쳐지고 아래에 책 정보 카드가 뜬다. 책등 이미지가 없는 책(영어책·오래된 책
      등)은 색+세로 제목 책등으로 대신하되 쪽수·판형에 따라 높이를 달리한다.
   ③ 한 줄 100권씩. 책등 책꽂이 아래에는 기존 책 목록(#records)이 그대로 이어진다.
   ④ 지난번에 고른 보기 방식은 localStorage 에 기억한다.
   ⑤ 화면 그리기·데이터는 client.js / shelf-data.js 를 그대로 쓰고,
      여기서는 /api/records 응답만 곁눈질해 책등 화면을 따로 그린다.
   ⑥ 표지 주소로 책등 이미지를 찾지 못하는 책(표지가 알라딘이 아니거나
      spineflip 이 없는 책)은 spine-map.json 의 실제 책등 이미지 주소를 먼저 본다
      (알라딘 상품 페이지에서 확인한 것만 담는다).
   ========================================================= */
(function () {
  'use strict';

  var VIEW_KEY = 'reading-shelf:view-mode';
  var CACHE_KEY = 'reading-shelf:spine-cache:v1';
  var PAGE = 100;           /* 책등 한 줄에 세우는 권수 */
  var SPINE_MAP_URL = './spine-map.json?v=20261223-1';
  var H_MIN = 132, H_MAX = 196;   /* 책등 높이(px) 범위 — 실제 비율을 이 안에 맞춘다 */
  var H_NAT_LO = 340, H_NAT_HI = 1000;  /* 알라딘 책등 이미지 자연 높이 실측 범위 */
  var MIN_W = 12, MAX_W = 44;
  var OPEN_H = 196, OPEN_W_MIN = 64, OPEN_W_MAX = 156;  /* 펼친 표지: 높이 196px, 너비는 표지 자연 비율대로 */
  var MAX_CACHE = 4000;
  var SPINE_RE = /^https?:\/\/image\.aladin\.co\.kr\/product\/(\d+)\/(\d+)\/cover[^/]*\/([^/]+?)_\d+\.(?:jpe?g|gif)$/i;

  /* 책등 이미지가 없을 때 쓰는 차분한 책등 색(바탕, 글자) */
  var PALETTE = [
    ['#2F4F55', '#F3EBDD'], ['#7A2E36', '#F7E9E2'], ['#B8862B', '#2A1E08'], ['#2E5E4E', '#EFF4EA'],
    ['#263A5C', '#EDEFF6'], ['#C25B3F', '#FFF3EA'], ['#5B4A7A', '#F1ECF7'], ['#8C6A4F', '#FBF3E8'],
    ['#D9CFC0', '#3A332A'], ['#1F3B2E', '#EBF2EA'], ['#A34A2A', '#FFF0E4'], ['#3D5A80', '#EDF2F8'],
    ['#6B8F71', '#F4F9F3'], ['#9C3D54', '#FBEDF0'], ['#4F5D75', '#EEF0F4'], ['#C9933B', '#2B1F0A'],
    ['#445E3D', '#F0F4EC'], ['#7D5A44', '#F8EFE6']
  ];
  var RATING_WORDS = ['재미없음', '보통', '재밌음'];

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function num(n) { try { return new Intl.NumberFormat('ko-KR').format(n); } catch (e) { return String(n); } }
  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /* ---------- 보기 방식 기억 ---------- */
  var mode = 'spine';
  try { if (localStorage.getItem(VIEW_KEY) === 'cover') mode = 'cover'; } catch (e) {}

  /* ---------- 책등 이미지 결과 기억(같은 404 를 다시 부르지 않게) ---------- */
  var cache = {};
  try {
    var rawCache = localStorage.getItem(CACHE_KEY);
    if (rawCache) { var parsedCache = JSON.parse(rawCache); if (parsedCache && typeof parsedCache === 'object') cache = parsedCache; }
  } catch (e) { cache = {}; }
  var cacheTimer = null;
  function saveCache() {
    if (cacheTimer) return;
    cacheTimer = setTimeout(function () {
      cacheTimer = null;
      try {
        var keys = Object.keys(cache);
        if (keys.length > MAX_CACHE) {
          var drop = keys.length - Math.floor(MAX_CACHE * 0.8);
          for (var i = 0; i < drop; i++) delete cache[keys[i]];
        }
        localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
      } catch (e) {}
    }, 500);
  }

  /* ---------- 화면 요소 ---------- */
  var ready = false;
  var listPanel, recordsEl, listActions, childPicker, tabsEl;
  var spineView, rowsEl, footEl, moreBtn, countEl, toggleSpine, toggleCover;
  var ct, h1;

  /* ---------- 지금 보고 있는 책장 ---------- */
  var data = {};          /* "child|lang" -> records 배열 */
  var curKey = '';
  var records = [];
  var shown = 0;
  var builtSig = '';
  var openId = null;
  var selecting = false;

  function currentChild() {
    if (!ct || ct.hidden) return '';
    var s = ct.textContent || '';
    if (s.indexOf('예현') !== -1) return 'yehyun';
    if (s.indexOf('예서') !== -1) return 'yeseo';
    return '';
  }
  function currentLang() {
    if (!tabsEl || tabsEl.hidden) return '';
    var cur = tabsEl.querySelector('button[aria-current="page"]');
    if (!cur) return '';
    if (cur.id === 'ko-tab') return 'ko';
    if (cur.id === 'en-tab') return 'en';
    return '';
  }

  /* ---------- 제목: '우리 집 책장' 자리에 아이 이름 ---------- */
  function syncTitle() {
    var t = (ct && !ct.hidden && (ct.textContent || '').trim());
    var title = t || '우리 집 책장';
    if (h1 && h1.textContent !== title) h1.textContent = title;
    if (document.title !== title) document.title = title;
  }

  /* ---------- /api/records 응답 곁눈질 ---------- */
  function installFetchSpy() {
    var prev = window.fetch;
    if (typeof prev !== 'function') return;
    window.fetch = function (input, init) {
      var p = prev.apply(this, arguments);
      try {
        var raw = typeof input === 'string' ? input : (input && input.url) || '';
        var u = new URL(raw, window.location.href);
        var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        if (method === 'GET' && /\/api\/records\/?$/.test(u.pathname)) {
          var child = u.searchParams.get('child') || '';
          var lang = u.searchParams.get('language') || '';
          if (child && (lang === 'ko' || lang === 'en')) {
            return p.then(function (res) {
              try {
                if (res && res.ok && res.clone) {
                  res.clone().json().then(function (arr) {
                    if (Object.prototype.toString.call(arr) === '[object Array]') {
                      data[child + '|' + lang] = arr;
                      schedule();
                    }
                  }).catch(function () {});
                }
              } catch (e) {}
              return res;
            });
          }
        }
      } catch (e) {}
      return p;
    };
  }

  /* ---------- 책등 이미지 주소 ---------- */
  /* spine-map.json: 표지 주소만으로는 실제 책등을 못 찾는 책(record id -> 책등 주소) */
  var spineMap = {};
  var spineMapLoaded = false;
  function loadSpineMap() {
    if (spineMapLoaded || !window.fetch) return;
    spineMapLoaded = true;
    try {
      window.fetch(SPINE_MAP_URL).then(function (res) {
        if (!res || !res.ok) throw new Error('HTTP ' + (res && res.status));
        return res.json();
      }).then(function (data) {
        var map = (data && data.spines) || data;
        if (!map || typeof map !== 'object') return;
        var changed = false;
        for (var id in map) {
          if (Object.prototype.hasOwnProperty.call(map, id) && typeof map[id] === 'string' && map[id]) {
            spineMap[id] = map[id];
            changed = true;
          }
        }
        if (changed) { builtSig = ''; schedule(); }
      }).catch(function () {});
    } catch (e) {}
  }
  function spineUrlFor(rec) {
    var mapped = rec && rec.id ? spineMap[rec.id] : '';
    if (mapped) return mapped;
    var cover = rec && rec.cover || '';
    var m = SPINE_RE.exec(cover);
    if (!m) return '';
    return 'https://image.aladin.co.kr/product/' + m[1] + '/' + m[2] + '/spineflip/' + m[3] + '_d.jpg';
  }
  function hashOf(s) {
    var h = 2166136261;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = (h * 16777619) >>> 0; }
    return h;
  }
  function paletteFor(rec) {
    var h = hashOf((rec.title || '') + '|' + (rec.id || ''));
    return PALETTE[h % PALETTE.length];
  }
  function fallbackWidth(rec) {
    var h = hashOf((rec.id || '') + (rec.title || ''));
    var p = Number(rec.pages) || 0;
    var w = 18 + Math.min(14, Math.round(p / 26));
    return clamp(w + (h % 3), 18, 32);
  }
  /* 알라딘 책등 이미지의 자연 높이(실제 책 크기 비율)를 132~196px 로 옮긴다 */
  function heightForNatural(natH) {
    var t = (natH - H_NAT_LO) / (H_NAT_HI - H_NAT_LO);
    return Math.round(H_MIN + (H_MAX - H_MIN) * clamp(t, 0, 1));
  }
  /* 높이와 가로세로 비율로 책등 너비를 정한다(= 실제 두께 비율) */
  function dimsForNatural(natW, natH) {
    var h = heightForNatural(natH);
    return [h, clamp(Math.round(h * natW / natH), MIN_W, MAX_W)];
  }
  /* 펼친 표지는 표지 이미지의 자연 비율 그대로 — 흰 테두리 없이 가장자리까지 꽉 차게 */
  function sizeOpenCover(btn) {
    if (!btn || !btn.querySelector) return;
    var img = btn.querySelector('.spine-cover');
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    var h = OPEN_H;
    var w = clamp(Math.round(h * img.naturalWidth / img.naturalHeight), OPEN_W_MIN, OPEN_W_MAX);
    btn.style.setProperty('--ow', w + 'px');
    btn.style.setProperty('--oh', h + 'px');
  }
  /* 책등 이미지가 없을 때: 쪽수·판형·제목 해시로 144~176px 사이의 높이를 정한다 */
  function fallbackHeight(rec) {
    var p = Number(rec.pages) || 0;
    var h = hashOf((rec.id || '') + '|' + (rec.title || ''));
    var base = 158;
    if (p >= 240) base = 170;
    else if (p >= 150) base = 166;
    else if (p >= 90) base = 162;
    else if (p >= 48) base = 156;
    else if (p > 0) base = 150;
    var t = String(rec.title || '');
    if (/board|보드북/i.test(t)) base -= 8;
    else if (/big book|빅북/i.test(t)) base += 8;
    return clamp(base + ((h % 7) - 3), 144, 176);
  }
  function shortTitle(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim() || '제목 없음';
    return t.length > 34 ? t.slice(0, 33) + '…' : t;
  }
  function fmtDate(d) {
    if (!d) return '날짜 미입력';
    return String(d).length === 4 ? d + '년' : String(d).replace(/-/g, '.');
  }

  /* ---------- 책등 하나 ---------- */
  function markFallback(btn, rec) {
    if (btn.classList.contains('is-fallback')) return;
    btn.classList.add('is-fallback');
    if (!btn.querySelector('.spine-title')) {
      var wrap = el('span', 'spine-title');
      wrap.appendChild(el('i', '', shortTitle(rec.title)));
      btn.insertBefore(wrap, btn.firstChild);
    }
  }

  function buildSpine(rec, idx) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spine';
    btn.setAttribute('data-idx', String(idx));
    btn.setAttribute('data-id', rec.id || '');
    btn.setAttribute('aria-label', (rec.title || '책') + ' — 누르면 표지와 정보를 보여 줘요');
    btn.setAttribute('aria-expanded', 'false');
    var pal = paletteFor(rec);
    btn.style.setProperty('--c', pal[0]);
    btn.style.setProperty('--tc', pal[1]);
    btn.style.setProperty('--w', fallbackWidth(rec) + 'px');
    btn.style.setProperty('--h', fallbackHeight(rec) + 'px');

    var url = spineUrlFor(rec);
    if (url) {
      var known = cache[url];
      if (known === 0) {
        markFallback(btn, rec);
      } else {
        if (known && known.length === 2) {
          var dims0 = dimsForNatural(known[0], known[1]);
          btn.style.setProperty('--h', dims0[0] + 'px');
          btn.style.setProperty('--w', dims0[1] + 'px');
        }
        var img = document.createElement('img');
        img.className = 'spine-img';
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.draggable = false;
        var fail = function () {
          cache[url] = 0;
          saveCache();
          if (img.parentNode) img.parentNode.removeChild(img);
          markFallback(btn, rec);
        };
        img.addEventListener('load', function () {
          var w = img.naturalWidth || 0, h = img.naturalHeight || 0;
          if (!w || !h || w < 6 || h < 120) { fail(); return; }
          cache[url] = [w, h];
          saveCache();
          var dims = dimsForNatural(w, h);
          btn.style.setProperty('--h', dims[0] + 'px');
          btn.style.setProperty('--w', dims[1] + 'px');
          btn.classList.add('is-ready');
        });
        img.addEventListener('error', fail);
        img.src = url;
        btn.appendChild(img);
      }
    } else {
      markFallback(btn, rec);
    }

    var coverWrap = el('span', 'spine-coverwrap');
    if (rec.cover) {
      var cimg = document.createElement('img');
      cimg.className = 'spine-cover';
      cimg.alt = '';
      cimg.loading = 'lazy';
      cimg.decoding = 'async';
      cimg.referrerPolicy = 'no-referrer';
      cimg.draggable = false;
      cimg.addEventListener('load', function () {
        if (btn.classList.contains('is-open')) sizeOpenCover(btn);
      });
      cimg.addEventListener('error', function () {
        cimg.style.display = 'none';
        coverWrap.classList.add('no-cover');
      });
      cimg.src = rec.cover;
      coverWrap.appendChild(cimg);
    } else {
      coverWrap.classList.add('no-cover');
    }
    coverWrap.appendChild(el('span', 'spine-nocover', shortTitle(rec.title)));
    btn.appendChild(coverWrap);

    var chk = el('span', 'spine-check');
    chk.setAttribute('aria-hidden', 'true');
    btn.appendChild(chk);
    return btn;
  }

  /* ---------- 책등 줄 세우기 ---------- */
  function clearRows() {
    while (rowsEl.firstChild) rowsEl.removeChild(rowsEl.firstChild);
  }
  function appendRow(start) {
    var end = Math.min(start + PAGE, shown, records.length);
    if (end <= start) return;
    var row = el('div', 'shelf-row');
    row.setAttribute('data-from', String(start));
    var strip = el('div', 'shelf-strip');
    for (var i = start; i < end; i++) strip.appendChild(buildSpine(records[i], i));
    row.appendChild(strip);
    rowsEl.appendChild(row);
  }
  function makeSig(key, recs) {
    if (!recs.length) return key + '|0';
    return key + '|' + recs.length + '|' + (recs[0].id || '') + '|' + (recs[recs.length - 1].id || '');
  }
  function rebuild(sig) {
    builtSig = sig;
    clearRows();
    if (records.length) {
      for (var i = 0; i < shown; i += PAGE) appendRow(i);
    }
    syncSelection();
    updateFoot();
    if (openId) restoreOpen();
  }
  function updateFoot() {
    if (!footEl) return;
    var total = records.length;
    if (!total) { footEl.hidden = true; return; }
    footEl.hidden = false;
    countEl.textContent = '1–' + num(Math.min(shown, total)) + '권 / ' + num(total) + '권';
    moreBtn.hidden = shown >= total;
    moreBtn.textContent = '다음 책 ' + Math.min(PAGE, total - shown) + '권 더 보기';
  }
  function loadMore() {
    if (shown >= records.length) return;
    var prev = shown;
    shown = Math.min(shown + PAGE, records.length);
    for (var i = prev; i < shown; i += PAGE) appendRow(i);
    syncSelection();
    updateFoot();
  }

  /* ---------- 책등 누르기: 표지 펼침 + 정보 카드 ---------- */
  function openDialogFor(rec, idx) {
    var li = originalLiFor(rec, idx);
    var btn = li && li.querySelector('.record-open');
    if (btn) btn.click();
  }
  function buildDetail(rec, idx) {
    var card = el('section', 'shelf-detail');
    card.id = 'spine-detail';
    card.setAttribute('aria-label', (rec.title || '책') + ' 정보');
    var top = el('div', 'sd-top');
    top.appendChild(el('h3', 'sd-title', rec.title || '제목 없음'));
    var x = el('button', 'sd-close', '×');
    x.type = 'button';
    x.setAttribute('aria-label', '닫기');
    x.addEventListener('click', function () { closeOpen(); });
    top.appendChild(x);
    card.appendChild(top);

    var by = [];
    if (rec.author) by.push(rec.author);
    if (rec.publisher) by.push(rec.publisher);
    if (by.length) card.appendChild(el('p', 'sd-byline', by.join(' · ')));

    var meta = el('div', 'sd-meta');
    meta.appendChild(el('span', 'sd-chip', rec.pages ? num(rec.pages) + '쪽' : '쪽수 미입력'));
    meta.appendChild(el('span', 'sd-chip', fmtDate(rec.date)));
    if (rec.rating >= 1 && rec.rating <= 3) {
      var st = el('span', 'sd-chip stars', new Array(rec.rating + 1).join('★'));
      st.setAttribute('aria-label', RATING_WORDS[rec.rating - 1] + ' · 별 ' + rec.rating + '개');
      meta.appendChild(st);
    }
    card.appendChild(meta);

    var actions = el('div', 'sd-actions');
    var more = el('button', 'sd-more', '자세히 보기');
    more.type = 'button';
    more.addEventListener('click', function () { openDialogFor(rec, idx); });
    actions.appendChild(more);
    card.appendChild(actions);
    return card;
  }
  function closeOpen() {
    openId = null;
    if (!rowsEl) return;
    var openEl = rowsEl.querySelector('.spine.is-open');
    if (openEl) { openEl.classList.remove('is-open'); openEl.setAttribute('aria-expanded', 'false'); }
    var d = rowsEl.querySelector('.shelf-detail');
    if (d && d.parentNode) d.parentNode.removeChild(d);
    syncSelection();
  }
  function toggleOpen(idx, btn) {
    var rec = records[idx];
    if (!rec) return;
    if (openId === rec.id) { closeOpen(); return; }
    closeOpen();
    openId = rec.id;
    btn.classList.add('is-open');
    btn.setAttribute('aria-expanded', 'true');
    sizeOpenCover(btn);
    var row = btn.closest ? btn.closest('.shelf-row') : null;
    var card = buildDetail(rec, idx);
    if (row && row.parentNode) row.parentNode.insertBefore(card, row.nextSibling);
    else rowsEl.appendChild(card);
    /* 연 책등이 화면 밖이면 가운데로, 정보 카드가 아래면 살짝 올려 준다 */
    try {
      var strip = row && row.querySelector('.shelf-strip');
      if (strip) {
        var left = btn.offsetLeft - (strip.clientWidth - btn.offsetWidth) / 2;
        if (left > strip.scrollLeft + 8 || left + btn.offsetWidth < strip.scrollLeft) {
          strip.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
        }
      }
      card.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch (e) {}
  }
  function restoreOpen() {
    if (!openId) return;
    var idx = -1;
    for (var i = 0; i < records.length && i < shown; i++) if (records[i].id === openId) { idx = i; break; }
    if (idx < 0) { openId = null; return; }
    var btn = rowsEl.querySelector('.spine[data-idx="' + idx + '"]');
    if (!btn) { openId = null; return; }
    var keep = openId;
    openId = null;
    toggleOpen(idx, btn);
    if (!openId) openId = keep;
  }

  /* ---------- 선택(삭제) 모드 연동 ---------- */
  function originalLiFor(rec, idx) {
    var lis = recordsEl.children;
    var want = (rec && rec.title) || '';
    if (lis[idx]) {
      var t0 = lis[idx].querySelector('.book-title');
      if (t0 && t0.textContent === want) return lis[idx];
    }
    for (var i = 0; i < lis.length; i++) {
      var t = lis[i].querySelector('.book-title');
      if (t && t.textContent === want) return lis[i];
    }
    return null;
  }
  function syncSelection() {
    var toggle = $('toggle-selection');
    var on = !!(toggle && (toggle.textContent || '').trim() === '취소');
    selecting = on;
    if (listPanel) listPanel.classList.toggle('is-selecting', on);
    if (spineView) spineView.classList.toggle('is-selecting', on);
    if (on && openId) closeOpen();
    if (!rowsEl) return;
    var items = rowsEl.querySelectorAll('.spine');
    for (var i = 0; i < items.length; i++) {
      var idx = Number(items[i].getAttribute('data-idx'));
      var checked = false;
      if (on) {
        var li = originalLiFor(records[idx], idx);
        var cb = li && li.querySelector('input[type=checkbox]');
        checked = !!(cb && cb.checked);
      }
      items[i].classList.toggle('is-checked', checked);
    }
  }
  function toggleSelect(idx, btn) {
    var rec = records[idx];
    if (!rec) return;
    var li = originalLiFor(rec, idx);
    if (!li) return;
    var cb = li.querySelector('input[type=checkbox]');
    if (!cb || cb.disabled) return;
    cb.click();
    btn.classList.toggle('is-checked', cb.checked);
  }

  /* ---------- 보기 방식 ---------- */
  function syncModeUI() {
    if (!listPanel) return;
    listPanel.classList.toggle('spine-mode', mode === 'spine');
    if (toggleSpine) toggleSpine.setAttribute('aria-pressed', mode === 'spine' ? 'true' : 'false');
    if (toggleCover) toggleCover.setAttribute('aria-pressed', mode === 'cover' ? 'true' : 'false');
  }
  function setMode(m) {
    m = m === 'cover' ? 'cover' : 'spine';
    if (m === mode) return;
    mode = m;
    try { localStorage.setItem(VIEW_KEY, mode); } catch (e) {}
    closeOpen();
    syncModeUI();
    schedule();
  }

  /* ---------- 한 번에 맞추기 ---------- */
  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; syncAll(); }, 0);
  }
  function syncAll() {
    if (!ready) return;
    syncTitle();
    syncModeUI();
    var visible = listPanel && !listPanel.hidden;
    var child = visible ? currentChild() : '';
    var lang = visible ? currentLang() : '';
    var key = (child && lang) ? child + '|' + lang : '';
    var recs = key ? data[key] : null;
    if (!key || !recs) {
      curKey = '';
      records = [];
      shown = 0;
      builtSig = '';
      openId = null;
      clearRows();
      if (footEl) footEl.hidden = true;
      syncSelection();
      return;
    }
    if (key !== curKey) {
      curKey = key;
      records = recs;
      shown = Math.min(PAGE, recs.length);
      builtSig = '';
      openId = null;
    } else {
      records = recs;
      if (shown > recs.length) shown = recs.length;
      if (shown < Math.min(PAGE, recs.length)) shown = Math.min(PAGE, recs.length);
    }
    var sig = makeSig(key, recs);
    if (sig !== builtSig) rebuild(sig);
    else { syncSelection(); updateFoot(); }
  }

  /* ---------- 뼈대 만들기 ---------- */
  var ICON_SPINE = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">' +
    '<rect x="2.4" y="5.2" width="2.6" height="11.8" rx=".7" fill="currentColor"/>' +
    '<rect x="5.9" y="3.4" width="3.4" height="13.6" rx=".7" fill="currentColor"/>' +
    '<rect x="10.2" y="4.6" width="2.4" height="12.4" rx=".7" fill="currentColor"/>' +
    '<rect x="13.5" y="3" width="4.1" height="14" rx=".7" fill="currentColor"/></svg>';
  var ICON_COVER = '<svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false">' +
    '<rect x="3" y="4" width="14" height="12" rx="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/>' +
    '<path d="M6.4 8h7.2M6.4 11.2h4.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';

  function buildSkeleton() {
    listPanel = $('list-panel');
    recordsEl = $('records');
    listActions = $('list-actions');
    childPicker = $('child-picker');
    tabsEl = $('tabs');
    ct = $('child-title');
    h1 = document.querySelector('.masthead-title h1');
    if (!listPanel || !recordsEl || !listActions) return false;
    if ($('spine-view')) { ready = true; return true; }

    var sw = el('div', 'view-switch');
    sw.setAttribute('role', 'group');
    sw.setAttribute('aria-label', '책장 보기 방식');
    toggleSpine = el('button', 'vs-btn');
    toggleSpine.type = 'button';
    toggleSpine.setAttribute('data-mode', 'spine');
    toggleSpine.setAttribute('aria-label', '책등으로 보기');
    toggleSpine.title = '책등으로 보기';
    toggleSpine.innerHTML = ICON_SPINE;
    toggleCover = el('button', 'vs-btn');
    toggleCover.type = 'button';
    toggleCover.setAttribute('data-mode', 'cover');
    toggleCover.setAttribute('aria-label', '표지로 보기');
    toggleCover.title = '표지로 보기';
    toggleCover.innerHTML = ICON_COVER;
    toggleSpine.addEventListener('click', function () { setMode('spine'); });
    toggleCover.addEventListener('click', function () { setMode('cover'); });
    sw.appendChild(toggleSpine);
    sw.appendChild(toggleCover);
    listActions.insertBefore(sw, listActions.firstChild);

    spineView = el('div', 'spine-view');
    spineView.id = 'spine-view';
    rowsEl = el('div', 'spine-rows');
    rowsEl.id = 'spine-rows';
    footEl = el('div', 'spine-foot');
    footEl.id = 'spine-foot';
    footEl.hidden = true;
    moreBtn = el('button', 'quiet spine-more', '다음 책 더 보기');
    moreBtn.type = 'button';
    moreBtn.id = 'spine-more';
    moreBtn.addEventListener('click', loadMore);
    countEl = el('span', 'spine-count');
    countEl.id = 'spine-count';
    footEl.appendChild(moreBtn);
    footEl.appendChild(countEl);
    spineView.appendChild(rowsEl);
    spineView.appendChild(footEl);
    listPanel.insertBefore(spineView, recordsEl);

    rowsEl.addEventListener('click', function (ev) {
      var t = ev.target;
      var b = t && t.closest ? t.closest('.spine') : null;
      if (!b || !rowsEl.contains(b)) return;
      var idx = Number(b.getAttribute('data-idx'));
      if (selecting) { toggleSelect(idx, b); return; }
      toggleOpen(idx, b);
    });

    ready = true;
    return true;
  }

  function startObservers() {
    var mo = new MutationObserver(function () { schedule(); });
    if (ct) mo.observe(ct, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    if (tabsEl) mo.observe(tabsEl, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-current', 'hidden'] });
    mo.observe(listPanel, { attributes: true, attributeFilter: ['hidden'] });
    mo.observe(recordsEl, { childList: true });
    var toggle = $('toggle-selection');
    if (toggle) mo.observe(toggle, { childList: true, characterData: true, subtree: true });
    if (childPicker) mo.observe(childPicker, { attributes: true, attributeFilter: ['hidden'] });
  }

  function init() {
    if (!buildSkeleton()) return;
    installFetchSpy();
    loadSpineMap();
    syncModeUI();
    syncTitle();
    startObservers();
    schedule();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
