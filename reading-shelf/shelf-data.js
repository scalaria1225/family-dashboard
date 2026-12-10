/* =========================================================
   우리 집 책장 — 데이터 계층 (GitHub Pages 판)
   ---------------------------------------------------------
   원본 앱(client.js)은 화면만 담당하고, 데이터는 모두 /api/* 로
   주고받습니다. 이 파일이 window.fetch 를 가로채서

     GET  /api/access
     GET  /api/records?child=&language=
     POST /api/records?child=
     POST /api/records/move
     GET  /api/books?isbn=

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

  /* ---------- 책 정보 조회 ---------- */
  function isKoreanIsbn(isbn) { return /^(97889|97911)/.test(isbn); }

  function fetchText(url, ms) {
    return withTimeout(originalFetch(url, { cache: 'no-store' }), ms || 12000).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    });
  }

  function normIsbn(t) { return String(t || '').replace(/[^0-9Xx]/g, '').toUpperCase(); }

  function looksKorean(title) { return /[\uAC00-\uD7A3]/.test(title || ''); }

  function bookFromAladinMarkdown(text, isbn) {
    if (!text || text.indexOf('aladin') === -1) return null;
    var title = '';
    /* 상품 페이지 상단의 책 제목 줄: "*   <제목>[![Image..검색](...SearchWord=<isbn>)" (시리즈명이 붙지 않은 깨끗한 제목) */
    var lines = text.split('\n');
    for (var i = 0; i < lines.length; i++) {
      var ln = lines[i];
      if (ln.indexOf('SearchWord=') > -1 && ln.indexOf('[![Image') > -1) {
        title = ln.replace(/^\s*\*\s+/, '').split('[![Image')[0].trim();
        if (title) break;
      }
    }
    var m;
    if (!title) {
      m = text.match(/^\s*Title:\s*(.+)$/m);
      if (m) {
        title = m[1].trim();
        var cut = title.indexOf(' | ');
        if (cut > 0) title = title.slice(0, cut).trim();
      }
    }
    if (!title) {
      m = text.match(/^\s*\*\s+\[([^\]]+)\]\([^)]*SearchWord=[^)]*\)/m);
      if (m) title = m[1].trim();
    }
    if (!title) return null;

    var author = '';
    m = text.match(/\[([^\]]+)\]\([^)]*AuthorSearch=[^)]*\)\s*\((?:지은이|글|지음)\)/);
    if (m) author = m[1].trim();

    var publisher = '';
    m = text.match(/\[([^\]]+)\]\([^)]*PublisherSearch=/);
    if (m) publisher = m[1].trim();

    var pages = null;
    m = text.match(/(?:^|\n)\s*\*?\s*([0-9][0-9,]{0,5})\s*쪽/);
    if (m) pages = Number(m[1].replace(/,/g, '')) || null;

    var cover = '';
    m = text.match(/https:\/\/image\.aladin\.co\.kr\/product\/[^\s)"'\]]+?\.jpg/);
    if (m) {
      cover = m[0];
      if (cover.indexOf('/cover200/') > -1) cover = cover.replace('/cover200/', '/cover500/');
    }

    var foundIsbn = '';
    m = text.match(/ISBN\s*:\s*([0-9Xx-]{10,17})/);
    if (m) foundIsbn = normIsbn(m[1]);
    if (foundIsbn && isbn && foundIsbn !== isbn) return null;

    return {
      isbn: isbn,
      title: title,
      language: looksKorean(title) ? 'ko' : 'en',
      author: author,
      publisher: publisher,
      pages: pages,
      cover: cover
    };
  }

  function lookupAladinReader(isbn) {
    var target = 'https://www.aladin.co.kr/shop/wproduct.aspx?ISBN=' + encodeURIComponent(isbn);
    return fetchText('https://r.jina.ai/' + target, 15000)
      .then(function (text) { return bookFromAladinMarkdown(text, isbn); })
      .catch(function () { return null; });
  }

  function bookFromAladinSearch(html, isbn) {
    if (!html || html.indexOf('ss_book_box') === -1) return null;
    var doc;
    try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (e) { return null; }
    var box = doc.querySelector('.ss_book_box');
    if (!box) return null;
    var link = box.querySelector('a.bo3');
    var title = link ? link.textContent.trim() : '';
    if (!title) return null;
    var img = box.querySelector('img.front_cover');
    var cover = img ? (img.getAttribute('src') || '') : '';
    if (cover.indexOf('/cover200/') > -1) cover = cover.replace('/cover200/', '/cover500/');
    var author = '', publisher = '';
    var lis = box.querySelectorAll('.ss_book_list li');
    for (var i = 0; i < lis.length; i++) {
      var t = lis[i].textContent.replace(/\s+/g, ' ').trim();
      if (t.indexOf('(지은이)') > -1 || t.indexOf('(글)') > -1) {
        var parts = t.split('|');
        author = (parts[0] || '').replace(/\(지은이\)|\(글\)|\(지음\)/g, '').replace(/,/g, '').trim();
        if (parts[1]) publisher = parts[1].trim();
        break;
      }
    }
    return {
      isbn: isbn, title: title,
      language: looksKorean(title) ? 'ko' : 'en',
      author: author, publisher: publisher, pages: null, cover: cover
    };
  }

  function lookupAladinSearch(isbn) {
    var target = 'https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=All&SearchWord=' + encodeURIComponent(isbn);
    return fetchText('https://api.allorigins.win/raw?url=' + encodeURIComponent(target), 15000)
      .then(function (html) { return bookFromAladinSearch(html, isbn); })
      .catch(function () { return null; });
  }

  function lookupOpenLibrary(isbn) {
    var url = 'https://openlibrary.org/api/books?bibkeys=ISBN:' + encodeURIComponent(isbn) + '&format=json&jscmd=data';
    return withTimeout(originalFetch(url, { cache: 'no-store' }), 12000)
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (obj) {
        var d = obj && obj['ISBN:' + isbn];
        if (!d || !d.title) return null;
        var author = d.authors && d.authors.length ? d.authors.map(function (a) { return a.name; }).join(', ') : '';
        var publisher = d.publishers && d.publishers.length ? d.publishers[0].name : '';
        var cover = (d.cover && (d.cover.large || d.cover.medium || d.cover.small)) || '';
        return {
          isbn: isbn, title: d.title,
          language: looksKorean(d.title) ? 'ko' : 'en',
          author: author, publisher: publisher,
          pages: d.number_of_pages || null,
          cover: cover
        };
      })
      .catch(function () { return null; });
  }

  function lookupBook(isbn) {
    var cached = bookCache[isbn];
    if (cached && cached.title) return Promise.resolve(cached);
    var steps = isKoreanIsbn(isbn)
      ? [lookupAladinReader, lookupAladinSearch, lookupOpenLibrary]
      : [lookupOpenLibrary, lookupAladinReader, lookupAladinSearch];
    return steps.reduce(function (p, step) {
      return p.then(function (found) {
        if (found) return found;
        return step(isbn).catch(function () { return null; });
      });
    }, Promise.resolve(null)).then(function (found) {
      if (!found) return null;
      found.at = Date.now();
      bookCache[isbn] = found;
      trimBookCache();
      changeSeq++;
      dirty = true;
      saveLocal();
      schedulePush(1200);
      return found;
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

  function handleRecordsPost(query, body) {
    var child = query.get('child') || '';
    if (!child) return jsonResponse(400, { error: '책장을 확인해 주세요.' });
    var rec = body && typeof body === 'object' ? body : {};
    if (!rec.title) return jsonResponse(400, { error: '책 제목을 입력해 주세요.' });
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
    changeSeq++;
    dirty = true;
    saveLocal();
    notifyApply();
    schedulePush();
    return jsonResponse(200, publicRecord(saved));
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

  function handleBooks(query) {
    var isbn = normIsbn(query.get('isbn'));
    if (!/^(97[89][0-9]{10}|[0-9]{9}[0-9X])$/.test(isbn)) {
      return jsonResponse(400, { error: '책 뒤표지에 적힌 ISBN 번호를 확인해 주세요.' });
    }
    return lookupBook(isbn).then(function (book) {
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
    var m = path.match(/\/api\/(access|records|books)(\/move)?$/);
    if (!m) return null;
    name = m[1] + (m[2] || '');
    var query = url.searchParams;

    if (name === 'access') return handleAccess();
    if (name === 'records' && method === 'GET') return handleRecordsGet(query);
    if (name === 'records' && method === 'POST') {
      return parseBody(init).then(function (body) { return handleRecordsPost(query, body); });
    }
    if (name === 'records/move' && method === 'POST') {
      return parseBody(init).then(function (body) { return handleMove(body); });
    }
    if (name === 'books') return handleBooks(query);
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
    pull: function () { return pull(true).then(function (r) { if (r && r.changed) { saveLocal(); notifyApply(); } return r; }); }
  };

  log('데이터 계층 준비 완료');
})();
