/* =========================================================
   우리 집 책장 — 데이터 계층 (GitHub Pages 판)
   ---------------------------------------------------------
   원본 앱(client.js)은 화면만 담당하고, 데이터는 모두 /api/* 로
   주고받습니다. 이 파일이 window.fetch 를 가로채서

     GET    /api/access
     GET    /api/records?child=&language=
     POST   /api/records?child=
     DELETE /api/records   { ids: [...] }  (또는 /api/records/<id>)
     POST   /api/records/move
     GET    /api/books?isbn=

   를 ① 이 기기의 localStorage ② 가족 공용 Supabase
   (family_state 테이블의 reading_shelf 행) 로 처리합니다.

   - 처음 열 때 seed.json(원본에서 뽑은 440권)을 기준으로 깔고,
     서버 기록을 id 단위로 합칩니다(updatedAt 이 최신인 쪽이 이김).
   - 저장할 때는 먼저 서버 상태를 받아 합친 뒤 올리므로, 엄마·아빠가
     동시에 기록해도 서로의 기록이 사라지지 않습니다.
   - 책 정보(ISBN) 조회는 알라딘(리더 경유) → 알라딘 검색 → Open Library
     순서로 시도하고, 성공한 정보는 가족 공용 캐시에 남겨 다시 조회하지
     않습니다.
   ========================================================= */
(function () {
  'use strict';

  var FAMILY_KEY = 'd1dac21adb385994ca103e30dd4e4d05bcbcbab46deef536';
  var SB_URL = 'https://xuzeamakhvndgxpynwql.supabase.co';
  var SB_KEY = 'sb_publishable_OZtBDZ97ar3LgKrlC6v1kw_S--2E1Vk';
  var TABLE = 'family_state';
  var ROW = 'reading_shelf';
  var LS_KEY = 'reading-shelf:v1';
  var SEED_URL = './seed.json';
  var SEED_TS = Date.UTC(2026, 11, 10, 15, 0, 0);
  var PUSH_DEBOUNCE = 600;
  var PULL_EVERY = 20000;
  var BOOT_TIMEOUT = 6000;

  var originalFetch = window.fetch ? window.fetch.bind(window) : null;

  /* ---------- 오래된 아이폰 사파리 보완 ----------
     client.js 가 쓰는 최신 API 가 없는 브라우저에서도 저장·조회가 되도록. */
  (function () {
    try {
      if (window.crypto && !window.crypto.randomUUID) {
        window.crypto.randomUUID = function () {
          var b = new Uint8Array(16);
          window.crypto.getRandomValues(b);
          b[6] = (b[6] & 0x0f) | 0x40;
          b[8] = (b[8] & 0x3f) | 0x80;
          var h = [].map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
          return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
        };
      }
    } catch (e) {}
    try {
      if (!Array.prototype.at) {
        Array.prototype.at = function (n) {
          n = Math.trunc(n) || 0;
          if (n < 0) n += this.length;
          return this[n];
        };
      }
    } catch (e) {}
    try {
      if (!String.prototype.replaceAll) {
        String.prototype.replaceAll = function (search, rep) {
          return this.split(search).join(rep);
        };
      }
    } catch (e) {}
  })();

  var records = {};        /* id -> record */
  var bookCache = {};      /* isbn -> book info */
  var booted = false;
  var syncing = false;
  var pending = false;
  var dirty = false;          /* 이 기기의 변경을 아직 서버에 못 올림 */
  var changeSeq = 0;          /* 이 기기에서 바뀐 횟수 (전송 중 또 바뀌었는지 판단용) */
  var lastUpdatedAt = null;   /* 마지막으로 받아온 서버 행 버전 */
  var pushTimer = null;
  var online = true;
  var lastSyncAt = null;
  var lastError = '';
  var applyListeners = [];

  function nowIso() { return new Date().toISOString(); }

  function log() {
    try { if (window.console) console.log.apply(console, ['[책장]'].concat([].slice.call(arguments))); } catch (e) {}
  }

  /* ---------- 저장소 ---------- */
  function loadLocal() {
    try {
      var raw = window.localStorage.getItem(LS_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && data.records) {
        for (var id in data.records) {
          if (Object.prototype.hasOwnProperty.call(data.records, id)) records[id] = data.records[id];
        }
      }
      if (data && data.bookCache) bookCache = data.bookCache;
    } catch (e) { lastError = String(e && e.message || e); }
  }

  function saveLocal() {
    try {
      window.localStorage.setItem(LS_KEY, JSON.stringify({
        v: 1,
        savedAt: nowIso(),
        records: records,
        bookCache: bookCache
      }));
    } catch (e) { lastError = String(e && e.message || e); }
  }

  /* ---------- 레코드 합치기 ---------- */
  function keyOf(r) { return String(r && r.id || '').trim(); }

  function mergeRecord(r) {
    if (!r) return false;
    var id = keyOf(r);
    if (!id) return false;
    var cur = records[id];
    var next = {
      id: id,
      child: r.child || (cur && cur.child) || '',
      language: r.language === 'en' ? 'en' : (r.language === 'ko' ? 'ko' : (cur && cur.language) || ''),
      title: String(r.title == null ? (cur && cur.title) || '' : r.title),
      author: String(r.author == null ? (cur && cur.author) || '' : r.author),
      publisher: String(r.publisher == null ? (cur && cur.publisher) || '' : r.publisher),
      isbn: String(r.isbn == null ? (cur && cur.isbn) || '' : r.isbn),
      pages: (function (p) {
        if (p === '' || p === null || p === undefined) return (cur && cur.pages) || null;
        var n = Number(p);
        return isFinite(n) && n > 0 ? n : null;
      })(r.pages),
      cover: String(r.cover == null ? (cur && cur.cover) || '' : r.cover),
      date: String(r.date == null ? (cur && cur.date) || '' : r.date),
      rating: (function (v) {
        var n = Number(v);
        return n >= 1 && n <= 3 ? n : null;
      })(r.rating),
      updatedAt: Number(r.updatedAt || 0) || SEED_TS,
      deleted: !!r.deleted
    };
    if (cur && Number(cur.updatedAt || 0) > next.updatedAt) return false;
    records[id] = next;
    markShelfIndexDirty();
    return true;
  }

  function mergeBooks(cache) {
    if (!cache || typeof cache !== 'object') return false;
    var changed = false;
    for (var isbn in cache) {
      if (!Object.prototype.hasOwnProperty.call(cache, isbn)) continue;
      var cur = bookCache[isbn];
      var next = cache[isbn];
      if (!next || typeof next !== 'object') continue;
      if (!cur || Number(next.at || 0) >= Number(cur.at || 0)) { bookCache[isbn] = next; changed = true; }
    }
    return changed;
  }

  function trimBookCache() {
    var keys = Object.keys(bookCache);
    if (keys.length <= 800) return false;
    keys.sort(function (a, b) { return Number(bookCache[a].at || 0) - Number(bookCache[b].at || 0); });
    var drop = keys.length - 600;
    for (var i = 0; i < drop; i++) delete bookCache[keys[i]];
    return true;
  }

  function listFor(child, language) {
    var out = [];
    for (var id in records) {
      if (!Object.prototype.hasOwnProperty.call(records, id)) continue;
      var r = records[id];
      if (r.deleted) continue;
      if (child && r.child !== child) continue;
      if (language && r.language !== language) continue;
      out.push(r);
    }
    out.sort(function (a, b) {
      if (a.date === b.date) return 0;
      return a.date < b.date ? 1 : -1;      /* 읽은 날짜 내림차순 */
    });
    return out;
  }

  function publicRecord(r) {
    return {
      id: r.id,
      date: r.date,
      title: r.title,
      isbn: r.isbn,
      language: r.language,
      author: r.author,
      publisher: r.publisher,
      pages: r.pages,
      cover: r.cover,
      rating: r.rating
    };
  }

  /* ---------- Supabase ---------- */
  function sbHeaders(extra) {
    var h = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY };
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, ms);
      promise.then(function (v) { if (!done) { done = true; clearTimeout(t); resolve(v); } },
        function (e) { if (!done) { done = true; clearTimeout(t); reject(e); } });
    });
  }

  function pull(full) {
    if (!originalFetch) return Promise.reject(new Error('no fetch'));
    var url = SB_URL + '/rest/v1/' + TABLE + '?id=eq.' + encodeURIComponent(ROW) + '&select=' + (full ? 'data,updated_at' : 'updated_at');
    return withTimeout(originalFetch(url, { headers: sbHeaders(), cache: 'no-store' }), 8000)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (rows) {
        var row = rows && rows[0];
        if (!row) return { empty: true };
        if (!full) {
          /* 버전만 확인: 바뀌지 않았으면 본문을 받지 않는다 */
          if (!lastUpdatedAt || row.updated_at === lastUpdatedAt) {
            return { unchanged: true };
          }
          return pull(true);
        }
        lastUpdatedAt = row.updated_at || lastUpdatedAt;
        if (!row.data || typeof row.data !== 'object') return { empty: true };
        var data = row.data;
        var changed = false;
        if (data.records) {
          if (Array.isArray(data.records)) {
            data.records.forEach(function (r) { if (mergeRecord(r)) changed = true; });
          } else {
            for (var id in data.records) if (mergeRecord(data.records[id])) changed = true;
          }
        }
        if (mergeBooks(data.bookCache)) changed = true;
        lastSyncAt = row.updated_at ? new Date(row.updated_at) : new Date();
        online = true;
        return { empty: false, changed: changed, hasRecords: !!(data.records && (data.records.length || Object.keys(data.records).length)) };
      })
      .catch(function (e) {
        online = false;
        lastError = String(e && e.message || e);
        return { error: true };
      });
  }

  function push() {
    if (!originalFetch) return Promise.reject(new Error('no fetch'));
    var sentSeq = changeSeq;
    var payload = {
      _rev: nowIso(),
      app: 'reading-shelf',
      updatedAt: nowIso(),
      records: Object.keys(records).map(function (id) { return records[id]; }),
      bookCache: bookCache
    };
    var body = JSON.stringify([{ id: ROW, data: payload, updated_at: nowIso() }]);
    return withTimeout(originalFetch(SB_URL + '/rest/v1/' + TABLE, {
      method: 'POST',
      headers: sbHeaders({
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      }),
      body: body
    }), 12000).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      online = true;
      if (changeSeq === sentSeq) dirty = false;   /* 보내는 사이 또 바뀌었으면 다시 올린다 */
      lastSyncAt = new Date();
      return true;
    }).catch(function (e) {
      online = false;
      lastError = String(e && e.message || e);
      return false;
    });
  }

  /* 서버 상태를 먼저 받아 합친 뒤 올린다 (동시 편집 보호) */
  function syncNow() {
    if (syncing) { pending = true; return Promise.resolve(false); }
    syncing = true;
    return pull(true).then(function (res) {
      if (res && res.error) { online = false; return false; }
      if (res && res.changed) { saveLocal(); notifyApply(); }
      if (res && res.empty && !Object.keys(records).length) return true;
      if (!dirty && !(res && res.empty)) return true;   /* 올릴 변경이 없으면 쓰지 않는다 */
      return push();
    }).then(function (ok) {
      syncing = false;
      if (pending || dirty) { pending = false; schedulePush(300); }
      return ok;
    }, function (e) {
      syncing = false;
      lastError = String(e && e.message || e);
      if (pending || dirty) { pending = false; schedulePush(300); }
      return false;
    });
  }

  function schedulePush(delay) {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(function () { syncNow(); }, typeof delay === 'number' ? delay : PUSH_DEBOUNCE);
  }

  function pollNow() {
    if (syncing) return Promise.resolve(false);
    return pull(false).then(function (res) {
      if (res && res.error) { online = false; return false; }
      if (res && res.changed) { saveLocal(); notifyApply(); }
      if (dirty) { syncing = true; return push().then(function (ok) { syncing = false; return ok; }, function () { syncing = false; return false; }); }
      return true;
    }).catch(function () { return false; });
  }

  function notifyApply() {
    applyListeners.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  /* ---------- 처음 켤 때 ---------- */
  function loadSeed() {
    if (!originalFetch) return Promise.resolve();
    return withTimeout(originalFetch(SEED_URL, { cache: 'no-store' }), 8000)
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (seed) {
        if (!seed || !seed.records) return;
        seed.records.forEach(function (r) {
          var id = keyOf(r);
          if (!id || records[id]) return;
          mergeRecord({
            id: id, child: r.child, language: r.language, title: r.title,
            author: r.author, publisher: r.publisher, isbn: r.isbn,
            pages: r.pages, cover: r.cover, date: r.date, rating: r.rating,
            updatedAt: SEED_TS
          });
        });
      })
      .catch(function () { /* 실패해도 로컬 기록으로 동작 */ });
  }

  var bootPromise = (function () {
    loadLocal();
    return withTimeout(loadSeed(), BOOT_TIMEOUT)
      .catch(function () {})
      .then(function () { return withTimeout(pull(true), BOOT_TIMEOUT).catch(function () { return { error: true }; }); })
      .then(function (res) {
        saveLocal();
        booted = true;
        if (res && res.empty) { push(); }
        else if (res && res.error) { /* 오프라인: 로컬 기록으로 동작 */ }
        return true;
      });
  })();

  /* ---------- 주기적 동기화 ---------- */
  function startLoops() {
    setInterval(function () {
      if (window.document && window.document.visibilityState === 'hidden') return;
      pollNow();
    }, PULL_EVERY);
    window.addEventListener('focus', function () { pollNow(); });
    window.addEventListener('online', function () { pollNow(); });
    window.addEventListener('offline', function () { online = false; });
    if (window.document) {
      window.document.addEventListener('visibilitychange', function () {
        if (window.document.visibilityState === 'visible') pollNow();
      });
    }
  }

  /* ---------- 책 정보 조회 ----------
     예전에는 알라딘 상품 페이지를 r.jina.ai 의 '마크다운' 모드로 읽어서
     한글책 한 권에 7~20초(경우에 따라 40초)가 걸렸습니다. 지금은
       ① 책장(seed.json + 가족 동기화 기록)에 이미 있는 ISBN  → 네트워크 없이 즉시
       ② 가족 공용 캐시에 있는 ISBN                          → 즉시
       ③ 처음 보는 ISBN  → 알라딘 상품 페이지(HTML 모드)·Open Library·Google Books 를
          동시에 던지고, 쓸 만한 결과가 도착하는 즉시 반환. 1.6초가 지나도
          확정 결과가 없으면 알라딘 모바일 주소와 allorigins 경로를 더 붙입니다.
     */
  var LOOKUP_BUDGET = 5200;           /* 전체 최대 대기 (ms) */
  var ESCALATE_AT = 1600;             /* 1차 경로가 늦을 때 보조 경로를 붙이는 시점 */
  var GRACE_MS = 700;                 /* 필드는 찼지만 책 분류가 어긋날 때의 여유 */
  var PARTIAL_GRACE_MS = 600;         /* 제목·지은이만 있고 쪽수가 비었을 때의 여유 */
  var RETRY_AFTER = 10 * 60 * 1000;   /* 쪽수 없이 캐시된 책을 다시 확인하는 간격 */
  var LANG_RETRY_AFTER = 10 * 60 * 1000;  /* 한글책인데 영문으로 캐시된 책 재확인 간격 */

  function isKoreanIsbn(isbn) { return /^(97889|97911)/.test(isbn); }

  function normIsbn(t) { return String(t || '').replace(/[^0-9Xx]/g, '').toUpperCase(); }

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

  /* 제목에 한글이 섞여 있는지 ("Charlotte's Web (미국판)" 같은 제목은 영어책으로 봅니다) */
  function looksKorean(title) {
    var s = String(title || '');
    var hangul = (s.match(/[\uAC00-\uD7A3]/g) || []).length;
    if (!hangul) return false;
    var letters = (s.match(/[0-9A-Za-z\uAC00-\uD7A3]/g) || []).length || 1;
    return hangul / letters >= 0.4;
  }

  function guessLanguage(isbn, title) {
    if (isKoreanIsbn(isbn)) return 'ko';
    return looksKorean(title) ? 'ko' : 'en';
  }

  /* 오래된 아이폰 사파리에서도 중단(abort)되는 타임아웃 fetch */
  function fetchWithTimeout(url, ms, init) {
    var opts = { cache: 'no-store' };
    for (var k in (init || {})) {
      if (Object.prototype.hasOwnProperty.call(init, k)) opts[k] = init[k];
    }
    var ctrl = null;
    try { if (window.AbortController) ctrl = new AbortController(); } catch (e) {}
    if (ctrl) opts.signal = ctrl.signal;
    var timer = null;
    var timeout = new Promise(function (resolve, reject) {
      timer = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('timeout'));
      }, ms || 8000);
    });
    var request = (originalFetch || window.fetch)(url, opts);
    return Promise.race([request, timeout]).then(function (res) {
      clearTimeout(timer);
      return res;
    }, function (e) {
      clearTimeout(timer);
      if (ctrl) { try { ctrl.abort(); } catch (err) {} }
      throw e;
    });
  }

  function decodeEntities(s) {
    return String(s || '')
      .replace(/&#0?39;/g, "'").replace(/&#0?160;|&nbsp;/g, ' ')
      .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  }

  function stripTags(s) { return decodeEntities(String(s || '').replace(/<[^>]*>/g, ' ')); }

  /* 알라딘 상품 페이지 HTML → 책 정보 (ISBN이 다르면 null) */
  function bookFromAladinHtml(html, isbn) {
    if (!html || html.indexOf('Ere_bo_title') === -1) return null;

    var m;
    var title = '';
    m = html.match(/<span class="Ere_bo_title">([\s\S]{0,400}?)<\/span>/);
    if (m) title = stripTags(m[1]);
    if (!title) {
      m = html.match(/<meta (?:property|name)="(?:og:)?title" content="([^"]*)"/);
      if (m) title = decodeEntities(m[1]).split('|')[0].replace(/\s*:\s*알라딘$/, '').trim();
    }
    if (!title) return null;
    title = title.replace(/^\s*\[(?:e-?book|전자책|오디오북)\]\s*/i, '').trim();
    if (!title) return null;

    var info = '';
    m = html.match(/conts_info_list1[\s\S]{0,2000}?<\/ul>/);
    if (m) info = m[0];

    /* 다른 책 페이지로 넘어온 경우(없는 ISBN 등) 방어 */
    var foundIsbn = '';
    m = (info || html).match(/ISBN\s*:\s*([0-9Xx][0-9Xx-]{8,16})/);
    if (m) foundIsbn = normIsbn(m[1]);
    /* isbn 을 주지 않으면(도서명 검색 결과의 상세 페이지) 페이지에 적힌 ISBN 을 그대로 씁니다 */
    if (isbn && (!foundIsbn || toIsbn13(foundIsbn) !== toIsbn13(isbn))) return null;

    var author = '';
    m = html.match(/<a[^>]*AuthorSearch=[^>]*>([^<]*)<\/a>\s*(?:&#0?160;|<[^>]*>\s*)*\((?:지은이|글|지음|엮은이)\)/);
    if (m) author = decodeEntities(m[1]);
    if (!author) {
      m = html.match(/<meta name="author" content="([^"]*)"/i);
      if (m) author = decodeEntities(m[1]);
    }

    var publisher = '';
    m = html.match(/<a[^>]*PublisherSearch=[^>]*>([^<]*)<\/a>/);
    if (m) publisher = decodeEntities(m[1]);

    var pages = null;
    var lis = info ? (info.match(/<li>[\s\S]*?<\/li>/g) || []) : [];
    for (var i = 0; i < lis.length; i++) {
      var t = stripTags(lis[i]);
      var pm = t.match(/([0-9][0-9,]{0,5})\s*쪽/);
      if (pm) { pages = Number(pm[1].replace(/,/g, '')) || null; break; }
    }
    if (!pages) {
      /* 전자책 페이지: "종이책 페이지수 : 216쪽" */
      m = html.match(/종이책\s*페이지수\s*:\s*([0-9][0-9,]{0,5})\s*쪽/);
      if (m) pages = Number(m[1].replace(/,/g, '')) || null;
    }

    var cover = '';
    m = html.match(/<meta property="og:image" content="([^"]+)"/);
    if (m) cover = m[1];
    if (!cover) {
      m = html.match(/https:\/\/image\.aladin\.co\.kr\/product\/[^\s)"'<>]+?\.jpg/);
      if (m) cover = m[0];
    }
    if (cover.indexOf('/product/') === -1) cover = '';
    if (cover) cover = cover.replace('/cover150/', '/cover500/').replace('/cover200/', '/cover500/');

    return {
      isbn: isbn || toIsbn13(foundIsbn),
      title: title,
      language: guessLanguage(isbn || foundIsbn, title),
      author: author,
      publisher: publisher,
      pages: pages,
      cover: cover,
      src: 'aladin'
    };
  }

  /* r.jina.ai 는 원본 HTML 모드(x-respond-with: html)가 마크다운 모드보다
     6~8배 빠릅니다 (렌더링을 건너뛰고 원문만 받아옴). */
  function lookupAladinProduct(isbn) {
    var target = 'https://www.aladin.co.kr/shop/wproduct.aspx?ISBN=' + encodeURIComponent(isbn);
    return fetchWithTimeout('https://r.jina.ai/' + target, 5000, {
      headers: { 'x-respond-with': 'html' }
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (html) {
      return bookFromAladinHtml(html, isbn);
    });
  }

  /* 같은 알라딘 상품을 모바일 주소로 한 번 더 (1차가 늦을 때의 보조 경로) */
  function lookupAladinAlt(isbn) {
    var target = 'https://www.aladin.co.kr/m/mproduct.aspx?ISBN=' + encodeURIComponent(isbn);
    return fetchWithTimeout('https://r.jina.ai/' + target, 3600, {
      headers: { 'x-respond-with': 'html' }
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (html) {
      return bookFromAladinHtml(html, isbn);
    });
  }

  /* allorigins 가 살아 있을 때의 보조 경로 (알라딘 원문 HTML 그대로) */
  function lookupAladinRaw(isbn) {
    var target = 'https://www.aladin.co.kr/shop/wproduct.aspx?ISBN=' + encodeURIComponent(isbn);
    return fetchWithTimeout('https://api.allorigins.win/raw?url=' + encodeURIComponent(target), 3000)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function (html) {
        return bookFromAladinHtml(html, isbn);
      });
  }

  /* 구글 북스 (키 없이 호출, 할당량이 남아 있으면 아주 빠름) */
  function lookupGoogleBooks(isbn) {
    var url = 'https://www.googleapis.com/books/v1/volumes?country=KR&q=isbn:' + encodeURIComponent(isbn);
    return fetchWithTimeout(url, 2000)
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (obj) {
        var v = obj && obj.items && obj.items[0] && obj.items[0].volumeInfo;
        if (!v || !v.title) return null;
        var cover = (v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)) || '';
        cover = String(cover).replace(/^http:/, 'https:').replace(/&zoom=\d+/, '');
        return {
          isbn: isbn,
          title: decodeEntities(v.title + (v.subtitle ? ' ' + v.subtitle : '')),
          language: guessLanguage(isbn, v.title),
          author: (v.authors || []).join(', '),
          publisher: v.publisher || '',
          pages: Number(v.pageCount) || null,
          cover: cover,
          src: 'google'
        };
      });
  }

  function lookupOpenLibrary(isbn) {
    var url = 'https://openlibrary.org/api/books?bibkeys=ISBN:' + encodeURIComponent(isbn) + '&format=json&jscmd=data';
    return fetchWithTimeout(url, 2200)
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (obj) {
        var d = obj && obj['ISBN:' + isbn];
        if (!d || !d.title) return null;
        var author = d.authors && d.authors.length ? d.authors.map(function (a) { return a.name; }).join(', ') : '';
        var publisher = d.publishers && d.publishers.length ? d.publishers[0].name : '';
        var cover = (d.cover && (d.cover.large || d.cover.medium || d.cover.small)) || '';
        return {
          isbn: isbn, title: d.title,
          language: guessLanguage(isbn, d.title),
          author: author, publisher: publisher,
          pages: d.number_of_pages || null,
          cover: cover,
          src: 'openlibrary'
        };
      });
  }

  /* ---------- 도서명 직접 검색 ----------
     뒤표지 ISBN 없이 제목으로 찾을 때 씁니다. ISBN 조회(lookupBook)와 달리
     여러 권의 목록을 한 번에 돌려줍니다.
       · 한글 검색어 → 알라딘 통합검색(국내도서)
       · 영문 검색어 → Open Library 서지 + 알라딘 외서 검색
     알라딘 검색 결과는 상세 페이지 주소(detailUrl)만 주고 ISBN·쪽수는
     등록할 때 그 상세 페이지에서 채웁니다. */
  var BINDING_RE = /\s*\((?:paperback|hardcover|hardback|board\s*book|boxed?\s*set[^)]*|library binding[^)]*|audio\s*cd|cd|mass market[^)]*|international edition)\)\s*$/i;

  function cleanTitle(t) {
    return decodeEntities(t).replace(/\s+/g, ' ').replace(BINDING_RE, '').trim();
  }

  /* 제목 비교용 열쇠: 소문자로 만들고 글자·숫자만 남깁니다 */
  function normTitle(t) {
    return String(t || '').toLowerCase().replace(/[^0-9a-z\uAC00-\uD7A3]/g, '');
  }

  /* 알라딘 검색 결과 HTML → 책 목록 */
  function parseAladinResults(html, limit) {
    var out = [];
    if (!html) return out;
    var parts = String(html).split('class="ss_book_box"');
    for (var i = 1; i < parts.length && out.length < limit; i++) {
      var p = parts[i];
      var im = p.match(/^\s*itemId="(\d+)"/);
      var tm = p.match(/class="bo3"[^>]*>([\s\S]{0,300}?)<\/a>/);
      if (!tm) continue;
      var title = cleanTitle(stripTags(tm[1]));
      if (!title) continue;
      var am = p.match(/AuthorSearch=[^>]*>([^<]*)<\/a>/);
      var pm = p.match(/PublisherSearch=[^>]*>([^<]*)<\/a>/);
      var cover = '';
      /* 표지 이미지는 src 와 class 순서가 뒤바뀌어 오기도 합니다 */
      var fcm = p.match(/<img[^>]*class="front_cover"[^>]*>/);
      if (fcm) {
        var sm = fcm[0].match(/src="([^"]+)"/);
        if (sm) cover = sm[1];
      }
      if (!cover) {
        var cm = p.match(/src="(https:\/\/image\.aladin\.co\.kr\/product\/[^"]*cover(?:150|200|500)\/[^"]+?\.jpg)"/);
        if (cm) cover = cm[1];
      }
      if (cover) cover = cover.replace(/\/cover(150|200|500)\//, '/cover200/');
      out.push({
        title: title,
        author: am ? decodeEntities(am[1]) : '',
        publisher: pm ? decodeEntities(pm[1]) : '',
        pages: null,
        isbn: '',
        cover: cover,
        language: looksKorean(title) ? 'ko' : 'en',
        source: 'aladin',
        detailUrl: im ? 'https://www.aladin.co.kr/shop/wproduct.aspx?ItemId=' + im[1] : ''
      });
    }
    return out;
  }

  function searchAladinWords(q, limit, target) {
    var page = 'https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=' +
      (target || 'Book') + '&SearchWord=' + encodeURIComponent(q);
    return fetchWithTimeout('https://r.jina.ai/' + page, 7000, { headers: { 'x-respond-with': 'html' } })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function (html) { return parseAladinResults(html, limit); });
  }

  function pickIsbn(list) {
    if (!list || !list.length) return '';
    for (var i = 0; i < list.length; i++) {
      var s = normIsbn(list[i]);
      if (/^97[89][0-9]{10}$/.test(s)) return s;
    }
    return normIsbn(list[0]);
  }

  function searchOpenLibraryWords(q, limit) {
    var url = 'https://openlibrary.org/search.json?q=' + encodeURIComponent(q) + '&limit=' + limit +
      '&fields=key,title,author_name,publisher,first_publish_year,number_of_pages_median,isbn,cover_i';
    return fetchWithTimeout(url, 6000)
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (obj) {
        var docs = (obj && obj.docs) || [];
        var out = [];
        for (var i = 0; i < docs.length && out.length < limit; i++) {
          var d = docs[i];
          if (!d || !d.title) continue;
          var publisher = (d.publisher && d.publisher[0]) || '';
          publisher = String(publisher).split(',')[0].trim();
          out.push({
            title: cleanTitle(d.title),
            author: (d.author_name || []).join(', '),
            publisher: publisher,
            pages: Number(d.number_of_pages_median) || null,
            isbn: pickIsbn(d.isbn),
            cover: d.cover_i ? 'https://covers.openlibrary.org/b/id/' + d.cover_i + '-M.jpg' : '',
            language: looksKorean(d.title) ? 'ko' : 'en',
            source: 'openlibrary',
            detailUrl: ''
          });
        }
        return out;
      });
  }

  /* 제목이 검색어와 얼마나 맞는지 (0 이 가장 잘 맞음) */
  function titleRank(title, key) {
    var t = normTitle(title);
    if (!t) return 9;
    if (t === key) return 0;
    if (t.indexOf(key) === 0) return 1;
    if (t.indexOf(key) > 0) return 2;
    return 3;
  }

  /* 검색 결과에 "이미 이 아이 책장에 있는지" 표시를 붙입니다 */
  function annotateShelf(list, child) {
    if (!child) return list;
    var byIsbn = {};
    var byTitle = {};
    for (var id in records) {
      if (!Object.prototype.hasOwnProperty.call(records, id)) continue;
      var r = records[id];
      if (r.deleted || r.child !== child) continue;
      var lang = r.language === 'en' ? 'en' : 'ko';
      if (r.isbn) {
        var ik = toIsbn13(r.isbn);
        if (ik) {
          if (!byIsbn[ik]) byIsbn[ik] = { ko: false, en: false };
          byIsbn[ik][lang] = true;
        }
      }
      var tk = normTitle(r.title);
      if (tk) {
        if (!byTitle[tk]) byTitle[tk] = { ko: false, en: false };
        byTitle[tk][lang] = true;
      }
    }
    list.forEach(function (b) {
      var have = { ko: false, en: false };
      var hit = b.isbn ? byIsbn[toIsbn13(b.isbn)] : null;
      if (hit) { have.ko = have.ko || hit.ko; have.en = have.en || hit.en; }
      var th = byTitle[normTitle(b.title)];
      if (th) { have.ko = have.ko || th.ko; have.en = have.en || th.en; }
      b.inShelf = have;
    });
    return list;
  }

  function searchBooks(q, limit, child) {
    limit = Math.max(1, Math.min(Number(limit) || 10, 20));
    var korean = /[\uAC00-\uD7A3]/.test(q);
    var jobs = korean
      ? [searchAladinWords(q, limit * 2, 'Book')]
      : [searchOpenLibraryWords(q, limit), searchAladinWords(q, limit, 'Foreign')];
    var safe = jobs.map(function (p) {
      return p.then(function (r) { return r || []; }, function () { return []; });
    });
    return Promise.all(safe).then(function (lists) {
      var seen = {};
      var all = [];
      function add(b) {
        if (!b || !b.title) return;
        var tk = normTitle(b.title);
        if (!tk || seen[tk]) return;
        var ik = b.isbn ? toIsbn13(b.isbn) : '';
        if (ik && seen['#' + ik]) return;
        seen[tk] = 1;
        if (ik) seen['#' + ik] = 1;
        b._order = all.length;
        all.push(b);
      }
      lists.forEach(function (list) { list.forEach(add); });
      var key = normTitle(q);
      all.sort(function (a, b) {
        return (titleRank(a.title, key) - titleRank(b.title, key)) || (a._order - b._order);
      });
      all.forEach(function (b) { delete b._order; });
      /* 알라딘은 출판사 이름이 같은 책도 함께 줍니다(아몬드 → 출판사 '아몬드').
         제목이 검색어를 담은 책이 세 권 이상이면 그것만 보여 줍니다. */
      var titled = all.filter(function (b) { return titleRank(b.title, key) <= 2; });
      var chosen = titled.length >= 3 ? titled : all;
      return annotateShelf(chosen.slice(0, limit), child);
    });
  }

  /* 검색 결과의 알라딘 상세 페이지 → ISBN·쪽수까지 채운 책 정보 */
  function detailAladin(url) {
    if (!/^https:\/\/(www\.|m\.)?aladin\.co\.kr\//.test(String(url || ''))) {
      return Promise.reject(new Error('bad url'));
    }
    return fetchWithTimeout('https://r.jina.ai/' + url, 6000, { headers: { 'x-respond-with': 'html' } })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      })
      .then(function (html) {
        var b = bookFromAladinHtml(html, '');
        if (!b) return null;
        b.title = cleanTitle(b.title);
        return b;
      });
  }

  /* ---------- 책장(이미 있는 책) 색인 ----------
     440권을 한 번 훑어 ISBN → 책 정보로 만들어 둡니다. 바코드를 찍은 책이
     이미 책장에 있으면 네트워크 요청 없이 0ms 로 돌려줍니다. */
  var shelfIndex = null;
  var shelfIndexDirty = true;

  function buildShelfIndex() {
    var idx = {};
    for (var id in records) {
      if (!Object.prototype.hasOwnProperty.call(records, id)) continue;
      var r = records[id];
      if (r.deleted || !r.title || !r.isbn) continue;
      var key = toIsbn13(r.isbn);
      if (!key) continue;
      var cur = idx[key];
      var better = !cur || (!cur.pages && r.pages) || (!cur.cover && r.cover);
      if (!better) continue;
      idx[key] = {
        isbn: key,
        title: r.title,
        author: r.author || '',
        publisher: r.publisher || '',
        pages: r.pages || (cur && cur.pages) || null,
        cover: r.cover || (cur && cur.cover) || '',
        language: r.language || (looksKorean(r.title) ? 'ko' : 'en')
      };
    }
    shelfIndex = idx;
    shelfIndexDirty = false;
    return idx;
  }

  function shelfBook(isbn) {
    if (shelfIndexDirty || !shelfIndex) buildShelfIndex();
    var b = shelfIndex[toIsbn13(isbn)];
    if (!b) return null;
    return {
      isbn: isbn, title: b.title, author: b.author, publisher: b.publisher,
      pages: b.pages, cover: b.cover, language: b.language
    };
  }

  function markShelfIndexDirty() { shelfIndexDirty = true; }

  /* ---------- 결과 경쟁(race) ---------- */
  function scoreBook(b, korean) {
    if (!b || !b.title) return -1;
    var s = 2;
    if (korean && looksKorean(b.title)) s += 2;
    if (!korean && !looksKorean(b.title)) s += 1;
    if (b.author) s += 1;
    if (b.publisher) s += 1;
    if (b.pages) s += 2;
    if (b.cover) s += 1;
    return s;
  }

  function isComplete(b, korean) {
    if (!b || !b.title || !b.pages) return false;
    if (korean && b.src !== 'aladin' && !looksKorean(b.title)) return false;
    return !!(b.author || b.publisher);
  }

  var inflight = {};

  function rememberBook(isbn, book) {
    var prev = bookCache[isbn] || {};
    var merged = {
      isbn: isbn,
      title: book.title || prev.title || '',
      language: book.language || prev.language || guessLanguage(isbn, book.title),
      author: book.author || prev.author || '',
      publisher: book.publisher || prev.publisher || '',
      pages: book.pages || prev.pages || null,
      cover: book.cover || prev.cover || '',
      at: Date.now()
    };
    if (!merged.title) return null;
    bookCache[isbn] = merged;
    trimBookCache();
    changeSeq++;
    dirty = true;
    saveLocal();
    schedulePush(1200);
    return merged;
  }

  function networkLookup(isbn) {
    var korean = isKoreanIsbn(isbn);
    var promise = new Promise(function (resolve) {
      var best = null;
      var aladinDead = false;
      var done = false;
      var graceTimer = null;
      var timers = [];

      function cleanup() {
        for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]);
        timers = [];
        if (graceTimer) clearTimeout(graceTimer);
      }

      function settle(book) {
        if (done) return;
        done = true;
        cleanup();
        resolve(book && book.title ? book : null);
      }

      function better(a, b) {
        if (!b) return true;
        if (korean && (a.src === 'aladin') !== (b.src === 'aladin')) return a.src === 'aladin';
        if (korean && looksKorean(a.title) !== looksKorean(b.title)) return looksKorean(a.title);
        return scoreBook(a, korean) > scoreBook(b, korean);
      }

      function take(book) {
        if (done || !book || !book.title) return;
        if (better(book, best)) best = book;
        if (!best) return;
        /* 한글책 ISBN 에서는 알라딘 국내서 결과만 먼저 채택합니다.
           Open Library·구글 북스는 국내서를 영문 음차로 돌려줄 때가 있어
           (예: 1984 → "World Literature Collection 77"), 알라딘이 이미
           실패한 경우에만 대신 씁니다. */
        if (korean && !aladinDead && book.src !== 'aladin') return;
        if (book !== best) return;
        if (isComplete(best, korean)) { settle(best); return; }
        /* 지은이·출판사도 없으면 아직 쓸 게 없습니다 */
        if (!best.pages && !(best.author || best.publisher)) return;
        /* 필드는 다 찼는데 제목/쪽수가 모자랄 때: 잠깐만 더 기다렸다가 씁니다.
           (알라딘이 이미 답한 한글책은 다른 경로가 이길 수 없으므로 더 짧게) */
        if (!graceTimer) {
          graceTimer = setTimeout(function () { settle(best); }, best.pages ? GRACE_MS : PARTIAL_GRACE_MS);
        }
      }

      function run(fn, isAladin) {
        if (done) return;
        Promise.resolve()
          .then(function () { return fn(isbn); })
          .then(function (book) {
            if (isAladin && !book) aladinDead = true;
            take(book);
            if (!done && aladinDead && best && isComplete(best, korean)) settle(best);
          }, function () {
            /* 실패한 경로는 버림 (알라딘이 실패하면 다른 경로가 이어받음) */
            if (isAladin) aladinDead = true;
            if (!done && aladinDead && best && isComplete(best, korean)) settle(best);
          });
      }

      run(lookupAladinProduct, true);   /* 한글책 주 경로 */
      run(lookupOpenLibrary);           /* 영어책에 강함 */
      run(lookupGoogleBooks);           /* 빠를 때 이김 */

      timers.push(setTimeout(function () {
        if (done || isComplete(best, korean)) return;
        run(lookupAladinAlt);       /* 늦을 때: 모바일 주소로 한 번 더 */
        run(lookupAladinRaw);       /* 늦을 때: 다른 프록시 경로 */
      }, ESCALATE_AT));

      timers.push(setTimeout(function () { settle(best); }, LOOKUP_BUDGET));
    });

    inflight[isbn] = promise;
    var clear = function () { if (inflight[isbn] === promise) delete inflight[isbn]; };
    promise.then(clear, clear);
    return promise;
  }

  function lookupBook(isbn) {
    var fromShelf = shelfBook(isbn);
    if (fromShelf) return Promise.resolve(fromShelf);

    var cached = bookCache[isbn];
    if (cached && cached.title) {
      var missingPages = !cached.pages;
      var wrongLang = !!cached.language && cached.language !== guessLanguage(isbn, cached.title);
      var waited = Date.now() - Number(cached.tryAt || 0);
      if ((missingPages && waited > RETRY_AFTER) || (wrongLang && waited > LANG_RETRY_AFTER)) {
        cached.tryAt = Date.now();
        saveLocal();
        if (!cached.pages) {
          /* 쪽수가 비어 있는 옛 캐시는 조용히 한 번 더 확인 (화면은 기다리지 않음) */
          networkLookup(isbn).then(function (found) {
            if (found) rememberBook(isbn, found);
          });
          return Promise.resolve(cached);
        }
        /* 한글책인데 영문 서지로 캐시된 경우(구글 북스 등)는 새 결과를 기다렸다가 씁니다 */
        return networkLookup(isbn).then(function (found) {
          if (!found) return cached;
          return rememberBook(isbn, found) || found;
        });
      }
      return Promise.resolve(cached);
    }

    if (inflight[isbn]) return inflight[isbn];
    return networkLookup(isbn).then(function (found) {
      if (!found) return null;
      return rememberBook(isbn, found) || found;
    });
  }

  /* ---------- /api/* 처리 ---------- */
  function jsonResponse(status, obj) {
    return new Response(JSON.stringify(obj), {
      status: status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
  }

  function handleAccess() {
    return bootPromise.then(function () {
      if (!isFamilyKey(currentKey())) {
        return jsonResponse(404, { error: '가족용 링크를 확인해 주세요.' });
      }
      return jsonResponse(200, { ok: true });
    });
  }

  var KEY_CACHE = null;
  function currentKey() {
    if (KEY_CACHE) return KEY_CACHE;
    try {
      KEY_CACHE = new URLSearchParams(window.location.hash.slice(1)).get('family') || '';
    } catch (e) { KEY_CACHE = ''; }
    return KEY_CACHE;
  }

  function isFamilyKey(key) { return key === FAMILY_KEY; }

  function handleRecordsGet(query) {
    var child = query.get('child') || '';
    var language = query.get('language') || '';
    if (!child || (language !== 'ko' && language !== 'en')) {
      return jsonResponse(400, { error: '책장과 책 분류를 확인해 주세요.' });
    }
    return jsonResponse(200, listFor(child, language).map(publicRecord));
  }

  /* ---------- 이미 등록된 책 확인 (2026-12-29) ----------
     바코드·ISBN 조회·책 정보 직접 입력·도서명 직접 검색 모두 책을 넣을 때
     POST /api/records 로 모입니다. 넣으려는 책이 그 아이 책장에 이미 있으면
     저장하기 전에 한 번 더 물어봅니다. (취소하면 아무것도 저장하지 않습니다.)
       · 지운 기록(deleted: true)은 세지 않습니다.
       · ISBN이 양쪽에 있으면 ISBN(10자리 → 13자리 통일)으로 먼저 맞춥니다.
       · ISBN이 한쪽이라도 비어 있으면 제목(글자·숫자만 남긴 열쇠)으로 맞춥니다.
       · ISBN이 서로 다른 판본은 중복으로 보지 않습니다(같은 책의 다른 판본은 함께 넣음).
       · 같은 책이 다른 아이 책장에만 있으면 막지 않고, 확인 창에 참고로만 알려 줍니다. */
  var CHILD_NAME = { yehyun: '이예현', yeseo: '이예서' };

  function isbnKeyOf(v) {
    var s = normIsbn(v);
    if (/^[0-9]{9}[0-9X]$/.test(s)) s = toIsbn13(s);
    return /^97[89][0-9]{10}$/.test(s) ? s : '';
  }

  function formatDateShort(d) {
    d = String(d || '');
    if (!d) return '';
    if (d.length === 4) return d + '년';
    return d.replace(/-/g, '.');
  }

  function shelfName(child) { return (CHILD_NAME[child] || child) + ' 책장'; }
  function languageName(lang) { return lang === 'en' ? '영어책' : '한글책'; }

  function findDuplicates(child, rec) {
    var inIsbn = isbnKeyOf(rec.isbn);
    var inTitle = normTitle(rec.title);
    var same = [];
    var other = [];
    for (var id in records) {
      if (!Object.prototype.hasOwnProperty.call(records, id)) continue;
      var r = records[id];
      if (!r || r.deleted) continue;
      var rIsbn = isbnKeyOf(r.isbn);
      var rTitle = normTitle(r.title);
      var how = '';
      if (inIsbn && rIsbn) {
        if (inIsbn === rIsbn) how = 'isbn';
      } else if (inTitle && rTitle === inTitle) {
        how = 'title';
      }
      if (!how) continue;
      var item = {
        id: id, child: r.child, language: r.language === 'en' ? 'en' : 'ko',
        title: r.title, date: r.date || '', how: how
      };
      if (r.child === child) same.push(item);
      else other.push(item);
    }
    if (!same.length) return null;
    same.sort(function (a, b) {
      if (a.how !== b.how) return a.how === 'isbn' ? -1 : 1;
      return String(a.date).localeCompare(String(b.date));
    });
    other.sort(function (a, b) { return String(a.date).localeCompare(String(b.date)); });
    return { title: String(rec.title || (same[0] && same[0].title) || '').trim(), same: same, other: other };
  }

  function duplicateSummary(info) {
    var first = info.same[0];
    var line = [shelfName(first.child), languageName(first.language)];
    var when = formatDateShort(first.date);
    if (when) line.push(when);
    var where = line.join(' · ');
    if (info.same.length > 1) where += ' 외 ' + (info.same.length - 1) + '건';
    var otherLine = '';
    if (info.other.length) {
      var o = info.other[0];
      var oWhen = formatDateShort(o.date);
      otherLine = '참고: ' + shelfName(o.child) + '에도 있어요' +
        (oWhen ? ' (' + oWhen + ')' : '') +
        (info.other.length > 1 ? ' 외 ' + (info.other.length - 1) + '건' : '') + '.';
    }
    return {
      title: info.title,
      where: where,
      other: otherLine,
      plain: '이미 등록된 책이에요.\n『' + info.title + '』\n' + where +
        (otherLine ? '\n' + otherLine : '') + '\n그래도 다시 등록할까요?'
    };
  }

  /* 확인 창: index.html 의 <dialog id="dup-dialog">. 없거나 오래된 브라우저면 window.confirm */
  function askDuplicate(info) {
    var sum = duplicateSummary(info);
    return new Promise(function (resolve) {
      var dlg = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('dup-dialog') : null;
      if (!dlg || typeof dlg.showModal !== 'function' || dlg.open) {
        resolve(window.confirm ? window.confirm(sum.plain) : true);
        return;
      }
      var bookEl = document.getElementById('dup-book');
      var whereEl = document.getElementById('dup-where');
      var otherEl = document.getElementById('dup-other');
      var cancelBtn = document.getElementById('dup-cancel');
      var okBtn = document.getElementById('dup-ok');
      if (bookEl) bookEl.textContent = '『' + sum.title + '』';
      if (whereEl) whereEl.textContent = sum.where;
      if (otherEl) { otherEl.textContent = sum.other; otherEl.hidden = !sum.other; }
      var settled = false;
      function finish(ok) {
        if (settled) return;
        settled = true;
        dlg.removeEventListener('cancel', onCancel);
        dlg.removeEventListener('click', onBackdrop);
        if (cancelBtn) cancelBtn.removeEventListener('click', onCancelClick);
        if (okBtn) okBtn.removeEventListener('click', onOkClick);
        try { if (dlg.open) dlg.close(); } catch (e) {}
        resolve(ok);
      }
      function onCancel(e) { if (e && e.preventDefault) e.preventDefault(); finish(false); }
      function onCancelClick() { finish(false); }
      function onOkClick() { finish(true); }
      function onBackdrop(e) {
        if (e.target !== dlg) return;
        var r = dlg.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) finish(false);
      }
      dlg.addEventListener('cancel', onCancel);
      dlg.addEventListener('click', onBackdrop);
      if (cancelBtn) cancelBtn.addEventListener('click', onCancelClick);
      if (okBtn) okBtn.addEventListener('click', onOkClick);
      try {
        dlg.showModal();
      } catch (e) {
        settled = true;
        resolve(window.confirm ? window.confirm(sum.plain) : true);
        return;
      }
      try { (cancelBtn || dlg).focus(); } catch (e) {}
    });
  }

  function handleRecordsPost(query, body) {
    var child = query.get('child') || '';
    if (!child) return jsonResponse(400, { error: '책장을 확인해 주세요.' });
    var rec = body && typeof body === 'object' ? body : {};
    if (!rec.title) return jsonResponse(400, { error: '책 제목을 입력해 주세요.' });
    var dup = findDuplicates(child, rec);
    if (!dup) return saveRecord(child, rec);
    return askDuplicate(dup).then(function (ok) {
      if (!ok) return jsonResponse(409, { error: '이미 등록된 책이라 등록하지 않았어요.', cancelled: true, duplicate: true });
      return saveRecord(child, rec);
    });
  }

  function saveRecord(child, rec) {
    var saved = {
      id: keyOf(rec) || (window.crypto && window.crypto.randomUUID ? window.crypto.randomUUID() : 'r-' + Date.now() + '-' + Math.random().toString(16).slice(2)),
      child: child,
      language: rec.language === 'en' ? 'en' : 'ko',
      isbn: String(rec.isbn || ''),
      title: String(rec.title || ''),
      author: String(rec.author || ''),
      publisher: String(rec.publisher || ''),
      pages: rec.pages === '' || rec.pages == null ? null : (Number(rec.pages) || null),
      cover: String(rec.cover || ''),
      date: String(rec.date || ''),
      rating: Number(rec.rating) >= 1 ? Number(rec.rating) : null,
      updatedAt: Date.now(),
      deleted: false
    };
    records[saved.id] = saved;
    markShelfIndexDirty();
    changeSeq++;
    dirty = true;
    saveLocal();
    notifyApply();
    schedulePush();
    return jsonResponse(200, publicRecord(saved));
  }

  /* 기록 삭제 — 실제로 지우지 않고 deleted 표시(tombstone)만 남깁니다.
     그래야 다른 기기·새로고침에서 예전 기록으로 다시 살아나지 않습니다.
     (listFor·buildShelfIndex 는 deleted 기록을 건너뜁니다.) */
  function handleDelete(query, body, pathId) {
    var ids = [];
    if (pathId) ids.push(pathId);
    if (body && Array.isArray(body.ids)) ids = ids.concat(body.ids);
    else if (body && body.id) ids.push(String(body.id));
    if (query && query.get('id')) ids.push(query.get('id'));

    var seen = {};
    var deleted = 0;
    var stamp = Date.now();
    ids.forEach(function (id) {
      id = String(id || '').trim();
      if (!id || seen[id]) return;
      seen[id] = 1;
      var r = records[id];
      if (!r || r.deleted) return;
      r.deleted = true;
      r.updatedAt = stamp;
      deleted++;
    });
    if (deleted) {
      markShelfIndexDirty();
      changeSeq++;
      dirty = true;
      saveLocal();
      notifyApply();
      schedulePush();
    }
    return jsonResponse(200, { deleted: deleted, total: Object.keys(records).length });
  }

  function handleMove(body) {
    var ids = (body && body.ids) || [];
    var to = body && body.to;
    if (!to) return jsonResponse(400, { error: '옮길 책장을 확인해 주세요.' });
    var moved = 0;
    var atDestination = 0;
    var stamp = Date.now();
    ids.forEach(function (id) {
      var r = records[id];
      if (!r || r.deleted) return;
      r.child = to;
      r.updatedAt = stamp;
      moved++;
      atDestination++;
    });
    if (moved) {
      changeSeq++;
      dirty = true;
      saveLocal();
      notifyApply();
      schedulePush();
    }
    return jsonResponse(200, { moved: moved, atDestination: atDestination });
  }

  function handleSearch(query) {
    var q = String(query.get('q') || '').replace(/\s+/g, ' ').trim();
    var limit = Number(query.get('limit')) || 10;
    var child = query.get('child') || '';
    if (!q) return jsonResponse(400, { error: '도서명을 입력해 주세요.' });
    return Promise.race([bootPromise, new Promise(function (r) { setTimeout(r, 1500); })])
      .then(function () { return searchBooks(q, limit, child); })
      .then(function (list) {
        return jsonResponse(200, { query: q, korean: /[\uAC00-\uD7A3]/.test(q), results: list });
      });
  }

  function handleBooks(query) {
    var isbn = normIsbn(query.get('isbn'));
    if (!/^(97[89][0-9]{10}|[0-9]{9}[0-9X])$/.test(isbn)) {
      return jsonResponse(400, { error: '책 뒤표지에 적힌 ISBN 번호를 확인해 주세요.' });
    }
    return Promise.race([bootPromise, new Promise(function (r) { setTimeout(r, 1200); })])
      .then(function () { return lookupBook(isbn); })
      .then(function (book) {
      if (!book) {
        return jsonResponse(404, { error: '책 정보를 찾지 못했어요. 책 정보를 직접 입력해 주세요.' });
      }
      return jsonResponse(200, book);
    });
  }

  function route(url, init) {
    var method = String((init && init.method) || 'GET').toUpperCase();
    var path = url.pathname;
    var name = '';
    /* DELETE /api/records/<id> (한 권 바로 삭제) */
    var one = path.match(/\/api\/records\/([^\/]+)$/);
    if (one && method === 'DELETE') {
      var rid = '';
      try { rid = decodeURIComponent(one[1]); } catch (e) { rid = one[1]; }
      if (rid === 'move') return null;
      return parseBody(init).then(function (body) { return handleDelete(query, body, rid); });
    }
    var m = path.match(/\/api\/(access|records|books|search)(\/move)?$/);
    if (!m) return null;
    name = m[1] + (m[2] || '');
    var query = url.searchParams;

    if (name === 'access') return handleAccess();
    if (name === 'records' && method === 'GET') return handleRecordsGet(query);
    if (name === 'records' && method === 'POST') {
      return parseBody(init).then(function (body) { return handleRecordsPost(query, body); });
    }
    if (name === 'records' && method === 'DELETE') {
      return parseBody(init).then(function (body) { return handleDelete(query, body, ''); });
    }
    if (name === 'records/move' && method === 'POST') {
      return parseBody(init).then(function (body) { return handleMove(body); });
    }
    if (name === 'books') return handleBooks(query);
    if (name === 'search' && method === 'GET') return handleSearch(query);
    return jsonResponse(404, { error: '지원하지 않는 요청이에요.' });
  }

  function parseBody(init) {
    if (!init) return Promise.resolve(null);
    if (init.body && typeof init.body === 'string') {
      try { return Promise.resolve(JSON.parse(init.body)); } catch (e) { return Promise.resolve(null); }
    }
    if (init.body && typeof init.body.then === 'function') {
      return init.body.then(function (t) { try { return JSON.parse(t); } catch (e) { return null; } });
    }
    return Promise.resolve(null);
  }

  window.fetch = function (input, init) {
    var raw = typeof input === 'string' ? input : (input && input.url) || '';
    var url;
    try { url = new URL(raw, window.location.href); } catch (e) { return originalFetch ? originalFetch(input, init) : Promise.reject(e); }
    var out = null;
    try { out = route(url, init); } catch (e) { out = jsonResponse(500, { error: '책장을 불러오지 못했어요.' }); }
    if (out) return Promise.resolve(out);
    return originalFetch ? originalFetch(input, init) : Promise.reject(new Error('no fetch'));
  };

  startLoops();

  window.__shelf = {
    count: function (child, language) { return listFor(child, language).length; },
    total: function () { return Object.keys(records).length; },
    state: function () { return { records: Object.keys(records).length, books: Object.keys(bookCache).length, online: online, dirty: dirty, lastSyncAt: lastSyncAt, lastError: lastError, booted: booted }; },
    sync: function () { return syncNow(); },
    poll: function () { return pollNow(); },
    pull: function () { return pull(true).then(function (r) { if (r && r.changed) { saveLocal(); notifyApply(); } return r; }); },
    lookup: function (isbn) { return lookupBook(normIsbn(isbn)); },
    search: function (q, limit, child) { return searchBooks(String(q || '').trim(), limit, child || ''); },
    detail: function (url) { return detailAladin(url); },
    cached: function (isbn) { var c = bookCache[normIsbn(isbn)]; return c ? { title: c.title, author: c.author, publisher: c.publisher, pages: c.pages, cover: c.cover } : null; },
    shelf: function (isbn) { var b = shelfBook(normIsbn(isbn)); return b ? { title: b.title, author: b.author, publisher: b.publisher, pages: b.pages, cover: b.cover, language: b.language } : null; }
  };

  log('데이터 계층 준비 완료');
})();
