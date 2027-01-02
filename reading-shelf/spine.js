/* =========================================================
   우리 집 책장 — 호두나무 책꽂이 책등 보기 (2027-01-02 개편)
   ---------------------------------------------------------
   ① 아이 책장에 들어가면 맨 위 제목(h1)이 '이예현의 책장' /
      '이예서의 책장'이 된다(첫 화면은 그대로).
   ② 목록 위 '책등 / 표지' 토글. 책등 보기는 실제 알라딘 책등 이미지
      (spineflip/{code}_d.jpg, spine-map.json 우선)를 실제 비율대로 세워,
      진한 호두나무 책꽂이(기둥·나무결·선반 널판·짙은 남색 뒤판) 안에
      책이 빽빽하게 꽂힌 모습으로 보여 준다.
      · 책은 한 줄 가로 스크롤이 아니라, 책꽂이 안쪽 너비를 재서
        한 줄에 들어가는 만큼씩 여러 줄로 쌓는다(창 너비가 바뀌면 다시 쌓는다).
      · 책등 높이는 데스크톱 124~188px, 휴대폰 98~148px 로 알라딘 책등의
        자연 비율을 옮기고, 너비는 두께 비율을 살려 휴대폰 14~29px,
        데스크톱 17~44px 범위로 정한다(390px 휴대폰에서 한 줄에 15~20권).
      · 책등 이미지가 없는 책(영어책·오래된 책 등)은 천 질감의 대체 책등으로
        세우되, 실제 책등 틈에 어울리도록 위·아래 얇은 괘선과 세로 제목을 넣는다.
   ③ 읽은 날짜의 연도로 서가를 나눈다 — '2026년의 서가' 처럼 최신 연도부터,
      '날짜 미상'은 맨 뒤. 새해 서가에 책이 10권 미만이면 가장 최근의 넉넉한
      서가(예: 2026년의 서가)를 함께 펼쳐 첫 화면부터 책꽂이가 차 있게 한다.
      나머지 지난 연도는 '지난 서가' 막대를 펼치면 보인다. 각 서가는 머리글을
      눌러 접고 펼 수 있다.
   ④ 서가 하나를 처음 펼칠 때는 앞 100권만 세우고, 서가 아래
      '더 보기 (+N권)' 버튼으로 다음 100권을 이어 꽂는다(2,400권대도 가볍게).
   ⑤ 책등을 누르면 그 서가 줄 바로 아래에 표지와 책 정보 카드가 펼쳐지고,
      '자세히 보기'로 기존 상세 창을 연다. 같은 책등이나 ×, 다른 책등을
      누르면 닫힌다. '선택' 모드에서는 책등을 눌러 체크한다(기존 목록과 연동).
   ⑥ 지난번에 고른 보기 방식은 localStorage 에 기억한다.
   ⑦ 화면 그리기·데이터는 client.js / shelf-data.js 를 그대로 쓰고,
      여기서는 /api/records 응답만 곁눈질해 책등 화면을 따로 그린다.
   ========================================================= */
(function () {
  'use strict';

  var VIEW_KEY = 'reading-shelf:view-mode';
  var CACHE_KEY = 'reading-shelf:spine-cache:v1';
  var PAGE = 100;             /* 책꽂이 한 서가를 처음 펼칠 때 세우는 권수 */
  var SPINE_MAP_URL = './spine-map.json?v=20261223-1';
  var OPEN_YEAR_FULL = 10;    /* 새해 서가가 이보다 적으면 최근의 넉넉한 서가도 함께 펼침 */
  var H_NAT_LO = 600, H_NAT_HI = 785;    /* 알라딘 책등 이미지 자연 높이 실측 범위(617~777px) */
  var DEFAULT_NAT = [26, 690];           /* 책등 크기를 아직 모를 때 쓰는 알라딘 책등 평균 크기 */
  var MAX_CACHE = 4000;

  /* 책꽂이 치수 — 화면 폭 560px 이하를 휴대폰으로 본다 */
  var DESK = { hMin: 124, hMax: 188, wMin: 17, wMax: 44, thick: 2.75, padX: 12, gap: 1, plank: 13, openH: 176, tfs: 10.5 };
  var MOB = { hMin: 98, hMax: 148, wMin: 14, wMax: 29, thick: 2.3, padX: 8, gap: 1, plank: 11, openH: 128, tfs: 9.5 };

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
  var spineView, yearsEl, pastBlock, toggleSpine, toggleCover;
  var ct, h1;

  /* ---------- 지금 보고 있는 책장 ---------- */
  var data = {};          /* "child|lang" -> records 배열 */
  var curKey = '';
  var records = [];
  var groups = [];        /* 연도별 서가 [{key,title,year,items,open,shown,built,...}] */
  var pastOpen = false;
  var builtSig = '';
  var openId = null, openIdx = -1, cardEl = null;
  var selecting = false;
  var lastInteriorW = 0;

  /* ---------- 화면 폭에 따른 치수 ---------- */
  var mobile = false;
  function readMobile() {
    try { return window.matchMedia('(max-width: 560px)').matches; } catch (e) { return (window.innerWidth || 1024) <= 560; }
  }
  function M() { return mobile ? MOB : DESK; }
  function applyMetrics() {
    if (!spineView) return;
    var m = M();
    spineView.style.setProperty('--sx', m.padX + 'px');
    spineView.style.setProperty('--plank-h', m.plank + 'px');
    spineView.style.setProperty('--sd-h', m.openH + 'px');
    spineView.style.setProperty('--tfs', m.tfs + 'px');
    spineView.classList.toggle('is-mobile', mobile);
  }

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

  /* ---------- 책등 크기 ---------- */
  /* 알라딘 책등 이미지: 자연 높이를 124~188px(휴대폰 98~148px)로 옮기고,
     너비는 두께 비율(가로/세로)을 살려 정한다. */
  function dimsFromNatural(natW, natH) {
    var m = M();
    var t = clamp((natH - H_NAT_LO) / (H_NAT_HI - H_NAT_LO), 0, 1);
    var h = Math.round(m.hMin + (m.hMax - m.hMin) * t);
    var w = clamp(Math.round(h * (natW / natH) * m.thick), m.wMin, m.wMax);
    return [w, h];
  }
  /* 실제 책등 이미지가 없을 때: 쪽수·판형·제목 해시로 높이·두께를 정한다 */
  function fallbackDims(rec) {
    var m = M();
    var p = Number(rec.pages) || 0;
    var hsh = hashOf((rec.id || '') + '|' + (rec.title || ''));
    var t = 0.46;
    if (p >= 240) t = 0.92;
    else if (p >= 150) t = 0.80;
    else if (p >= 90) t = 0.66;
    else if (p >= 48) t = 0.52;
    else if (p > 0) t = 0.34;
    var title = String(rec.title || '');
    if (/board|보드북/i.test(title)) t -= 0.16;
    else if (/big book|빅북/i.test(title)) t += 0.10;
    t = clamp(t + ((hsh % 7) - 3) / 100, 0, 1);
    var h = Math.round(m.hMin + (m.hMax - m.hMin) * t);
    var frac = 0.085 + Math.min(0.06, p / 4500);
    var w = clamp(Math.round(h * frac) + ((hsh % 3) - 1), m.wMin, m.wMax);
    return [w, h];
  }
  function dimsFor(rec) {
    var url = spineUrlFor(rec);
    if (url) {
      var known = cache[url];
      if (known === 0) return fallbackDims(rec);
      if (known && known.length === 2 && known[0] > 0 && known[1] > 0) return dimsFromNatural(known[0], known[1]);
      return dimsFromNatural(DEFAULT_NAT[0], DEFAULT_NAT[1]);
    }
    return fallbackDims(rec);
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
  function applyDims(item) {
    var d = dimsFor(item.rec);
    item.w = d[0];
    item.h = d[1];
    if (item.btn) {
      item.btn.style.width = d[0] + 'px';
      item.btn.style.height = d[1] + 'px';
    }
  }

  function buildSpine(item) {
    var rec = item.rec;
    var idx = item.idx;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'spine';
    btn.setAttribute('data-idx', String(idx));
    btn.setAttribute('data-id', rec.id || '');
    btn.setAttribute('role', 'listitem');
    btn.setAttribute('aria-label', (rec.title || '책') + ' — 누르면 표지와 정보를 보여 줘요');
    btn.setAttribute('aria-expanded', 'false');
    var pal = paletteFor(rec);
    btn.style.setProperty('--c', pal[0]);
    btn.style.setProperty('--tc', pal[1]);
    item.btn = btn;
    applyDims(item);

    var url = spineUrlFor(rec);
    if (url) {
      var known = cache[url];
      if (known === 0) {
        markFallback(btn, rec);
      } else {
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
          queueRelayout(120);
        };
        img.addEventListener('load', function () {
          var w = img.naturalWidth || 0, h = img.naturalHeight || 0;
          if (!w || !h || w < 6 || h < 120) { fail(); return; }
          cache[url] = [w, h];
          saveCache();
          btn.classList.add('is-ready');
          queueRelayout(160);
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
      cimg.addEventListener('error', function () { cimg.style.display = 'none'; });
      cimg.src = rec.cover;
      coverWrap.appendChild(cimg);
    }
    coverWrap.appendChild(el('span', 'spine-nocover', shortTitle(rec.title)));
    btn.appendChild(coverWrap);

    var chk = el('span', 'spine-check');
    chk.setAttribute('aria-hidden', 'true');
    btn.appendChild(chk);
    return btn;
  }

  /* ---------- 연도별 서가 나누기 ---------- */
  function yearOf(date) {
    var s = String(date || '').trim();
    var m = /^(\d{4})/.exec(s);
    return m ? m[1] : 'none';
  }
  function titleOfYear(key) {
    return key === 'none' ? '날짜 미상 서가' : key + '년의 서가';
  }
  function buildGroups() {
    var map = {}, order = [];
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      var y = yearOf(r.date);
      if (!map[y]) {
        map[y] = { key: y, title: titleOfYear(y), year: y === 'none' ? -1 : Number(y), items: [] };
        order.push(map[y]);
      }
      map[y].items.push({ rec: r, idx: i, btn: null, w: 0, h: 0 });
    }
    order.sort(function (a, b) { return b.year - a.year; });
    for (var k = 0; k < order.length; k++) {
      var g = order[k];
      g.open = false; g.built = false; g.shown = 0; g.rowsDirty = false;
      g.sec = g.head = g.body = g.interior = g.foot = g.moreBtn = g.shownEl = null;
    }
    groups = order;
  }
  /* 책장을 처음 열 때: 최신 서가를 펼치고, 그 서가가 10권 미만이면
     가장 최근의 넉넉한 서가(예: 2026년의 서가)도 함께 펼친다. */
  function applyKeyDefaults() {
    pastOpen = false;
    if (!groups.length) return;
    var g0 = groups[0];
    g0.open = true;
    g0.shown = Math.min(PAGE, g0.items.length);
    if (g0.items.length < OPEN_YEAR_FULL) {
      var cand = null, i;
      for (i = 1; i < groups.length; i++) { if (groups[i].items.length >= OPEN_YEAR_FULL) { cand = groups[i]; break; } }
      if (!cand) for (i = 1; i < groups.length; i++) { if (groups[i].items.length > 0) { cand = groups[i]; break; } }
      if (cand) { cand.open = true; cand.shown = Math.min(PAGE, cand.items.length); pastOpen = true; }
    }
  }
  /* 같은 책장의 기록만 바뀐 경우(추가·삭제): 펼침 상태를 지키며 다시 묶는다 */
  function applyPrevStates(prev) {
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      var p = prev[g.key];
      if (p) {
        g.open = p.open;
        g.shown = clamp(Math.max(p.shown, Math.min(PAGE, g.items.length)), 0, g.items.length);
      } else if (i === 0) {
        g.open = true;
        g.shown = Math.min(PAGE, g.items.length);
      } else {
        g.open = false;
        g.shown = Math.min(PAGE, g.items.length);
      }
    }
  }

  /* ---------- 책꽂이 줄 쌓기 ---------- */
  function packYear(ys) {
    if (!ys || !ys.built || !ys.interior) return;
    var m = M();
    var avail = ys.interior.clientWidth - 2 * m.padX;
    if (!(avail > 60)) { ys.rowsDirty = true; return; }
    if (cardEl && cardEl.parentNode) cardEl.parentNode.removeChild(cardEl);
    var box = ys.interior;
    while (box.firstChild) box.removeChild(box.firstChild);

    var rowEl = null, books = null, used = 0, rowMax = 0, count = 0;
    function closeRow() {
      if (!rowEl) return;
      rowEl.style.setProperty('--rh', rowMax + 'px');
      var n = books.children.length;
      var from = ys.rowFrom || 0;
      rowEl.setAttribute('data-from', String(from));
      rowEl.setAttribute('data-n', String(n));
      ys.rowFrom = from + n;
    }
    ys.rowFrom = 0;
    for (var i = 0; i < ys.shown; i++) {
      var it = ys.items[i];
      applyDims(it);
      var need = (used > 0 ? m.gap : 0) + it.w;
      if (!rowEl || used + need > avail) {
        closeRow();
        rowEl = el('div', 'shelf-row');
        books = el('div', 'shelf-books');
        rowEl.appendChild(books);
        box.appendChild(rowEl);
        used = 0; rowMax = 0;
        need = it.w;
      }
      books.appendChild(it.btn);
      used += need;
      if (it.h > rowMax) rowMax = it.h;
      count++;
    }
    closeRow();
    ys.rowsDirty = false;
    placeOpenCard();
  }

  function ensureBtn(ys, i) {
    var it = ys.items[i];
    if (!it.btn) buildSpine(it);
    return it.btn;
  }

  function buildYear(ys) {
    if (ys.built) return;
    ys.built = true;
    if (!ys.shown) ys.shown = Math.min(PAGE, ys.items.length);
    if (ys.shown > ys.items.length) ys.shown = ys.items.length;
    for (var i = 0; i < ys.shown; i++) ensureBtn(ys, i);
    packYear(ys);
    updateYearFoot(ys);
  }
  function updateYearFoot(ys) {
    if (!ys.foot) return;
    var total = ys.items.length;
    if (!total || ys.shown >= total) { ys.foot.hidden = true; return; }
    ys.foot.hidden = false;
    ys.moreBtn.textContent = '더 보기 (+' + num(total - ys.shown) + '권)';
    ys.shownEl.textContent = num(ys.shown) + ' / ' + num(total) + '권';
  }
  function loadMoreYear(ys) {
    if (ys.shown >= ys.items.length) return;
    var prev = ys.shown;
    ys.shown = Math.min(ys.shown + PAGE, ys.items.length);
    for (var i = prev; i < ys.shown; i++) ensureBtn(ys, i);
    packYear(ys);
    updateYearFoot(ys);
  }

  /* ---------- 서가 하나/지난 서가 접고 펼치기 ---------- */
  function toggleYear(ys) {
    if (ys.open) {
      if (openId) closeOpen();
      ys.open = false;
      if (ys.sec) ys.sec.classList.add('is-collapsed');
      if (ys.head) ys.head.setAttribute('aria-expanded', 'false');
    } else {
      ys.open = true;
      if (ys.sec) ys.sec.classList.remove('is-collapsed');
      if (ys.head) ys.head.setAttribute('aria-expanded', 'true');
      if (!ys.built) buildYear(ys);
      else if (ys.rowsDirty) { packYear(ys); updateYearFoot(ys); }
    }
  }
  function togglePast() {
    pastOpen = !pastOpen;
    if (!pastBlock) return;
    pastBlock.classList.toggle('is-closed', !pastOpen);
    var btn = pastBlock.querySelector('.past-toggle');
    var act = pastBlock.querySelector('.pt-act');
    if (btn) btn.setAttribute('aria-expanded', pastOpen ? 'true' : 'false');
    if (act) act.textContent = pastOpen ? '접기' : '펼치기';
  }

  /* ---------- 책등 누르기: 그 줄 아래에 표지 + 정보 카드 ---------- */
  function openDialogFor(rec, idx) {
    var li = originalLiFor(rec, idx);
    var btn = li && li.querySelector('.record-open');
    if (btn) btn.click();
  }
  function buildDetail(rec, idx) {
    var card = el('section', 'shelf-detail');
    card.id = 'spine-detail';
    card.setAttribute('aria-label', (rec.title || '책') + ' 정보');

    var coverBox = el('div', 'sd-coverbox');
    if (rec.cover) {
      var img = document.createElement('img');
      img.className = 'sd-cover';
      img.alt = (rec.title || '책') + ' 표지';
      img.referrerPolicy = 'no-referrer';
      img.draggable = false;
      img.decoding = 'async';
      img.addEventListener('error', function () {
        img.style.display = 'none';
        coverBox.classList.add('no-cover');
        coverBox.textContent = shortTitle(rec.title);
      });
      img.src = rec.cover;
      coverBox.appendChild(img);
    } else {
      coverBox.classList.add('no-cover');
      coverBox.textContent = shortTitle(rec.title);
    }
    card.appendChild(coverBox);

    var info = el('div', 'sd-info');
    info.appendChild(el('h3', 'sd-title', rec.title || '제목 없음'));
    var by = [];
    if (rec.author) by.push(rec.author);
    if (rec.publisher) by.push(rec.publisher);
    if (by.length) info.appendChild(el('p', 'sd-byline', by.join(' · ')));

    var meta = el('div', 'sd-meta');
    meta.appendChild(el('span', 'sd-chip', rec.pages ? num(rec.pages) + '쪽' : '쪽수 미입력'));
    meta.appendChild(el('span', 'sd-chip', fmtDate(rec.date)));
    if (rec.rating >= 1 && rec.rating <= 3) {
      var st = el('span', 'sd-chip stars', new Array(rec.rating + 1).join('★'));
      st.setAttribute('aria-label', RATING_WORDS[rec.rating - 1] + ' · 별 ' + rec.rating + '개');
      meta.appendChild(st);
    }
    info.appendChild(meta);

    var actions = el('div', 'sd-actions');
    var more = el('button', 'sd-more', '자세히 보기');
    more.type = 'button';
    more.addEventListener('click', function (ev) { ev.stopPropagation(); openDialogFor(rec, idx); });
    actions.appendChild(more);
    info.appendChild(actions);
    card.appendChild(info);

    var x = el('button', 'sd-close', '×');
    x.type = 'button';
    x.setAttribute('aria-label', '닫기');
    x.addEventListener('click', function (ev) { ev.stopPropagation(); closeOpen(); });
    card.appendChild(x);
    return card;
  }
  function placeOpenCard() {
    if (!openId) return;
    var btn = yearsEl ? yearsEl.querySelector('.spine.is-open') : null;
    if (!btn) return;
    var row = btn.closest ? btn.closest('.shelf-row') : null;
    if (!row || !row.parentNode) return;
    if (!cardEl) return;
    if (cardEl.parentNode !== row.parentNode || cardEl.previousSibling !== row) {
      row.parentNode.insertBefore(cardEl, row.nextSibling);
    }
  }
  function closeOpen() {
    openId = null;
    openIdx = -1;
    if (cardEl && cardEl.parentNode) cardEl.parentNode.removeChild(cardEl);
    cardEl = null;
    if (!yearsEl) return;
    var opened = yearsEl.querySelectorAll('.spine.is-open');
    for (var i = 0; i < opened.length; i++) {
      opened[i].classList.remove('is-open');
      opened[i].setAttribute('aria-expanded', 'false');
    }
    syncSelection();
  }
  function toggleOpen(idx, btn) {
    var rec = records[idx];
    if (!rec) return;
    if (openId === rec.id) { closeOpen(); return; }
    closeOpen();
    openId = rec.id;
    openIdx = idx;
    btn.classList.add('is-open');
    btn.setAttribute('aria-expanded', 'true');
    cardEl = buildDetail(rec, idx);
    cardEl.classList.add('is-enter');
    setTimeout(function () { if (cardEl) cardEl.classList.remove('is-enter'); }, 420);
    placeOpenCard();
    try { cardEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
  }
  function restoreOpen() {
    if (!openId || !yearsEl) return;
    var idx = -1;
    for (var i = 0; i < records.length; i++) { if (records[i].id === openId) { idx = i; break; } }
    if (idx < 0) { openId = null; return; }
    var btn = yearsEl.querySelector('.spine[data-idx="' + idx + '"]');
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
    if (!yearsEl) return;
    var items = yearsEl.querySelectorAll('.spine');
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

  /* ---------- 다시 쌓기(이미지 크기 확정·창 크기 변화) ---------- */
  var relayoutTimer = null, relayoutForce = false;
  function queueRelayout(delay, force) {
    if (force) relayoutForce = true;
    if (relayoutTimer) return;
    relayoutTimer = setTimeout(function () {
      relayoutTimer = null;
      relayoutForce = false;
      relayoutBuilt();
    }, delay == null ? 150 : delay);
  }
  /* 책등 높이만 바뀌었을 때: 줄을 다시 짜지 않고 높이만 맞춘다(누른 책 카드가 깜빡이지 않게) */
  function updateRowHeights(ys) {
    if (!ys.interior) return;
    var rows = ys.interior.children;
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      if (!row.classList || !row.classList.contains('shelf-row')) continue;
      var books = row.firstChild;
      if (!books || !books.children) continue;
      var max = 0;
      for (var i = 0; i < books.children.length; i++) {
        var hh = books.children[i].offsetHeight;
        if (hh > max) max = hh;
      }
      if (max) row.style.setProperty('--rh', max + 'px');
    }
  }
  function relayoutBuilt(force) {
    if (!spineView || spineView.clientWidth <= 0) {
      for (var k = 0; k < groups.length; k++) if (groups[k].built) groups[k].rowsDirty = true;
      return;
    }
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      if (!g.built) continue;
      if (!g.open) { g.rowsDirty = true; continue; }
      if (!force && !g.rowsDirty) {
        var wChanged = false, j;
        for (j = 0; j < g.shown; j++) {
          var d = dimsFor(g.items[j].rec);
          if (!g.items[j].btn || d[0] !== g.items[j].w) { wChanged = true; break; }
        }
        if (!wChanged) {
          for (j = 0; j < g.shown; j++) applyDims(g.items[j]);
          updateRowHeights(g);
          continue;
        }
      }
      packYear(g);
      updateYearFoot(g);
    }
  }
  var resizeTimer = null;
  function onWindowResize() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      resizeTimer = null;
      mobile = readMobile();
      applyMetrics();
      relayoutBuilt(true);
    }, 140);
  }

  /* ---------- 서가 뼈대 그리기 ---------- */
  function makeYearSection(ys) {
    var sec = el('section', 'year-shelf');
    sec.setAttribute('data-year', ys.key);
    if (!ys.open) sec.classList.add('is-collapsed');

    var head = el('button', 'year-head');
    head.type = 'button';
    head.setAttribute('aria-expanded', ys.open ? 'true' : 'false');
    head.appendChild(el('span', 'yh-title', ys.title));
    var right = el('span', 'yh-right');
    right.appendChild(el('span', 'yh-count', num(ys.items.length) + '권'));
    right.appendChild(el('span', 'yh-chev'));
    head.appendChild(right);
    head.addEventListener('click', function (ev) { ev.preventDefault(); toggleYear(ys); });
    sec.appendChild(head);

    var body = el('div', 'year-body');
    var inner = el('div', 'year-body-in');
    var cabinet = el('div', 'shelf-cabinet');
    var interior = el('div', 'shelf-interior');
    interior.setAttribute('role', 'list');
    interior.setAttribute('aria-label', ys.title);
    cabinet.appendChild(interior);
    cabinet.appendChild(el('div', 'shelf-base'));
    inner.appendChild(cabinet);

    var foot = el('div', 'year-foot');
    var moreBtn = el('button', 'shelf-more');
    moreBtn.type = 'button';
    var shownEl = el('span', 'year-shown');
    foot.appendChild(moreBtn);
    foot.appendChild(shownEl);
    foot.hidden = true;
    moreBtn.addEventListener('click', function (ev) { ev.preventDefault(); loadMoreYear(ys); });
    inner.appendChild(foot);

    body.appendChild(inner);
    sec.appendChild(body);

    ys.sec = sec; ys.head = head; ys.body = body; ys.interior = interior;
    ys.foot = foot; ys.moreBtn = moreBtn; ys.shownEl = shownEl;
    return sec;
  }

  function renderYears() {
    if (!yearsEl) return;
    yearsEl.innerHTML = '';
    pastBlock = null;
    cardEl = null;
    if (!groups.length) {
      spineView.hidden = true;
      return;
    }
    spineView.hidden = false;
    yearsEl.appendChild(makeYearSection(groups[0]));

    if (groups.length > 1) {
      pastBlock = el('div', 'past-block' + (pastOpen ? '' : ' is-closed'));
      var pt = el('button', 'past-toggle');
      pt.type = 'button';
      pt.setAttribute('aria-expanded', pastOpen ? 'true' : 'false');
      pt.setAttribute('aria-controls', 'spine-past');
      pt.appendChild(el('span', 'pt-title', '지난 서가'));
      var subs = [];
      for (var i = 1; i < groups.length; i++) {
        var g = groups[i];
        subs.push((g.year > 0 ? g.year + '년' : '날짜 미상') + ' · ' + num(g.items.length) + '권');
      }
      pt.appendChild(el('span', 'pt-sub', subs.join('  ·  ')));
      pt.appendChild(el('span', 'pt-act', pastOpen ? '접기' : '펼치기'));
      pt.addEventListener('click', function (ev) { ev.preventDefault(); togglePast(); });
      pastBlock.appendChild(pt);

      var wrap = el('div', 'past-years');
      wrap.id = 'spine-past';
      var pin = el('div', 'past-in');
      for (var j = 1; j < groups.length; j++) pin.appendChild(makeYearSection(groups[j]));
      wrap.appendChild(pin);
      pastBlock.appendChild(wrap);
      yearsEl.appendChild(pastBlock);
    }

    /* 펼쳐진 서가만 책등을 세운다 */
    for (var k = 0; k < groups.length; k++) {
      if (groups[k].open) buildYear(groups[k]);
    }
    restoreOpen();
  }

  /* ---------- 한 번에 맞추기 ---------- */
  var pending = false;
  function schedule() {
    if (pending) return;
    pending = true;
    setTimeout(function () { pending = false; syncAll(); }, 0);
  }
  function makeSig(key, recs) {
    if (!recs.length) return key + '|0';
    return key + '|' + recs.length + '|' + (recs[0].id || '') + '|' + (recs[recs.length - 1].id || '');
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
      if (curKey) {
        curKey = '';
        records = [];
        groups = [];
        builtSig = '';
        openId = null; cardEl = null;
        if (yearsEl) yearsEl.innerHTML = '';
        if (spineView) spineView.hidden = true;
      }
      syncSelection();
      return;
    }
    var sig = makeSig(key, recs);
    if (key !== curKey) {
      curKey = key;
      records = recs;
      data[key] = recs;
      buildGroups();
      applyKeyDefaults();
      builtSig = sig;
      openId = null; cardEl = null;
      renderYears();
    } else if (sig !== builtSig) {
      /* 같은 책장의 기록이 바뀜 — 연도 묶음과 펼침 상태를 다시 맞춘다 */
      var prev = {};
      for (var i = 0; i < groups.length; i++) prev[groups[i].key] = { open: groups[i].open, shown: groups[i].shown };
      records = recs;
      var keepId = openId;
      buildGroups();
      applyPrevStates(prev);
      builtSig = sig;
      renderYears();
      if (keepId && !openId) openId = keepId;
      syncSelection();
    } else {
      records = recs;
      syncSelection();
      ensureLayout();
    }
  }
  function ensureLayout() {
    if (!spineView || spineView.hidden) return;
    if (spineView.clientWidth <= 0) return;
    var any = false;
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      if (g.built && g.open && (g.rowsDirty || g.interior.clientWidth !== lastInteriorW)) any = true;
    }
    if (groups.length && groups[0].interior) lastInteriorW = groups[0].interior.clientWidth;
    if (any) relayoutBuilt();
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
    yearsEl = el('div', 'shelf-years');
    yearsEl.id = 'spine-years';
    spineView.appendChild(yearsEl);
    spineView.hidden = true;
    listPanel.insertBefore(spineView, recordsEl);

    yearsEl.addEventListener('click', function (ev) {
      var t = ev.target;
      var b = t && t.closest ? t.closest('.spine') : null;
      if (!b || !yearsEl.contains(b)) return;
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

    window.addEventListener('resize', onWindowResize);
    window.addEventListener('orientationchange', onWindowResize);
    try {
      if (window.matchMedia) {
        var mq = window.matchMedia('(max-width: 560px)');
        if (mq.addEventListener) mq.addEventListener('change', onWindowResize);
        else if (mq.addListener) mq.addListener(onWindowResize);
      }
    } catch (e) {}
  }

  function init() {
    if (!buildSkeleton()) return;
    mobile = readMobile();
    applyMetrics();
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
