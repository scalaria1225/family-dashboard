/* =========================================================
   우리 집 책장 — 책 장바구니 (2026-12-16)
   ---------------------------------------------------------
   · 첫 화면(Our Little Library)의 '책 장바구니' 카드로 들어갑니다.
   · 검색은 알라딘이 아니라 **양천중앙도서관(lib.yangcheon.or.kr) 통합검색**을
     직접 부릅니다. manage_code=MH 로 중앙도서관 소장 자료만 받아, 제목·저자·
     출판사·표지·청구기호·자료실·대출 상태를 그대로 보여 줍니다.
   · 도서관 검색 페이지는 CORS 를 열어 주지 않습니다. r.jina.ai 경유(원문 HTML
     모드)로 받아 브라우저에서 DOMParser 로 파싱합니다.
     (r.jina.ai 는 분당 20회 제한이라 요청 간격을 둡니다.)
   · '담기'를 누르면 검색 때 이미 받아 둔 청구기호·자료실·대출 상태가 그대로
     장바구니에 들어갑니다. 도서관을 다시 부르지 않아 곧바로 담깁니다.
   · 담은 책은 ① 이 기기 localStorage ② 가족 공용 Supabase
     (family_state 테이블의 reading_wishlist 행)에 저장합니다.
     아이들 책장 기록이 들어 있는 reading_shelf 행은 건드리지 않습니다.

   2026-12-16 고친 것
   · '양천중앙도서관 소장 4권 · 대출 가능 3권' 오표시 — 제목 검색 결과에는
     '수학과 문화 그리고 예술', '예술을 꿀꺽 삼킨 과학'처럼 비슷한 다른 책도
     함께 오는데, 예전 코드는 중앙도서관([중앙]) 행을 전부 같은 책의 복본으로
     세어 권수를 부풀렸습니다. 이제 같은 책(같은 서지·ISBN)의 행만 세고,
     한 권뿐이면 권수 줄을 아예 쓰지 않습니다.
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
  var PAGE_CNT = 30;

  var BRANCH = {
    MA: '갈산도서관', MB: '목마교육도서관', MC: '방아다리문학도서관', MD: '신월음악도서관',
    ME: '영어특성화도서관', MF: '해맞이역사도서관', MG: '개울건강도서관', SG: '미감도서관',
    MH: '양천중앙도서관', SA: '고운달작은도서관', SB: '고운맘작은도서관', SC: '신월3북카페',
    SD: '목3북카페', SF: '목2북카페', SH: '신정3북카페', SK: '그린나래미술도서관',
    SM: '모새미작은도서관', UA: '목1동 도서방', UB: '새아름작은도서관', UD: '신정6동 도서방',
    UE: '신정7동 도서방', FA: '스마트도서관'
  };

  var MIN_GAP = 1800;       /* 도서관 조회 요청 사이 최소 간격 (ms) */
  var FETCH_MS = 16000;     /* 한 번의 경유 요청 최대 대기 */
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

  /* 도서관 저자 표기 '린 갬웰 지음 ; 김수환 옮김' → '린 갬웰 · 김수환' */
  function cleanAuthor(s) {
    var flat = cleanText(String(s || '').replace(/\[[^\]]*\]/g, ' ').replace(/\s*;+\s*/g, ' · '));
    var parts = flat.split('·').map(function (p) {
      return cleanText(p)
        .replace(/(지음|옮김|엮음|공저|감수|해설|지은이|글|그림|저)$/, '')
        .trim();
    }).filter(function (p) { return !!p; });
    return parts.join(' · ');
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
        ver: Number(lib.ver || 0) || 0,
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

  /* 검색 결과 한 줄(.book_area) = 도서관이 가진 책 한 건.
     제목·저자·출판사·표지·청구기호·자료실·대출 상태·서지키(rk)·등록번호를 뽑는다. */
  function parseLibraryPage(html) {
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

    var total = 0;
    var totalEl = doc.querySelector('.ndls_result .tp_box .txt span');
    if (totalEl) {
      var tm = cleanText(totalEl.textContent).match(/([0-9,]+)/);
      if (tm) total = Number(tm[1].replace(/,/g, '')) || 0;
    }

    var rows = [];
    var areas = doc.querySelectorAll('.book_list2 .book_area');
    if (!areas.length) areas = doc.querySelectorAll('.book_area');
    for (var i = 0; i < areas.length; i++) {
      var area = areas[i];
      var info = area.querySelector('.book_info');
      if (!info) continue;
      var rec = {
        mgc: String(info.getAttribute('data-mgc') || ''),
        rk: String(info.getAttribute('data-rk') || ''),
        reg: String(info.getAttribute('data-brn') || ''),
        isbn: normIsbn(info.getAttribute('data-isbn') || ''),
        title: cleanText(info.getAttribute('data-ti') || ''),
        year: String(info.getAttribute('data-yr') || ''),
        author: '', publisher: '', status: '', callNo: '', place: '', register: '', cover: ''
      };

      var st = area.querySelector('.book_status .activity') || area.querySelector('.book_status .inactive') ||
        area.querySelector('.book_status');
      if (st) rec.status = cleanText(st.textContent);

      var dls = area.querySelectorAll('.list_area dl');
      for (var j = 0; j < dls.length; j++) {
        var dt = dls[j].querySelector('dt');
        var dd = dls[j].querySelector('dd');
        if (!dt || !dd) continue;
        var k = cleanText(dt.textContent);
        var v = cleanText(dd.textContent);
        if (k === '저자') rec.author = v;
        else if (k === '발행처') rec.publisher = v;
        else if (k === '청구기호') rec.callNo = v;
        else if (k === '자료위치') rec.place = v;
        else if (k === '발행년') rec.year = v;
        else if (k === '등록번호') rec.register = v;
      }
      if (!rec.register) rec.register = rec.reg;

      var img = area.querySelector('img.book_image');
      if (img) {
        var src = String(img.getAttribute('src') || '');
        if (src && !/noimg/i.test(src)) rec.cover = src;
      }

      var titA = area.querySelector('.tit a');
      if (!rec.title && titA) rec.title = cleanText(titA.textContent).replace(/^\[[^\]]*\]\s*/, '');

      if (rec.title || rec.isbn) rows.push(rec);
    }

    var looksLikeLibrary = !!doc.querySelector('.ndls_result') || /bookSearch|book_list2/.test(text);
    if (!rows.length && !looksLikeLibrary) throw new Error('도서관 페이지를 읽지 못했어요');
    return { rows: rows, total: total || rows.length };
  }

  function libSearchTitle(title, code, pageCnt) {
    var qs = 'cmd_name=bookandnonbooksearch&search_type=detail' +
      '&search_item=search_title&search_txt=' + encodeURIComponent(safeQuery(title)) +
      '&page_cnt=' + (pageCnt || PAGE_CNT) + (code ? '&manage_code=' + code : '');
    return fetchLibraryHtml(searchUrl(qs)).then(parseLibraryPage);
  }

  function libSearchIsbn(isbn) {
    var qs = 'cmd_name=bookandnonbooksearch&search_type=detail&detail=ok&search_isbn_issn=' +
      encodeURIComponent(isbn) + '&use_facet=N&page_cnt=40';
    return fetchLibraryHtml(searchUrl(qs)).then(parseLibraryPage);
  }

  /* 검색어 → 양천중앙도서관 소장 책 목록 */
  function searchAtCentral(q) {
    var query = safeQuery(q);
    if (!query) return Promise.resolve({ rows: [], total: 0 });

    function once(title) {
      return libSearchTitle(title, CENTRAL, PAGE_CNT).then(function (res) {
        return { res: res, title: title };
      });
    }
    return once(query).then(function (r) {
      if (r.res.rows.length || !/\s/.test(query)) return r.res;
      return libSearchTitle(query.replace(/\s+/g, ''), CENTRAL, PAGE_CNT);  /* 띄어쓰기 무시 재시도 */
    });
  }

  /* ---------- 담은 책의 청구기호·대출 상태 다시 찾기 ---------- */
  /* 같은 책인지: ISBN 이 같거나, 제목이 같거나, 검색 결과 제목이 그 책 제목으로 시작 */
  function sameBook(row, book) {
    var isbn = toStrictIsbn(book && book.isbn);
    if (isbn && row.isbn && row.isbn === isbn) return 2;
    var nt = normTitle(book && book.title);
    if (!nt) return 0;
    var rt = normTitle(row.title);
    if (!rt) return 0;
    if (rt === nt) return 2;
    if (rt.indexOf(nt) === 0 || nt.indexOf(rt) === 0) return 1;
    return 0;
  }

  /* 검색 결과 여러 줄 중 '이 책'의 중앙도서관 소장본만 골라낸다.
     복본 권수는 같은 책(같은 서지키 rk)의 줄만 센다 — 다른 책을 세지 않는다. */
  function pickCopy(rows, book) {
    var scored = [];
    for (var i = 0; i < rows.length; i++) {
      var sc = sameBook(rows[i], book);
      if (sc) scored.push({ row: rows[i], sc: sc });
    }
    var pool = scored.filter(function (x) { return x.sc === 2; });
    if (!pool.length) pool = scored;
    if (!pool.length) {
      return { state: 'missing', query: cleanText(book && book.title), at: nowMs() };
    }
    var mine = pool.filter(function (x) { return x.row && String(x.row.mgc || '') === CENTRAL; });

    if (mine.length) {
      /* 같은 ISBN 의 중앙도서관 소장 기록만 복본으로 센다 (=1, =2 청구기호처럼
         권마다 서지가 따로 잡히는 도서관이라 ISBN 이 같은 줄이 곧 복본이다). */
      var hitRow = mine.filter(function (x) { return isAvailable(x.row.status); })[0] || mine[0];
      var hitIsbn = hitRow.row.isbn || '';
      var sameEdition = mine.filter(function (x) {
        return hitIsbn && x.row.isbn === hitIsbn;
      });
      if (!sameEdition.length) sameEdition = mine;
      var avail = sameEdition.filter(function (x) { return isAvailable(x.row.status); });
      var hit = hitRow.row;
      return {
        state: 'ok',
        callNo: hit.callNo,
        place: hit.place,
        loan: hit.status,
        register: hit.register || '',
        branch: CENTRAL_NAME,
        copies: sameEdition.length,
        available: avail.length,
        ver: 2,
        query: cleanText(book && book.title),
        at: nowMs()
      };
    }

    var seen = {};
    var others = [];
    pool.forEach(function (x) {
      var r = x.row;
      var name = BRANCH[r.mgc] || r.mgc;
      if (!name || seen[name]) return;
      seen[name] = 1;
      others.push({ name: name, loan: r.status || '', mgc: r.mgc });
    });
    return {
      state: others.length ? 'other' : 'missing',
      others: others,
      ver: 2,
      query: cleanText(book && book.title),
      at: nowMs()
    };
  }

  /* 양천중앙도서관 → 없으면 양천구립도서관 전체 순서로 찾는다 */
  function findAtCentral(book) {
    var title = cleanText(book && book.title);
    var isbn = toStrictIsbn(book && book.isbn);

    function byTitle(code) {
      var q = safeQuery(title);
      return libSearchTitle(q, code, 20).then(function (res) {
        if (!res.rows.length && /\s/.test(q)) return libSearchTitle(q.replace(/\s+/g, ''), code, 20);
        return res;
      });
    }

    function titleOnly() {
      return byTitle(CENTRAL).then(function (res) {
        var picked = pickCopy(res.rows, book);
        if (picked.state !== 'missing') return picked;
        return byTitle('').then(function (all) {
          var wide = pickCopy(all.rows, book);
          return wide.state === 'missing' ? picked : wide;
        }, function () { return picked; });
      });
    }

    if (!isbn) return titleOnly();
    return libSearchIsbn(isbn).then(function (res) {
      var picked = pickCopy(res.rows, book);
      if (picked.state !== 'missing') return picked;
      return titleOnly();
    }, function () { return titleOnly(); });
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

  function statusText(loan) {
    var s = cleanText(loan);
    if (!s) return '상태 확인 필요';
    if (isAvailable(s)) return '대출가능';
    if (/대출중/.test(s)) return '대출중';
    if (/불가/.test(s)) return '대출불가';
    if (/예약/.test(s)) return '예약';
    return s;
  }

  /* 검색 결과: 도서관이 준 청구기호·자료실·대출 상태를 바로 보여 준다 */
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
      btn.dataset.title = normTitle(book.title);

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

      var meta = document.createElement('span');
      meta.className = 'whit-meta';
      var lib = book.lib || {};
      if (lib.callNo) {
        var call = document.createElement('span');
        call.className = 'whit-call';
        call.textContent = lib.callNo;
        meta.appendChild(call);
      }
      if (lib.place) {
        var place = document.createElement('span');
        place.className = 'whit-place';
        place.textContent = String(lib.place).replace(/^\[[^\]]*\]\s*/, '');
        meta.appendChild(place);
      }
      if (lib.loan) {
        var badge = document.createElement('span');
        badge.className = 'whit-badge ' + (isAvailable(lib.loan) ? 'ok' : 'busy');
        badge.textContent = statusText(lib.loan);
        meta.appendChild(badge);
      }
      if (meta.childNodes.length) body.appendChild(meta);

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
    var have = {};
    liveItems().forEach(function (it) {
      if (toStrictIsbn(it.isbn)) return;      /* ISBN 이 있는 책은 위의 key 로 이미 맞춘다 */
      var n = normTitle(it.title);
      if (n) have[n] = 1;
    });
    Array.prototype.forEach.call(out.querySelectorAll('.whit'), function (btn) {
      var id = btn.dataset.key;
      var has = !!(id && items[id] && !items[id].deleted) || !!(btn.dataset.title && have[btn.dataset.title]);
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
    a.href = searchUrl('cmd_name=bookandnonbooksearch&search_type=detail&search_item=search_title&search_txt=' + encodeURIComponent(safeQuery(title)) + '&manage_code=' + CENTRAL);
    a.target = '_blank';
    a.rel = 'noopener';
    a.textContent = '양천중앙도서관 검색에서 보기 ↗';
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
      /* 복본이 두 권 이상일 때만 권수를 적는다 (같은 ISBN 의 중앙도서관 소장 기록만 센 숫자) */
      if (it.lib.ver === 2 && it.lib.copies > 1) {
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
      if (lib.loan) parts.push(statusText(lib.loan));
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
    enrichLegacy();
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

  /* 검색: 양천중앙도서관에 소장된 책만 처음부터 보여 준다 */
  function runSearch(q) {
    var out = el('wish-results');
    if (out) out.innerHTML = '';
    var seq = ++searchSeq;
    setStatus('‘' + q + '’ 양천중앙도서관에서 찾는 중이에요…');
    searchAtCentral(q).then(function (res) {
      if (seq !== searchSeq) return;
      var rows = (res && res.rows || []).filter(function (r) {
        return r && (r.mgc === CENTRAL || r.mgc === '');
      });
      if (!rows.length) {
        setStatus('양천중앙도서관에 소장된 책이 없어요');
        return;
      }
      var total = Number(res.total || rows.length);
      setStatus('‘' + q + '’ · 양천중앙도서관 ' + (total > rows.length ? '전체 ' + total + '권 중 ' + rows.length + '권' : rows.length + '권'));
      renderResults(rows.map(bookFromRow));
    }, function (err) {
      if (seq !== searchSeq) return;
      var msg = String(err && err.message || err || '');
      if (msg === '429') setStatus('도서관 검색이 잠시 제한됐어요. 1분 뒤 다시 검색해 주세요.');
      else setStatus('도서관 검색을 못 했어요. 잠시 뒤 다시 해 보세요.' + (msg ? ' (' + msg + ')' : ''));
    });
  }

  /* 도서관 검색 한 줄 → 장바구니에 담을 책 (청구기호·자료실·대출 상태 포함) */
  function bookFromRow(row) {
    return {
      title: cleanText(row.title),
      author: cleanAuthor(row.author),
      publisher: cleanText(row.publisher),
      isbn: toStrictIsbn(row.isbn) || cleanText(row.isbn),
      cover: String(row.cover || ''),
      lib: {
        state: 'ok',
        callNo: row.callNo || '',
        place: row.place || '',
        loan: row.status || '',
        register: row.register || '',
        branch: CENTRAL_NAME,
        copies: 1,
        available: isAvailable(row.status) ? 1 : 0,
        ver: 2,
        query: cleanText(row.title),
        at: nowMs()
      }
    };
  }

  function addBook(book) {
    if (!book || !book.title) return;
    var id = keyOf(book);
    var cur = items[id];
    /* ISBN 이 없는 예전 항목과 같은 책(제목 같음)이면 새로 만들지 않는다.
       ISBN 이 둘 다 있으면 판본·점자본처럼 다른 책일 수 있어 따로 담는다. */
    if (!cur || cur.deleted) {
      var nt = normTitle(book.title);
      if (nt) {
        Object.keys(items).some(function (k) {
          var x = items[k];
          if (!x || x.deleted) return false;
          if (normTitle(x.title) !== nt) return false;
          if (toStrictIsbn(x.isbn) && toStrictIsbn(book.isbn)) return false;
          cur = x;
          id = k;
          return true;
        });
      }
    }
    if (cur && !cur.deleted) {
      /* 담겨 있긴 한데 도서관 정보가 비어 있거나 예전 기준이면 지금 받은 정보로 채운다 */
      if (book.lib && book.lib.state === 'ok' && (!cur.lib || cur.lib.state !== 'ok' || Number(cur.lib.ver || 0) < 2)) {
        cur.lib = {
          state: 'ok', callNo: book.lib.callNo, place: book.lib.place, loan: book.lib.loan,
          register: book.lib.register, branch: book.lib.branch, copies: book.lib.copies || 1,
          available: book.lib.available || 0, ver: 2, query: cleanText(book.title), at: nowMs()
        };
        cur.updatedAt = nowMs();
        saveLocal();
        render();
        pushSoon();
      }
      if (cur.lib && cur.lib.state === 'error') { lookupOne(cur); toast('청구기호를 다시 찾고 있어요'); return; }
      var target = document.querySelector('.witem[data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
      if (target && target.scrollIntoView) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
      toast('이미 담은 책이에요');
      return;
    }
    var now = nowMs();
    var libIn = book.lib && book.lib.state === 'ok' ? book.lib : null;
    var it = normalize({
      id: id,
      title: cleanText(book.title),
      author: cleanText(book.author),
      publisher: cleanText(book.publisher),
      isbn: toStrictIsbn(book.isbn) || cleanText(book.isbn),
      cover: String(book.cover || ''),
      addedAt: now,
      updatedAt: now,
      lib: libIn || { state: 'pending', at: now, query: cleanText(book.title) }
    });
    items[id] = it;
    saveLocal();
    render();
    pushSoon();
    if (libIn) {
      toast(libSummary(it.lib));
      refreshResultStates();
      enrichCopies(it);
      return;
    }
    toast('장바구니에 담았어요');
    lookupOne(it, {
      title: book.title,
      isbn: book.isbn,
      author: book.author,
      publisher: book.publisher
    });
  }

  /* 담은 뒤 톡백에서: 도서관을 한 번 더 찾아 복본 권수·대출 상태를 채운다.
     화면에는 검색 때 받은 정보가 이미 보이고 있으므로 기다리지 않는다. */
  function enrichCopies(it) {
    if (!it) return;
    findAtCentral(it).then(function (res) {
      if (!res || res.state !== 'ok') return;
      var cur = items[it.id];
      if (!cur || cur.deleted) return;
      cur.lib = res;
      cur.updatedAt = nowMs();
      saveLocal();
      render();
      pushSoon(1200);
    }, function () { /* 실패해도 검색 때 받은 정보 그대로 둔다 */ });
  }

  /* 예전 버전에서 권수를 잘못 세어 저장한 책은 새 기준으로 다시 세어 준다 (한 번에 되세 권까지) */
  function enrichLegacy() {
    var old = liveItems().filter(function (it) {
      return it.lib && it.lib.state === 'ok' && Number(it.lib.ver || 0) < 2;
    }).slice(0, 3);
    if (!old.length) return;
    old.forEach(function (it) { enrichCopies(it); });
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
    });
    startLoops();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
