/* =========================================================
   우리 집 책장 — 이 책 읽고싶어 (2026-12-16)
   ---------------------------------------------------------
   · 첫 화면(Our Little Library)의 '이 책 읽고싶어' 카드로 들어갑니다.
   · 제목으로 책을 찾아(shelf-data.js 의 __shelf.search → 알라딘) 고른 책을
     담으면, 기본 도서관인 양천중앙도서관(lib.yangcheon.or.kr)에서
     청구기호·자료실·대출 상태를 자동으로 조회해 보여 줍니다.
   · 도서관 검색 페이지는 CORS 를 열어 주지 않습니다. 책장이 알라딘을 읽을 때
     쓰는 것과 같은 r.jina.ai 경유(원문 HTML 모드)로 받아 브라우저에서
     DOMParser 로 파싱합니다. (r.jina.ai 는 분당 20회 제한이라 요청 간격을 둡니다.)
   · 담은 책은 ① 이 기기 localStorage ② 가족 공용 Supabase
     (family_state 테이블의 reading_wishlist 행)에 저장합니다.
     아이들 책장 기록이 들어 있는 reading_shelf 행은 건드리지 않습니다.
   ========================================================= */
(function () {
  'use strict';

  var SB_URL = 'https://xuzeamakhvndgxpynwql.supabase.co';
  var SB_KEY = 'sb_publishable_OZtBDZ97ar3LgKrlC6v1kw_S--2E1Vk';
  var TABLE = 'family_state';
  var ROW = 'reading_wishlist';
  var LS_KEY = 'reading-wishlist:v1';

  var LIB = 'https://lib.yangcheon.or.kr/main/site/search/bookSearch.do';
  var PROXY = 'https://r.jina.ai/';
  var CENTRAL = 'MH';
  var CENTRAL_NAME = '양천중앙도서관';

  var BRANCH = {
    MA: '갈산도서관', MB: '목마교육도서관', MC: '방아다리문학도서관', MD: '신월음악도서관',
    ME: '영어특성화도서관', MF: '해맞이역사도서관', MG: '개울건강도서관', SG: '미감도서관',
    MH: '양천중앙도서관', SA: '고운달작은도서관', SB: '고운맘작은도서관', SC: '신월3북카페',
    SD: '목3북카페', SF: '목2북카페', SH: '신정3북카페', SK: '그린나래미술도서관',
    SM: '모새미작은도서관', UA: '목1동 도서방', UB: '새아름작은도서관', UD: '신정6동 도서방',
    UE: '신정7동 도서방', FA: '스마트도서관'
  };

  var MIN_GAP = 1800;       /* 도서관 조회 요청 사이 최소 간격 (ms) */
  var FETCH_MS = 14000;     /* 한 번의 경유 요청 최대 대기 */
  var PUSH_DEBOUNCE = 900;
  var POLL_MS = 25000;

  var items = {};           /* id -> item */
  var dirty = false, pushing = false, pushTimer = null, lastRev = null;
  var searchSeq = 0;
  var libChain = Promise.resolve();
  var lastLibAt = 0;

  /* ---------- 작은 도우미 ---------- */
  function el(id) { return document.getElementById(id); }
  function nowMs() { return Date.now(); }
  function nowIso() { return new Date().toISOString(); }

  function cleanText(s) {
    return String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  }

  function normIsbn(t) {
    return String(t || '').replace(/[^0-9Xx]/g, '').toUpperCase();
  }

  function toIsbn13(t) {
    var s = normIsbn(t);
    if (/^[0-9]{9}[0-9X]$/.test(s)) {
      var core = '978' + s.slice(0, 9);
      var sum = 0;
      for (var i = 0; i < 12; i++) sum += Number(core.charAt(i)) * (i % 2 ? 3 : 1);
      return core + ((10 - (sum % 10)) % 10);
    }
    return s;
  }

  function normTitle(t) {
    return String(t || '').toLowerCase().replace(/[^0-9a-z\uAC00-\uD7A3]/g, '');
  }

  function keyOf(book) {
    var isbn = toStrictIsbn(book && book.isbn);
    if (isbn) return 'i:' + isbn;
    var t = normTitle(book && book.title);
    return t ? 't:' + t : 'x:' + nowMs();
  }

  function toStrictIsbn(v) {
    var s = toIsbn13(v);
    return /^(97[89][0-9]{10}|[0-9]{9}[0-9X])$/.test(s) ? s : '';
  }

  function byline(book) {
    var parts = [];
    if (book.author) parts.push(String(book.author));
    if (book.publisher) parts.push(String(book.publisher));
    return parts.join(' · ');
  }

  function isAvailable(status) {
    return /대출\s*가능|비치|이용가능/.test(String(status || ''));
  }

  /* 양천구립도서관 검색은 작은따옴표(')가 들어간 검색어를 'Bad Request'로 돌려보냅니다.
     (예: Charlotte's Web) 그래서 검색어에서 따옴표·역슬래시를 먼지 털어 냅니다. */
  function safeQuery(t) {
    return cleanText(String(t || '').replace(/['"\\<>]/g, '')).slice(0, 50);
  }

  /* ---------- 저장 ---------- */
  function loadLocal() {
    try {
      var raw = window.localStorage.getItem(LS_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && data.items && typeof data.items === 'object') {
        Object.keys(data.items).forEach(function (id) {
          var it = normalize(data.items[id]);
          if (it && it.id) items[it.id] = it;
        });
      }
      if (data && data.rev) lastRev = data.rev;
    } catch (e) { /* 저장된 값이 깨졌으면 빈 목록으로 시작 */ }
  }

  function saveLocal() {
    try {
      window.localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, savedAt: nowIso(), rev: lastRev, items: items }));
    } catch (e) { /* 사생활 보호 모드 등 저장 불가 시 화면은 그대로 동작 */ }
  }

  function normalize(inc) {
    if (!inc || typeof inc !== 'object') return null;
    var lib = inc.lib && typeof inc.lib === 'object' ? inc.lib : { state: 'pending', at: Number(inc.updatedAt || 0) };
    return {
      id: String(inc.id || ''),
      title: String(inc.title || ''),
      author: String(inc.author || ''),
      publisher: String(inc.publisher || ''),
      isbn: String(inc.isbn || ''),
      cover: String(inc.cover || ''),
      addedAt: Number(inc.addedAt || inc.updatedAt || nowMs()),
      updatedAt: Number(inc.updatedAt || nowMs()),
      deleted: !!inc.deleted,
      lib: {
        state: String(lib.state || 'pending'),
        callNo: lib.callNo ? String(lib.callNo) : '',
        place: lib.place ? String(lib.place) : '',
        loan: lib.loan ? String(lib.loan) : '',
        register: lib.register ? String(lib.register) : '',
        branch: lib.branch ? String(lib.branch) : '',
        copies: Number(lib.copies || 0) || 0,
        available: Number(lib.available || 0) || 0,
        others: Array.isArray(lib.others) ? lib.others.slice(0, 6).map(function (o) {
          return { name: String(o && o.name || ''), loan: String(o && o.loan || ''), mgc: String(o && o.mgc || '') };
        }) : [],
        query: lib.query ? String(lib.query) : '',
        message: lib.message ? String(lib.message) : '',
        at: Number(lib.at || 0)
      }
    };
  }

  /* ---------- 가족 공용 동기화 (reading_wishlist 행만) ---------- */
  function sbHeaders(extra) {
    var h = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY };
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; reject(new Error('시간 초과')); } }, ms || 10000);
      promise.then(function (v) { if (!done) { done = true; clearTimeout(t); resolve(v); } },
        function (e) { if (!done) { done = true; clearTimeout(t); reject(e); } });
    });
  }

  function pullRemote() {
    var url = SB_URL + '/rest/v1/' + TABLE + '?id=eq.' + encodeURIComponent(ROW) + '&select=data,updated_at';
    return withTimeout(fetch(url, { headers: sbHeaders(), cache: 'no-store' }), 10000)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (rows) {
        var row = rows && rows[0];
        if (!row || !row.data) return false;
        var changed = applyRemote(row.data);
        if (changed) { saveLocal(); render(); }
        return changed;
      })
      .catch(function () { return false; });
  }

  function applyRemote(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.items)) return false;
    var changed = false;
    data.items.forEach(function (inc) {
      if (!inc || !inc.id) return;
      var cur = items[inc.id];
      var incU = Number(inc.updatedAt || 0);
      if (!cur || incU > Number(cur.updatedAt || 0)) {
        var it = normalize(inc);
        if (it && it.id) { items[it.id] = it; changed = true; }
      }
    });
    if (data._rev) lastRev = String(data._rev);
    return changed;
  }

  function pushNow() {
    if (pushing) { dirty = true; return Promise.resolve(false); }
    pushing = true;
    dirty = false;
    var rev = nowIso();
    var payload = {
      _rev: rev,
      app: 'reading-shelf-wishlist',
      updatedAt: rev,
      items: Object.keys(items).map(function (id) { return items[id]; })
    };
    var body = JSON.stringify([{ id: ROW, data: payload, updated_at: rev }]);
    return withTimeout(fetch(SB_URL + '/rest/v1/' + TABLE, {
      method: 'POST',
      headers: sbHeaders({ 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: body
    }), 14000).then(function (res) {
      pushing = false;
      if (!res.ok) { dirty = true; return false; }
      lastRev = rev;
      saveLocal();
      return true;
    }, function () {
      pushing = false;
      dirty = true;
      return false;
    });
  }

  function pushSoon(delay) {
    dirty = true;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { if (dirty) pushNow(); }, typeof delay === 'number' ? delay : PUSH_DEBOUNCE);
  }

  function startLoops() {
    setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      if (dirty) pushNow(); else pullRemote();
    }, POLL_MS);
    window.addEventListener('focus', function () { if (!dirty) pullRemote(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible' && !dirty) pullRemote();
    });
  }

  /* ---------- 도서관 조회 ---------- */
  function libGate(fn) {
    var run = libChain.then(function () {
      var wait = Math.max(0, MIN_GAP - (nowMs() - lastLibAt));
      return new Promise(function (r) { setTimeout(r, wait); }).then(function () {
        lastLibAt = nowMs();
        return fn();
      });
    });
    libChain = run.catch(function () {});
    return run;
  }

  function fetchText(url, headers, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var ctrl = null;
      try { if (window.AbortController) ctrl = new AbortController(); } catch (e) {}
      var opts = { cache: 'no-store' };
      if (headers) opts.headers = headers;
      if (ctrl) opts.signal = ctrl.signal;
      var timer = setTimeout(function () {
        if (done) return;
        done = true;
        if (ctrl) { try { ctrl.abort(); } catch (e2) {} }
        reject(new Error('도서관 응답이 너무 늦어요'));
      }, ms || FETCH_MS);
      fetch(url, opts).then(function (res) {
        if (res.status === 429) throw new Error('429');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      }).then(function (txt) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(txt);
      }, function (err) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(err);
      });
    });
  }

  /* 양천구립도서관 검색 페이지 (CORS 없음) → r.jina.ai 경유로 원문 HTML */
  function fetchLibraryHtml(url) {
    return libGate(function () {
      return fetchText(PROXY + url, { 'x-respond-with': 'html' }, FETCH_MS);
    });
  }

  function searchUrl(params) {
    return LIB + '?' + params;
  }

  function parseLibraryHtml(html) {
    var text = String(html || '');
    if (!text || text.length < 500) {
      if (/Bad Request|에러페이지/.test(text)) throw new Error('도서관이 검색어를 받지 못했어요');
      throw new Error('도서관 응답이 비어 있어요');
    }
    if (/일시적 오류가 발생했습니다/.test(text) && text.indexOf('book_area') === -1) {
      throw new Error('도서관이 잠시 응답하지 않았어요');
    }
    var doc;
    try { doc = new DOMParser().parseFromString(text, 'text/html'); } catch (e) { throw new Error('도서관 페이지를 읽지 못했어요'); }
    if (!doc || !doc.body) throw new Error('도서관 페이지를 읽지 못했어요');

    var rows = [];
    var nodes = doc.querySelectorAll('.book_area .book_info');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var rec = {
        mgc: String(node.getAttribute('data-mgc') || ''),
        isbn: normIsbn(node.getAttribute('data-isbn') || ''),
        title: cleanText(node.getAttribute('data-ti') || ''),
        status: '', callNo: '', place: '', year: ''
      };
      var st = node.querySelector('.book_status');
      if (st) rec.status = cleanText(st.textContent);
      var dls = node.querySelectorAll('.list_area dl');
      for (var j = 0; j < dls.length; j++) {
        var dt = dls[j].querySelector('dt');
        var dd = dls[j].querySelector('dd');
        if (!dt || !dd) continue;
        var k = cleanText(dt.textContent);
        var v = cleanText(dd.textContent);
        if (k === '청구기호') rec.callNo = v;
        else if (k === '자료위치') rec.place = v;
        else if (k === '발행년') rec.year = v;
        else if (k === '등록번호') rec.register = v;
      }
      var sp = node.querySelector('.tit span');
      rec.branch = sp ? cleanText(sp.textContent).replace(/^\[/, '').replace(/\]$/, '') : (BRANCH[rec.mgc] || '');
      rows.push(rec);
    }

    var looksLikeLibrary = !!doc.querySelector('.ndls_result') || /bookSearch|searchList/.test(text);
    if (!rows.length && !looksLikeLibrary) throw new Error('도서관 페이지를 읽지 못했어요');
    return rows;
  }

  function libSearchByIsbn(isbn) {
    var qs = 'cmd_name=bookandnonbooksearch&search_type=detail&detail=ok&search_isbn_issn=' +
      encodeURIComponent(isbn) + '&use_facet=N&page_cnt=20';
    return fetchLibraryHtml(searchUrl(qs)).then(parseLibraryHtml);
  }

  function libSearchByTitle(title, code) {
    var qs = 'cmd_name=bookandnonbooksearch&search_type=detail' +
      '&search_item=search_title&search_txt=' + encodeURIComponent(safeQuery(title)) +
      '&page_cnt=20' + (code ? '&manage_code=' + code : '');
    return fetchLibraryHtml(searchUrl(qs)).then(parseLibraryHtml);
  }

  function decide(rows, query) {
    var mine = rows.filter(function (r) { return r.mgc === CENTRAL; });
    if (mine.length) {
      var avail = mine.filter(function (r) { return isAvailable(r.status); });
      var hit = avail[0] || mine[0];
      return {
        state: 'ok',
        callNo: hit.callNo,
        place: hit.place,
        loan: hit.status,
        register: hit.register || '',
        branch: hit.branch || CENTRAL_NAME,
        copies: mine.length,
        available: avail.length,
        query: query || '',
        at: nowMs()
      };
    }
    var seen = {};
    var others = [];
    rows.forEach(function (r) {
      var name = r.branch || BRANCH[r.mgc] || r.mgc;
      if (!name || seen[name]) return;
      seen[name] = 1;
      others.push({ name: name, loan: r.status || '', mgc: r.mgc });
    });
    return {
      state: others.length ? 'other' : 'missing',
      others: others,
      query: query || '',
      at: nowMs()
    };
  }

  /* 양천중앙도서관 → 없으면 양천구립도서관 전체 순서로 찾는다 */
  function findAtCentral(book) {
    var title = cleanText(book && book.title);
    var isbn = toStrictIsbn(book && book.isbn);

    function tryTitle(code) {
      var q = safeQuery(title);
      return libSearchByTitle(q, code).then(function (rows) {
        if (rows.length || !/\s/.test(q)) return rows;
        return libSearchByTitle(q.replace(/\s+/g, ''), code);   /* 띄어쓰기 무시 재시도 */
      });
    }

    var first = isbn
      ? libSearchByIsbn(isbn).catch(function () { return null; })
      : Promise.resolve(null);

    return first.then(function (rowsByIsbn) {
      if (rowsByIsbn && rowsByIsbn.length) return decide(rowsByIsbn, title);
      return tryTitle(CENTRAL).then(function (rowsMh) {
        if (rowsMh.length) return decide(rowsMh, title);
        return tryTitle('').then(function (rowsAll) { return decide(rowsAll, title); });
      });
    });
  }

  function lookupOne(item, hintBook) {
    item.lib = { state: 'pending', at: nowMs(), query: cleanText(item.title) };
    item.updatedAt = nowMs();
    saveLocal();
    render();
    var book = hintBook || item;
    return findAtCentral(book).then(function (res) {
      item.lib = res;
      item.updatedAt = nowMs();
      saveLocal();
      render();
      pushSoon(400);
      toast(libSummary(res));
    }, function (err) {
      var msg = String(err && err.message || err || '');
      item.lib = {
        state: 'error',
        message: msg === '429' ? '도서관 조회가 잠시 제한됐어요 (1분 뒤 다시)' : (msg || '조회 실패'),
        at: nowMs(),
        query: cleanText(item.title)
      };
      item.updatedAt = nowMs();
      saveLocal();
      render();
      pushSoon(400);
      toast('도서관 조회를 못 했어요 · 상태 새로고침으로 다시 시도해 주세요');
    });
  }

  /* ---------- 화면 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = el('toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    t.classList.add('toast-in');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; t.classList.remove('toast-in'); }, 2400);
  }

  function setStatus(msg) {
    var s = el('wish-status');
    if (!s) return;
    s.textContent = msg || '';
    s.hidden = !msg;
  }

  function coverNode(cover, title) {
    var box = document.createElement('span');
    box.className = 'cover';
    if (cover) {
      var img = document.createElement('img');
      img.alt = '';
      img.loading = 'lazy';
      img.src = cover;
      img.addEventListener('error', function () {
        if (img.parentNode) img.parentNode.removeChild(img);
        box.textContent = coverLabel(title);
      });
      box.appendChild(img);
    } else {
      box.textContent = coverLabel(title);
    }
    return box;
  }

  function coverLabel(title) {
    return String(title || '').replace(/\s+/g, ' ').trim().slice(0, 6).trim();
  }

  function renderResults(list) {
    var out = el('wish-results');
    if (!out) return;
    out.innerHTML = '';
    list.forEach(function (book) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'whit';
      btn.dataset.key = keyOf(book);

      var body = document.createElement('span');
      body.className = 'whit-body';
      var t = document.createElement('span');
      t.className = 'whit-title';
      t.textContent = book.title || '';
      body.appendChild(t);
      var line = byline(book);
      if (line) {
        var b = document.createElement('span');
        b.className = 'whit-byline';
        b.textContent = line;
        body.appendChild(b);
      }

      var add = document.createElement('span');
      add.className = 'whit-add';
      add.textContent = '담기';

      btn.appendChild(coverNode(book.cover, book.title));
      btn.appendChild(body);
      btn.appendChild(add);
      btn.addEventListener('click', function () { addBook(book); });

      li.appendChild(btn);
      out.appendChild(li);
    });
    refreshResultStates();
  }

  function refreshResultStates() {
    var out = el('wish-results');
    if (!out) return;
    Array.prototype.forEach.call(out.querySelectorAll('.whit'), function (btn) {
      var id = btn.dataset.key;
      var has = !!(id && items[id] && !items[id].deleted);
      btn.classList.toggle('is-added', has);
      var badge = btn.querySelector('.whit-add');
      if (badge) badge.textContent = has ? '담음' : '담기';
    });
  }

  function liveItems() {
    return Object.keys(items).map(function (id) { return items[id]; })
      .filter(function (it) { return it && !it.deleted; })
      .sort(function (a, b) { return (b.addedAt || 0) - (a.addedAt || 0); });
  }

  function libRow(label, value, cls) {
    var row = document.createElement('div');
    row.className = 'witem-row';
    var k = document.createElement('span');
    k.className = 'k';
    k.textContent = label;
    var v = document.createElement('span');
    v.className = 'v' + (cls ? ' ' + cls : '');
    v.textContent = value;
    row.appendChild(k);
    row.appendChild(v);
    return row;
  }

  function libLink(title) {
    var a = document.createElement('a');
    a.className = 'witem-link';
    a.href = searchUrl('cmd_name=bookandnonbooksearch&search_type=detail&search_item=search_title&search_txt=' + encodeURIComponent(safeQuery(title)));
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = '양천구립도서관 검색에서 보기 ↗';
    return a;
  }

  function buildItem(it) {
    var li = document.createElement('li');
    li.className = 'witem';
    li.dataset.id = it.id;

    var main = document.createElement('div');
    main.className = 'witem-main';
    var text = document.createElement('div');
    var t = document.createElement('div');
    t.className = 'witem-title';
    t.textContent = it.title || '';
    var by = document.createElement('div');
    by.className = 'witem-byline';
    by.textContent = byline(it);
    text.appendChild(t);
    if (by.textContent) text.appendChild(by);
    main.appendChild(coverNode(it.cover, it.title));
    main.appendChild(text);
    li.appendChild(main);

    var lib = document.createElement('div');
    lib.className = 'witem-lib';
    var state = it.lib && it.lib.state || 'pending';

    if (state === 'pending') {
      var p = document.createElement('div');
      p.className = 'witem-pending';
      p.textContent = CENTRAL_NAME + '에서 찾는 중이에요…';
      lib.appendChild(p);
    } else if (state === 'ok') {
      lib.appendChild(libRow('청구기호', it.lib.callNo || '확인 필요', 'callno'));
      if (it.lib.place) lib.appendChild(libRow('자료실', it.lib.place));
      var loanCls = isAvailable(it.lib.loan) ? 'ok' : (/예약|대출중|대출 불가/.test(it.lib.loan || '') ? 'busy' : '');
      lib.appendChild(libRow('대출', it.lib.loan || '확인 필요', 'loan ' + loanCls));
      if (it.lib.copies > 1) {
        var note = document.createElement('div');
        note.className = 'witem-note';
        note.textContent = CENTRAL_NAME + ' 소장 ' + it.lib.copies + '권 · 대출 가능 ' + (it.lib.available || 0) + '권';
        lib.appendChild(note);
      }
      if (it.lib.at) {
        var when = document.createElement('div');
        when.className = 'witem-note';
        when.textContent = '조회 ' + shortWhen(it.lib.at);
        lib.appendChild(when);
      }
    } else if (state === 'other') {
      var miss = document.createElement('div');
      miss.className = 'witem-note';
      miss.textContent = CENTRAL_NAME + ' 미소장';
      lib.appendChild(miss);
      var names = (it.lib.others || []).map(function (o) { return o.name; });
      if (names.length) {
        var other = document.createElement('div');
        other.className = 'witem-row';
        var k = document.createElement('span');
        k.className = 'k';
        k.textContent = '다른 곳';
        var v = document.createElement('span');
        v.className = 'v';
        v.textContent = names.slice(0, 3).join(' · ') + (names.length > 3 ? ' 외 ' + (names.length - 3) + '곳' : '');
        other.appendChild(k);
        other.appendChild(v);
        lib.appendChild(other);
      }
      lib.appendChild(libLink(it.title));
    } else if (state === 'missing') {
      var miss2 = document.createElement('div');
      miss2.className = 'witem-note';
      miss2.textContent = CENTRAL_NAME + ' 미소장 · 양천구립도서관 어디에도 없어요';
      lib.appendChild(miss2);
      lib.appendChild(libLink(it.title));
    } else {
      var errNote = document.createElement('div');
      errNote.className = 'witem-note';
      errNote.textContent = '도서관 조회를 못 했어요. ' + (it.lib && it.lib.message ? '(' + it.lib.message + ')' : '');
      lib.appendChild(errNote);
      lib.appendChild(libLink(it.title));
    }
    li.appendChild(lib);

    var actions = document.createElement('div');
    actions.className = 'witem-actions';
    var again = document.createElement('button');
    again.type = 'button';
    again.textContent = state === 'pending' ? '다시 조회' : '상태 새로고침';
    again.addEventListener('click', function () {
      lookupOne(it);
      toast('청구기호·대출 상태를 다시 찾고 있어요');
    });
    var del = document.createElement('button');
    del.type = 'button';
    del.className = 'witem-del';
    del.textContent = '삭제';
    del.addEventListener('click', function () { removeItem(it); });
    actions.appendChild(again);
    actions.appendChild(del);
    li.appendChild(actions);

    return li;
  }

  /* 조회 결과를 토스트 한 줄로도 알려 준다 (목록이 화면 아래에 있을 때 바로 보이도록) */
  function libSummary(lib) {
    if (!lib) return '';
    if (lib.state === 'ok') {
      var parts = [];
      if (lib.callNo) parts.push(lib.callNo);
      var place = String(lib.place || '').replace(/^\[[^\]]*\]\s*/, '');
      if (place) parts.push(place);
      if (lib.loan) parts.push(String(lib.loan).replace(/\([^)]*\)/g, '').trim());
      return parts.join(' · ');
    }
    if (lib.state === 'other' || lib.state === 'missing') return CENTRAL_NAME + ' 미소장';
    return '도서관 조회를 못 했어요';
  }

  function shortWhen(ms) {
    var d = new Date(Number(ms));
    if (isNaN(d.getTime())) return '';
    var pad = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function render() {
    var out = el('wish-items');
    if (!out) return;
    var list = liveItems();
    out.innerHTML = '';
    list.forEach(function (it) { out.appendChild(buildItem(it)); });
    var count = el('wish-count');
    if (count) count.textContent = String(list.length);
    var empty = el('wish-empty');
    if (empty) empty.hidden = list.length > 0;
    var refresh = el('wish-refresh');
    if (refresh) refresh.hidden = list.length === 0;
    refreshResultStates();
  }

  /* ---------- 동작 ---------- */
  function openPanel() {
    var panel = el('wish-panel');
    if (!panel) return;
    panel.hidden = false;
    document.body.classList.add('wish-view');
    var picker = el('child-picker');
    if (picker) picker.hidden = true;
    window.scrollTo(0, 0);
    setTimeout(function () { var q = el('wish-q'); if (q && !q.value) q.focus(); }, 80);
    if (!lastRev) pullRemote();
    reviveStalePending();
  }

  /* 다른 기기에서 '찾는 중' 상태로 저장된 채 끝난 책은 다시 찾아 준다 */
  function reviveStalePending() {
    var stale = liveItems().filter(function (it) {
      return it.lib && it.lib.state === 'pending' && (!it.lib.at || nowMs() - it.lib.at > 10000);
    });
    if (!stale.length) return;
    var i = 0;
    (function next() {
      if (i >= stale.length) return;
      var it = stale[i++];
      lookupOne(it).then(function () {
        it.updatedAt = nowMs();
        saveLocal();
        render();
        next();
      }, next);
    })();
  }

  function closePanel() {
    var panel = el('wish-panel');
    if (panel) panel.hidden = true;
    document.body.classList.remove('wish-view');
    var picker = el('child-picker');
    if (picker) picker.hidden = false;
    var back = el('wishlist');
    if (back) back.focus();
  }

  function runSearch(q) {
    var out = el('wish-results');
    if (out) out.innerHTML = '';
    var shelf = window.__shelf;
    if (!shelf || typeof shelf.search !== 'function') {
      setStatus('검색을 준비하는 중이에요. 잠시 뒤 다시 눌러 주세요.');
      return;
    }
    var seq = ++searchSeq;
    setStatus('‘' + q + '’ 찾는 중이에요…');
    shelf.search(q, 12, '').then(function (list) {
      if (seq !== searchSeq) return;
      list = list || [];
      if (!list.length) {
        setStatus('‘' + q + '’ 검색 결과가 없어요. 다른 제목으로 찾아보세요.');
        return;
      }
      setStatus('');
      renderResults(list);
    }, function (err) {
      if (seq !== searchSeq) return;
      setStatus('검색에 실패했어요. 잠시 뒤 다시 해 보세요.' + (err && err.message ? ' (' + err.message + ')' : ''));
    });
  }

  function addBook(book) {
    if (!book || !book.title) return;
    var id = keyOf(book);
    var cur = items[id];
    if (cur && !cur.deleted) {
      if (cur.lib && cur.lib.state === 'error') { lookupOne(cur); toast('청구기호를 다시 찾고 있어요'); return; }
      var target = document.querySelector('.witem[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
      if (target && target.scrollIntoView) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      toast('이미 담은 책이에요');
      return;
    }
    var now = nowMs();
    var it = normalize({
      id: id,
      title: cleanText(book.title),
      author: cleanText(book.author),
      publisher: cleanText(book.publisher),
      isbn: toStrictIsbn(book.isbn) || cleanText(book.isbn),
      cover: String(book.cover || ''),
      addedAt: now,
      updatedAt: now,
      lib: { state: 'pending', at: now, query: cleanText(book.title) }
    });
    items[id] = it;
    saveLocal();
    render();
    pushSoon();
    toast('읽고 싶은 책에 담았어요');
    lookupOne(it, {
      title: book.title,
      isbn: book.isbn,
      author: book.author,
      publisher: book.publisher
    });
  }

  function removeItem(it) {
    if (!it) return;
    it.deleted = true;
    it.updatedAt = nowMs();
    saveLocal();
    render();
    pushSoon();
    toast('목록에서 지웠어요');
  }

  function refreshAll() {
    var list = liveItems().filter(function (it) { return !it.lib || it.lib.state !== 'pending'; });
    if (!list.length) return;
    setStatus('담은 책 ' + list.length + '권의 대출 상태를 다시 확인하고 있어요…');
    var i = 0;
    function next() {
      if (i >= list.length) { setStatus(''); toast('대출 상태를 새로 확인했어요'); return; }
      var it = list[i++];
      it.lib = { state: 'pending', at: nowMs(), query: cleanText(it.title) };
      render();
      findAtCentral(it).then(function (res) {
        it.lib = res;
        it.updatedAt = nowMs();
        saveLocal();
        render();
        pushSoon(1500);
        next();
      }, function (err) {
        var msg = String(err && err.message || err || '');
        it.lib = { state: 'error', message: msg === '429' ? '도서관 조회가 잠시 제한됐어요 (1분 뒤 다시)' : (msg || '조회 실패'), at: nowMs() };
        it.updatedAt = nowMs();
        saveLocal();
        render();
        if (msg === '429') { setStatus(''); toast('도서관 조회가 잠시 제한됐어요. 1분 뒤 다시 시도해 주세요'); return; }
        next();
      });
    }
    next();
  }

  function bindUI() {
    var card = el('wishlist');
    if (card) card.addEventListener('click', openPanel);
    var back = el('wish-back');
    if (back) back.addEventListener('click', closePanel);

    var form = el('wish-search');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var q = cleanText(el('wish-q') ? el('wish-q').value : '');
        if (!q) { var input = el('wish-q'); if (input) input.focus(); return; }
        runSearch(q);
      });
    }

    var refresh = el('wish-refresh');
    if (refresh) refresh.addEventListener('click', refreshAll);

    var picker = el('child-picker');
    if (picker && window.MutationObserver) {
      new MutationObserver(function () {
        var panel = el('wish-panel');
        if (!panel || panel.hidden) return;
        if (!picker.hidden) {          /* 다른 경로로 첫 화면으로 돌아왔을 때 */
          panel.hidden = true;
          document.body.classList.remove('wish-view');
        }
      }).observe(picker, { attributes: true, attributeFilter: ['hidden'] });
    }
  }

  function start() {
    if (!el('wish-panel')) return;
    loadLocal();
    bindUI();
    render();
    pullRemote().then(function (changed) {
      if (changed) render();
      /* 처음 들어온 기기: 로컬에 아무것도 없으면 서버 값이 곧 목록이다 */
    });
    startLoops();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
