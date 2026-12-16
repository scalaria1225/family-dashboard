/* =========================================================
   완북 — 다 푼 문제집을 차곡차곡 쌓는 기록장
   ---------------------------------------------------------
   · 아이 구분: 예현 / 예서
   · 문제집 찾기: ① 알라딘 제목 검색(r.jina.ai 원문 HTML 경유)
                  ② 바코드 카메라 스캔(ZXing) · ISBN 직접 입력
                  ③ 제목만 직접 쓰기
   · 기록: 시작한 날 · 끝낸 날 → 책기둥(책등)이 아래에서 위로 쌓임
   · 이미지: 완북 기록 카드를 고해상도 PNG(1080px)로 만들어 저장·공유
   · 저장: localStorage + Supabase family_state 의 새 행 `wanbook_records`
           (reading_shelf / reading_wishlist 행은 읽지도 쓰지도 않음)
   ========================================================= */
(function () {
  'use strict';

  var FAMILY_KEY = 'd1dac21adb385994ca103e30dd4e4d05bcbcbab46deef536';
  var SB_URL = 'https://xuzeamakhvndgxpynwql.supabase.co';
  var SB_KEY = 'sb_publishable_OZtBDZ97ar3LgKrlC6v1kw_S--2E1Vk';
  var TABLE = 'family_state';
  var ROW = 'wanbook_records';
  var LS_KEY = 'wanbook:v1';
  var LS_CHILD = 'wanbook:child';

  var PUSH_DEBOUNCE = 650;
  var POLL_MS = 20000;
  var PULL_TIMEOUT = 8000;
  var PUSH_TIMEOUT = 12000;

  var CHILD_NAME = { yehyun: '예현', yeseo: '예서' };
  var PALETTE = ['red', 'green', 'sky', 'mustard', 'cream', 'navy'];
  var TONE_HEX = { red: '#C83E2B', green: '#2E6F40', sky: '#79B4D9', mustard: '#D9A53A', cream: '#F6E2B3', navy: '#23415A' };
  var TONE_INK = { red: '#FFF3DC', green: '#F7F0D8', sky: '#102A36', mustard: '#2A1D08', cream: '#1D1B18', navy: '#F7EFD9' };

  var origFetch = window.fetch ? window.fetch.bind(window) : null;

  /* ---------- 작은 도우미 ---------- */
  function $(id) { return document.getElementById(id); }
  function nowIso() { return new Date().toISOString(); }
  function pad2(n) { return ('0' + n).slice(-2); }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function cleanText(s) { return String(s == null ? '' : s).replace(/[\u00a0\s]+/g, ' ').trim(); }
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
  function isIsbnLike(s) {
    var n = toIsbn13(s);
    return /^(978|979)[0-9]{10}$/.test(n) || /^[0-9]{9}[0-9X]$/.test(normIsbn(s));
  }
  function dateOk(s) { return /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(String(s || '')) && !isNaN(parseYmd(s).getTime()); }
  function parseYmd(s) {
    var p = String(s || '').split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }
  function fmtShort(s) {
    if (!dateOk(s)) return '';
    var d = parseYmd(s);
    return (d.getMonth() + 1) + '.' + d.getDate();
  }
  function fmtKorean(s) {
    var d = parseYmd(s);
    var wd = ['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'][d.getDay()];
    return { main: (d.getMonth() + 1) + '월 ' + d.getDate() + '일', sub: d.getFullYear() + '년 · ' + wd };
  }
  function daysInclusive(start, end) {
    var a = parseYmd(start), b = parseYmd(end);
    var ua = Date.UTC(a.getFullYear(), a.getMonth(), a.getDate());
    var ub = Date.UTC(b.getFullYear(), b.getMonth(), b.getDate());
    return Math.round((ub - ua) / 86400000) + 1;
  }
  function hashStr(s) {
    var h = 2166136261;
    s = String(s || '');
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return Math.abs(h >>> 0);
  }
  function uuid() {
    try {
      if (window.crypto && window.crypto.randomUUID) return window.crypto.randomUUID();
      if (window.crypto && window.crypto.getRandomValues) {
        var b = new Uint8Array(16);
        window.crypto.getRandomValues(b);
        b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
        var hx = [].map.call(b, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('');
        return hx.slice(0, 8) + '-' + hx.slice(8, 12) + '-' + hx.slice(12, 16) + '-' + hx.slice(16, 20) + '-' + hx.slice(20);
      }
    } catch (e) {}
    return 'w-' + Date.now().toString(36) + '-' + Math.random().toString(16).slice(2, 10);
  }
  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var t = setTimeout(function () { if (!done) { done = true; reject(new Error('timeout')); } }, ms);
      promise.then(function (v) { if (!done) { done = true; clearTimeout(t); resolve(v); } },
        function (e) { if (!done) { done = true; clearTimeout(t); reject(e); } });
    });
  }

  /* ---------- 저장소 · 동기화 ---------- */
  var records = {};
  var child = 'yehyun';
  var loaded = false;
  var online = true;
  var dirty = false;
  var syncing = false;
  var pending = false;
  var changeSeq = 0;
  var lastUpdatedAt = null;
  var pushTimer = null;
  var lastError = '';

  function loadLocal() {
    try {
      var raw = window.localStorage.getItem(LS_KEY);
      if (!raw) return;
      var data = JSON.parse(raw);
      if (data && data.records) {
        var src = Array.isArray(data.records) ? data.records : Object.keys(data.records).map(function (k) { return data.records[k]; });
        src.forEach(function (r) {
          if (!r || !r.id) return;
          var rec = normalizeRecord(r, null);
          if (rec) records[rec.id] = rec;
        });
      }
    } catch (e) { lastError = String(e && e.message || e); }
    try {
      var savedChild = window.localStorage.getItem(LS_CHILD);
      if (savedChild === 'yehyun' || savedChild === 'yeseo') child = savedChild;
    } catch (e) {}
  }

  function saveLocal() {
    try {
      window.localStorage.setItem(LS_KEY, JSON.stringify({ v: 1, savedAt: nowIso(), records: records }));
    } catch (e) { lastError = String(e && e.message || e); }
  }

  function normalizeRecord(r, prev) {
    if (!r || !r.id) return null;
    var id = String(r.id);
    var rec = {
      id: id,
      child: r.child === 'yeseo' ? 'yeseo' : 'yehyun',
      title: cleanText(r.title),
      publisher: cleanText(r.publisher),
      author: cleanText(r.author),
      isbn: normIsbn(r.isbn),
      cover: String(r.cover || ''),
      startDate: dateOk(r.startDate) ? r.startDate : '',
      endDate: dateOk(r.endDate) ? r.endDate : '',
      color: PALETTE.indexOf(r.color) !== -1 ? r.color : ((prev && prev.color) || PALETTE[0]),
      createdAt: Number(r.createdAt) || (prev && prev.createdAt) || Date.now(),
      updatedAt: Number(r.updatedAt) || (prev && prev.updatedAt) || Date.now(),
      deleted: !!r.deleted
    };
    return rec;
  }

  function mergeRecord(r) {
    if (!r || !r.id) return false;
    var id = String(r.id);
    var cur = records[id];
    var next = normalizeRecord(r, cur);
    if (!next) return false;
    if (cur && Number(cur.updatedAt || 0) >= next.updatedAt) return false;
    records[id] = next;
    return true;
  }

  function sbHeaders(extra) {
    var h = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY };
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }

  function pull(full) {
    if (!origFetch) return Promise.resolve({ error: true });
    var url = SB_URL + '/rest/v1/' + TABLE + '?id=eq.' + encodeURIComponent(ROW) + '&select=' + (full ? 'data,updated_at' : 'updated_at');
    return withTimeout(origFetch(url, { headers: sbHeaders(), cache: 'no-store' }), PULL_TIMEOUT)
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (rows) {
        var row = rows && rows[0];
        if (!row) return { empty: true };
        if (!full) {
          if (lastUpdatedAt && row.updated_at === lastUpdatedAt) return { unchanged: true };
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
            for (var id in data.records) {
              if (Object.prototype.hasOwnProperty.call(data.records, id) && mergeRecord(data.records[id])) changed = true;
            }
          }
        }
        online = true;
        return { empty: false, changed: changed };
      })
      .catch(function (e) {
        online = false;
        lastError = String(e && e.message || e);
        return { error: true };
      });
  }

  function push() {
    if (!origFetch) return Promise.resolve(false);
    var sentSeq = changeSeq;
    var stamp = nowIso();
    var payload = {
      _rev: stamp,
      app: 'wanbook',
      updatedAt: stamp,
      records: Object.keys(records).map(function (id) { return records[id]; })
    };
    var body = JSON.stringify([{ id: ROW, data: payload, updated_at: stamp }]);
    return withTimeout(origFetch(SB_URL + '/rest/v1/' + TABLE, {
      method: 'POST',
      headers: sbHeaders({
        'Content-Type': 'application/json',
        Prefer: 'resolution=merge-duplicates,return=minimal'
      }),
      body: body
    }), PUSH_TIMEOUT).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      online = true;
      lastUpdatedAt = stamp;
      if (changeSeq === sentSeq) dirty = false;
      return true;
    }).catch(function (e) {
      online = false;
      lastError = String(e && e.message || e);
      return false;
    });
  }

  function syncNow() {
    if (syncing) { pending = true; return Promise.resolve(false); }
    syncing = true;
    return pull(true).then(function (res) {
      if (res && res.error) { syncing = false; updateSyncStatus(); return false; }
      if (res && res.changed) { saveLocal(); renderAll(); }
      if (!dirty) { syncing = false; updateSyncStatus(); return true; }
      return push().then(function (ok) {
        syncing = false;
        updateSyncStatus();
        if (pending || dirty) { pending = false; schedulePush(300); }
        return ok;
      });
    }, function (e) {
      syncing = false;
      lastError = String(e && e.message || e);
      updateSyncStatus();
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
      if (res && res.error) { updateSyncStatus(); return false; }
      if (res && res.changed) { saveLocal(); renderAll(); }
      updateSyncStatus();
      if (dirty) return syncNow();
      return true;
    }).catch(function () { return false; });
  }

  function markDirty() {
    changeSeq++;
    dirty = true;
    saveLocal();
    updateSyncStatus();
    schedulePush();
  }

  function activeRecords(childId) {
    var out = [];
    for (var id in records) {
      if (!Object.prototype.hasOwnProperty.call(records, id)) continue;
      var r = records[id];
      if (!r || r.deleted || r.child !== childId) continue;
      out.push(r);
    }
    out.sort(function (a, b) {
      var da = a.endDate || '', db = b.endDate || '';
      if (da !== db) return da < db ? -1 : 1;
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return a.id < b.id ? -1 : 1;
    });
    return out;
  }

  function nextColor(childId) {
    var n = activeRecords(childId).length;
    return PALETTE[n % PALETTE.length];
  }

  /* ---------- 화면 ---------- */
  var knownIds = {};
  var firstRenderDone = false;

  function updateSyncStatus() {
    var el = $('sync-status');
    if (!el) return;
    el.classList.toggle('is-local', !online);
    if (!loaded) { el.textContent = '불러오는 중…'; return; }
    if (!online) { el.textContent = '지금은 이 기기에만 저장돼요 · 연결되면 가족과 함께 저장'; return; }
    if (dirty || syncing) { el.textContent = '저장하는 중…'; return; }
    el.textContent = '가족과 함께 저장돼요';
  }

  function renderAll() {
    renderHeader();
    renderHero();
    renderTower();
    updateSyncStatus();
  }

  function renderHeader() {
    ['yehyun', 'yeseo'].forEach(function (c) {
      var tab = $('tab-' + c);
      if (tab) tab.setAttribute('aria-selected', c === child ? 'true' : 'false');
    });
  }

  function renderHero() {
    var list = activeRecords(child);
    $('hero-child').textContent = CHILD_NAME[child];
    $('hero-count').textContent = String(list.length);
    var note = $('hero-note');
    var latest = $('tower-latest');
    if (!list.length) {
      note.textContent = '첫 문제집을 기다리고 있어요';
      latest.textContent = '';
    } else {
      var last = list[list.length - 1];
      note.textContent = '최근 ' + fmtShort(last.endDate) + ' 완북';
      latest.textContent = '최근 ' + fmtShort(last.endDate) + ' · ' + list.length + '권';
    }
    var ex = $('export-btn');
    if (ex) ex.disabled = !list.length;
  }

  function renderTower() {
    var list = activeRecords(child);
    var tower = $('tower');
    var empty = $('tower-empty');
    var wrap = $('tower-wrap');
    tower.replaceChildren();
    wrap.classList.toggle('has-books', list.length > 0);
    empty.hidden = list.length > 0;

    list.forEach(function (r) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'spine tone-' + r.color;
      btn.dataset.id = r.id;
      var h = hashStr(r.id);
      btn.style.setProperty('--w', (84 + (h % 13)) + '%');
      btn.style.setProperty('--h', (44 + ((Math.floor(h / 16)) % 5)) + 'px');
      if (firstRenderDone && !knownIds[r.id]) btn.classList.add('spine-new');
      knownIds[r.id] = true;

      var t = document.createElement('span');
      t.className = 'spine-title';
      t.textContent = r.title;
      var d = document.createElement('span');
      d.className = 'spine-date';
      d.textContent = fmtShort(r.endDate);
      btn.appendChild(t);
      btn.appendChild(d);
      var kr = fmtKorean(r.endDate);
      btn.setAttribute('aria-label', r.title + ', ' + kr.main + ' 완북. 눌러서 자세히 보기');
      btn.addEventListener('click', function () { openDetail(r.id); });
      tower.appendChild(btn);
    });
    firstRenderDone = true;
  }

  function buildCover(container, rec, big) {
    container.replaceChildren();
    container.className = 'cover' + (big ? ' big' : '');
    if (!rec) return;
    /* 색 표지를 먼저 깔고, 표지 사진이 오면 그 위에 덮습니다. 사진이 실패하면 색 표지가 그대로 남습니다. */
    container.appendChild(makeCoverFallback(rec));
    if (rec.cover) {
      var img = document.createElement('img');
      img.alt = '';
      img.referrerPolicy = 'no-referrer';
      img.loading = 'eager';
      img.src = rec.cover;
      img.addEventListener('error', function () { if (img.parentNode === container) container.removeChild(img); });
      container.appendChild(img);
    }
  }

  function makeCoverFallback(rec) {
    var el = document.createElement('span');
    el.className = 'cover-fallback';
    el.style.setProperty('--sp-bg', TONE_HEX[rec.color] || TONE_HEX.red);
    el.style.setProperty('--sp-ink', TONE_INK[rec.color] || '#FFF3DC');
    var t = rec.title || '완북';
    el.textContent = t.length > 16 ? t.slice(0, 15) + '…' : t;
    return el;
  }

  /* ---------- 알림 ---------- */
  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3200);
  }

  /* ---------- 아이 전환 ---------- */
  function switchChild(next) {
    if (next === child) return;
    child = next;
    try { window.localStorage.setItem(LS_CHILD, child); } catch (e) {}
    var tower = $('tower');
    tower.classList.remove('is-fading');
    void tower.offsetWidth;
    tower.classList.add('is-fading');
    renderAll();
  }

  /* ---------- 문제집 상세 ---------- */
  var detailId = null;
  var detailEditing = false;
  var deleteArmed = false;
  var deleteArmTimer = null;

  function setDetailEdit(on) {
    detailEditing = on;
    $('d-datecard').hidden = on;
    $('d-edit').hidden = !on;
    $('d-edit-btn').hidden = on;
    $('d-save-btn').hidden = !on;
    $('d-cancel-btn').hidden = !on;
    $('d-delete-btn').hidden = on;
    $('d-error').hidden = true;
  }

  function openDetail(id) {
    var r = records[id];
    if (!r || r.deleted) return;
    detailId = id;
    detailEditing = false;
    deleteArmed = false;
    clearTimeout(deleteArmTimer);
    $('d-delete-btn').classList.remove('confirm');
    $('d-delete-btn').textContent = '지우기';

    $('d-child').textContent = CHILD_NAME[r.child] + ' · 완북';
    $('d-title').textContent = r.title;
    var metaParts = [];
    if (r.publisher) metaParts.push(r.publisher);
    if (r.author) metaParts.push(r.author);
    if (r.isbn) metaParts.push('ISBN ' + r.isbn);
    var meta = $('d-meta');
    meta.textContent = metaParts.join(' · ');
    meta.hidden = !metaParts.length;
    buildCover($('d-cover'), r, true);

    if (r.startDate) {
      var ks = fmtKorean(r.startDate);
      $('d-start').innerHTML = escapeHtml(ks.main) + '<small>' + escapeHtml(ks.sub) + '</small>';
    } else {
      $('d-start').innerHTML = '—<small>시작한 날 없음</small>';
    }
    var ke = fmtKorean(r.endDate);
    $('d-end').innerHTML = escapeHtml(ke.main) + '<small>' + escapeHtml(ke.sub) + '</small>';
    if (r.startDate) {
      var n = daysInclusive(r.startDate, r.endDate);
      if (n >= 1) {
        $('d-days').innerHTML = (n === 1 ? '하루 만에' : escapeHtml(String(n)) + '일') + '<small>시작한 날 포함</small>';
      } else {
        $('d-days').innerHTML = '—<small>날짜 확인 필요</small>';
      }
    } else {
      $('d-days').innerHTML = '—<small>시작한 날을 넣으면 계산돼요</small>';
    }

    setDetailEdit(false);
    $('detail-dialog').showModal();
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function startDetailEdit() {
    var r = records[detailId];
    if (!r) return;
    $('e-title').value = r.title;
    $('e-publisher').value = r.publisher || '';
    $('e-start').value = r.startDate || '';
    $('e-end').value = r.endDate || '';
    setDetailEdit(true);
    $('d-error').hidden = true;
  }

  function saveDetailEdit() {
    var r = records[detailId];
    if (!r) return;
    var title = cleanText($('e-title').value);
    var publisher = cleanText($('e-publisher').value);
    var start = $('e-start').value || '';
    var end = $('e-end').value || '';
    var err = $('d-error');
    function fail(m) { err.textContent = m; err.hidden = false; }
    if (!title) { fail('제목을 적어 주세요.'); $('e-title').focus(); return; }
    if (!end || !dateOk(end)) { fail('끝낸 날을 골라 주세요.'); return; }
    if (start && !dateOk(start)) { fail('시작한 날을 다시 확인해 주세요.'); return; }
    if (start && start > end) { fail('시작한 날이 끝낸 날보다 늦어요.'); return; }

    var next = {};
    for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) next[k] = r[k];
    next.title = title;
    next.publisher = publisher;
    next.startDate = start;
    next.endDate = end;
    next.updatedAt = Date.now();
    records[r.id] = next;
    markDirty();
    $('detail-dialog').close();
    renderAll();
    toast('기록을 고쳤어요');
  }

  function deleteDetail() {
    var r = records[detailId];
    if (!r) return;
    var btn = $('d-delete-btn');
    if (!deleteArmed) {
      deleteArmed = true;
      btn.classList.add('confirm');
      btn.textContent = '한 번 더 누르면 지워요';
      clearTimeout(deleteArmTimer);
      deleteArmTimer = setTimeout(function () {
        deleteArmed = false;
        btn.classList.remove('confirm');
        btn.textContent = '지우기';
      }, 3500);
      return;
    }
    clearTimeout(deleteArmTimer);
    var next = {};
    for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) next[k] = r[k];
    next.deleted = true;
    next.updatedAt = Date.now();
    records[r.id] = next;
    markDirty();
    $('detail-dialog').close();
    renderAll();
    toast('책기둥에서 한 권을 뺐어요');
  }

  /* ---------- 알라딘 검색 · 조회 ---------- */
  function decodeEntities(s) {
    return String(s || '')
      .replace(/&#0?39;/g, "'").replace(/&#0?160;|&nbsp;/g, ' ')
      .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  }
  function stripTags(s) { return decodeEntities(String(s || '').replace(/<[^>]*>/g, ' ')); }

  function fetchWithTimeout(url, ms, init) {
    var opts = { cache: 'no-store' };
    for (var k in (init || {})) if (Object.prototype.hasOwnProperty.call(init, k)) opts[k] = init[k];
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
    var request = (origFetch || window.fetch)(url, opts);
    return Promise.race([request, timeout]).then(function (res) {
      clearTimeout(timer);
      return res;
    }, function (e) {
      clearTimeout(timer);
      if (ctrl) { try { ctrl.abort(); } catch (err) {} }
      throw e;
    });
  }

  /* r.jina.ai 는 짧은 순간에 요청이 몰리면 429(Per IP rate limit)를 주며
     retry-after 를 알려 줍니다. 그 시간만큼 기다렸다가 한두 번 더 시도합니다. */
  function jinaFetch(target, ms, tries) {
    tries = tries == null ? 2 : tries;
    return fetchWithTimeout('https://r.jina.ai/' + target, ms, { headers: { 'x-respond-with': 'html' } })
      .then(function (res) {
        if (res.status === 429 && tries > 0) {
          var wait = 1600;
          try {
            var ra = res.headers.get('retry-after');
            if (ra) wait = Math.min(5000, Math.max(900, Number(ra) * 1000 || 1600));
          } catch (e) {}
          return new Promise(function (resolve) { setTimeout(resolve, wait); })
            .then(function () { return jinaFetch(target, ms, tries - 1); });
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.text();
      });
  }

  var BINDING_RE = /\s*\((?:paperback|hardcover|hardback|board\s*book|boxed?\s*set[^)]*|library binding[^)]*|audio\s*cd|cd|mass market[^)]*|international edition)\)\s*$/i;
  function cleanTitle(t) { return decodeEntities(t).replace(/\s+/g, ' ').replace(BINDING_RE, '').trim(); }
  function normTitle(t) { return String(t || '').toLowerCase().replace(/[^0-9a-z\uAC00-\uD7A3]/g, ''); }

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

    var foundIsbn = '';
    m = (info || html).match(/ISBN\s*:\s*([0-9Xx][0-9Xx-]{8,16})/);
    if (m) foundIsbn = normIsbn(m[1]);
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
      author: author,
      publisher: publisher,
      cover: cover,
      src: 'aladin'
    };
  }

  function lookupAladinProduct(isbn) {
    var target = 'https://www.aladin.co.kr/shop/wproduct.aspx?ISBN=' + encodeURIComponent(isbn);
    return jinaFetch(target, 5200, 1)
      .then(function (html) { return bookFromAladinHtml(html, isbn); });
  }
  function lookupAladinAlt(isbn) {
    var target = 'https://www.aladin.co.kr/m/mproduct.aspx?ISBN=' + encodeURIComponent(isbn);
    return jinaFetch(target, 4200, 1)
      .then(function (html) { return bookFromAladinHtml(html, isbn); });
  }
  function lookupGoogleBooks(isbn) {
    var url = 'https://www.googleapis.com/books/v1/volumes?country=KR&q=isbn:' + encodeURIComponent(isbn);
    return fetchWithTimeout(url, 2600)
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (obj) {
        var v = obj && obj.items && obj.items[0] && obj.items[0].volumeInfo;
        if (!v || !v.title) return null;
        var cover = (v.imageLinks && (v.imageLinks.thumbnail || v.imageLinks.smallThumbnail)) || '';
        cover = String(cover).replace(/^http:/, 'https:').replace(/&zoom=\d+/, '');
        return {
          isbn: isbn,
          title: decodeEntities(v.title + (v.subtitle ? ' ' + v.subtitle : '')),
          author: (v.authors || []).join(', '),
          publisher: v.publisher || '',
          cover: cover,
          src: 'google'
        };
      });
  }

  function firstGood(promises, ms) {
    return new Promise(function (resolve) {
      var done = false;
      var left = promises.length;
      var timer = setTimeout(function () { if (!done) { done = true; resolve(null); } }, ms);
      promises.forEach(function (p) {
        Promise.resolve(p).then(function (v) {
          if (done) return;
          if (v && v.title) { done = true; clearTimeout(timer); resolve(v); return; }
          left--;
          if (left === 0) { done = true; clearTimeout(timer); resolve(null); }
        }, function () {
          left--;
          if (left === 0 && !done) { done = true; clearTimeout(timer); resolve(null); }
        });
      });
    });
  }

  function lookupIsbn(isbn) {
    return firstGood([lookupAladinProduct(isbn), lookupGoogleBooks(isbn)], 7500).then(function (book) {
      if (book) return book;
      return lookupAladinAlt(isbn).catch(function () { return null; });
    });
  }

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
        isbn: '',
        cover: cover,
        detailUrl: im ? 'https://www.aladin.co.kr/shop/wproduct.aspx?ItemId=' + im[1] : ''
      });
    }
    return out;
  }

  function searchAladinWords(q, limit, target) {
    var page = 'https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=' +
      (target || 'Book') + '&SearchWord=' + encodeURIComponent(q);
    return jinaFetch(page, 8000, 2)
      .then(function (html) { return parseAladinResults(html, limit); });
  }

  function searchBooks(q, limit) {
    var korean = /[\uAC00-\uD7A3]/.test(q);
    var jobs = korean
      ? [searchAladinWords(q, limit * 2, 'Book')]
      : [searchAladinWords(q, limit, 'Book'), searchAladinWords(q, limit, 'Foreign')];
    var safe = jobs.map(function (p) {
      return p.then(function (r) { return { ok: true, list: r || [] }; }, function () { return { ok: false, list: [] }; });
    });
    return Promise.all(safe).then(function (results) {
      if (!results.some(function (r) { return r.ok; })) throw new Error('search failed');
      var seen = {}, all = [];
      results.forEach(function (res) {
        res.list.forEach(function (b) {
          if (!b || !b.title) return;
          var key = normTitle(b.title);
          if (!key || seen[key]) return;
          seen[key] = 1;
          all.push(b);
        });
      });
      var key = normTitle(q);
      function rank(t) {
        var n = normTitle(t);
        if (!n) return 9;
        if (n === key) return 0;
        if (n.indexOf(key) === 0) return 1;
        if (n.indexOf(key) > 0) return 2;
        return 3;
      }
      all.forEach(function (b, i) { b._order = i; });
      all.sort(function (a, b) { return (rank(a.title) - rank(b.title)) || (a._order - b._order); });
      var titled = all.filter(function (b) { return rank(b.title) <= 2; });
      var chosen = titled.length >= 3 ? titled : all;
      return chosen.slice(0, limit);
    });
  }

  function detailAladin(url) {
    if (!/^https:\/\/(www\.|m\.)?aladin\.co\.kr\//.test(String(url || ''))) return Promise.reject(new Error('bad url'));
    return jinaFetch(url, 6500, 2)
      .then(function (html) {
        var b = bookFromAladinHtml(html, '');
        if (!b) return null;
        b.title = cleanTitle(b.title);
        return b;
      });
  }

  /* ---------- 문제집 올리기 ---------- */
  var add = { mode: 'search', picked: null, searchSeq: 0, isbnSeq: 0, lastQuery: '', manualIsbn: '', manualCover: '' };
  var scanReader = null;

  function setNote(id, msg) {
    var el = $(id);
    if (!el) return;
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function showAddError(msg) {
    var el = $('add-error');
    el.textContent = msg || '';
    el.hidden = !msg;
  }

  function updatePickedUI() {
    var box = $('picked');
    if (add.mode === 'manual' || !add.picked) {
      box.hidden = true;
      return;
    }
    var p = add.picked;
    buildCover($('picked-cover'), { title: p.title, cover: p.cover, color: nextColor(child) }, false);
    $('picked-title').textContent = p.title;
    var meta = [];
    if (p.publisher) meta.push(p.publisher);
    if (p.author) meta.push(p.author);
    if (p.isbn) meta.push('ISBN ' + p.isbn);
    $('picked-meta').textContent = meta.join(' · ');
    $('picked-meta').hidden = !meta.length;
    box.hidden = false;
  }

  function setMode(mode) {
    add.mode = mode;
    var tabs = document.querySelectorAll('.mode-tabs button');
    for (var i = 0; i < tabs.length; i++) tabs[i].setAttribute('aria-selected', tabs[i].dataset.mode === mode ? 'true' : 'false');
    var panes = document.querySelectorAll('.mode-pane');
    for (var j = 0; j < panes.length; j++) panes[j].hidden = panes[j].dataset.pane !== mode;
    if (mode !== 'scan') stopScan();
    if (mode === 'manual') {
      var q = cleanText($('search-q').value) || add.lastQuery;
      if (!$('m-title').value && q) $('m-title').value = q;
    }
    updatePickedUI();
  }

  function openAdd() {
    add.picked = null;
    add.searchSeq++;
    add.isbnSeq++;
    add.lastQuery = '';
    add.manualIsbn = '';
    add.manualCover = '';
    add.mode = 'search';
    $('search-q').value = '';
    $('search-results').replaceChildren();
    setNote('search-status', '');
    $('search-to-manual').hidden = true;
    $('isbn-input').value = '';
    $('isbn-input').placeholder = '뒤표지 ISBN 직접 입력';
    setNote('scan-status', '');
    stopScan();
    $('m-title').value = '';
    $('m-publisher').value = '';
    $('m-title').placeholder = '예: 기적의 계산법 7권';
    $('add-start').value = '';
    $('add-end').value = todayStr();
    showAddError('');
    $('picked').hidden = true;
    setMode('search');
    $('add-dialog').showModal();
  }

  function renderResults(list) {
    var ul = $('search-results');
    ul.replaceChildren();
    list.forEach(function (b) {
      var li = document.createElement('li');
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'result';

      var cover = document.createElement('div');
      cover.className = 'cover';
      if (b.cover) {
        var img = document.createElement('img');
        img.alt = '';
        img.loading = 'lazy';
        img.referrerPolicy = 'no-referrer';
        img.src = b.cover;
        img.addEventListener('error', function () { img.remove(); });
        cover.appendChild(img);
      }
      var body = document.createElement('span');
      body.className = 'result-body';
      var tt = document.createElement('span');
      tt.className = 'result-title';
      tt.textContent = b.title;
      var mm = document.createElement('span');
      mm.className = 'result-meta';
      mm.textContent = [b.author, b.publisher].filter(Boolean).join(' · ') || '출판사 정보 없음';
      body.appendChild(tt);
      body.appendChild(mm);
      var go = document.createElement('span');
      go.className = 'result-go';
      go.setAttribute('aria-hidden', 'true');
      go.textContent = '›';

      btn.appendChild(cover);
      btn.appendChild(body);
      btn.appendChild(go);
      btn.addEventListener('click', function () { selectPicked(b); });
      li.appendChild(btn);
      ul.appendChild(li);
    });
  }

  function runSearch() {
    var q = cleanText($('search-q').value);
    if (!q) {
      setNote('search-status', '찾을 문제집 제목을 적어 주세요.');
      $('search-q').focus();
      return;
    }
    add.lastQuery = q;
    var seq = ++add.searchSeq;
    setNote('search-status', '알라딘에서 찾고 있어요…');
    $('search-results').replaceChildren();
    $('search-to-manual').hidden = true;
    searchBooks(q, 10).then(function (list) {
      if (seq !== add.searchSeq) return;
      if (!list.length) {
        setNote('search-status', '검색 결과가 없어요. 제목만 직접 적어 기록할 수 있어요.');
        $('search-to-manual').hidden = false;
        return;
      }
      renderResults(list);
      setNote('search-status', list.length + '권을 찾았어요. 고르면 아래에서 날짜를 정해 기록할 수 있어요.');
      $('search-to-manual').hidden = false;
    }).catch(function () {
      if (seq !== add.searchSeq) return;
      setNote('search-status', '검색이 잠시 막혔어요. 제목만 직접 적어 기록할 수 있어요.');
      $('search-to-manual').hidden = false;
    });
  }

  function selectPicked(book) {
    add.picked = {
      title: book.title || '',
      publisher: book.publisher || '',
      author: book.author || '',
      isbn: book.isbn || '',
      cover: book.cover || '',
      detailUrl: book.detailUrl || ''
    };
    updatePickedUI();
    showAddError('');
    if (add.mode === 'scan') setNote('scan-status', '');

    var ref = add.picked;
    if (!ref.isbn && ref.detailUrl) {
      detailAladin(ref.detailUrl).then(function (d) {
        if (add.picked !== ref || !d) return;
        ref.isbn = d.isbn || ref.isbn;
        ref.cover = d.cover || ref.cover;
        ref.publisher = ref.publisher || d.publisher;
        ref.author = ref.author || d.author;
        updatePickedUI();
      }).catch(function () {});
    }
    var box = $('picked');
    if (box && box.scrollIntoView) {
      setTimeout(function () {
        try { box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) {}
      }, 60);
    }
  }

  /* ---------- 바코드 카메라 ---------- */
  function cameraErrorText(e) {
    var name = e && (e.name || '');
    if (name === 'NotAllowedError' || name === 'SecurityError') return '카메라 권한이 꺼져 있어요. 사파리 설정에서 카메라를 허용하거나, ISBN을 직접 넣어 주세요.';
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return '카메라를 찾지 못했어요. ISBN을 직접 넣어 주세요.';
    if (name === 'NotReadableError') return '카메라를 다른 앱이 쓰고 있어요. 잠시 뒤 다시 눌러 주세요.';
    return '카메라를 열지 못했어요. ISBN을 직접 넣어 주세요.';
  }

  function stopScan() {
    var r = scanReader;
    scanReader = null;
    if (r) { try { r.reset(); } catch (e) {} }
    var video = $('scan-video');
    if (video) {
      try {
        var s = video.srcObject;
        if (s && s.getTracks) s.getTracks().forEach(function (t) { try { t.stop(); } catch (e) {} });
        video.srcObject = null;
      } catch (e) {}
    }
    var stage = $('scan-stage');
    if (stage) stage.classList.remove('on');
    var btn = $('scan-start');
    if (btn) btn.textContent = '카메라로 바코드 찍기';
  }

  function startScan() {
    if (!window.ZXing || !window.ZXing.BrowserMultiFormatReader) {
      setNote('scan-status', '바코드 기능을 불러오지 못했어요. ISBN을 직접 넣어 주세요.');
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setNote('scan-status', '카메라는 https 주소에서만 열려요. ISBN을 직접 넣어 주세요.');
      return;
    }
    stopScan();
    var hints = new Map();
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [
      ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8,
      ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.CODE_128
    ]);
    hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
    var reader = new ZXing.BrowserMultiFormatReader(hints);
    scanReader = reader;
    var stage = $('scan-stage');
    stage.classList.add('on');
    $('scan-start').textContent = '카메라 닫기';
    setNote('scan-status', '문제집 뒤표지의 ISBN 바코드를 네모 안에 비춰 주세요…');
    var video = $('scan-video');
    reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' } }, audio: false }, video, function (result) {
      if (scanReader !== reader) return;
      if (!result) return;
      var raw = result.getText ? result.getText() : String(result);
      var code = normIsbn(raw);
      var isbn13 = toIsbn13(code);
      if (/^(978|979)[0-9]{10}$/.test(isbn13) || /^[0-9]{9}[0-9X]$/.test(code)) {
        stopScan();
        lookupIsbnFlow(isbn13 || code, 'scan-status');
      } else {
        setNote('scan-status', 'ISBN 바코드가 아니에요. 문제집 뒤표지의 978… 바코드를 비춰 주세요.');
      }
    }).catch(function (e) {
      if (scanReader !== reader) return;
      stopScan();
      setNote('scan-status', cameraErrorText(e));
    });
  }

  function lookupIsbnFlow(rawIsbn, noteId) {
    var isbn = toIsbn13(normIsbn(rawIsbn));
    if (!isIsbnLike(isbn)) {
      setNote(noteId || 'scan-status', 'ISBN 번호를 다시 확인해 주세요. (978으로 시작하는 13자리)');
      return;
    }
    var seq = ++add.isbnSeq;
    setNote(noteId || 'scan-status', '알라딘에서 문제집을 찾고 있어요…');
    lookupIsbn(isbn).then(function (book) {
      if (seq !== add.isbnSeq) return;
      if (book && book.title) {
        if (noteId === 'scan-status') setNote('scan-status', '찾았어요. 아래에서 날짜를 확인해 주세요.');
        selectPicked(book);
      } else {
        add.manualIsbn = isbn;
        add.manualCover = '';
        $('m-title').value = '';
        $('m-publisher').value = '';
        $('m-title').placeholder = '제목을 직접 적어 주세요';
        setMode('manual');
        toast('알라딘에서 찾지 못했어요. 제목만 적어 기록할 수 있어요.');
        try { $('m-title').focus(); } catch (e) {}
      }
    }).catch(function () {
      if (seq !== add.isbnSeq) return;
      var again = isIsbnLike(isbn);
      if (again) { setNote(noteId || 'scan-status', '찾는 중에 연결이 끊겼어요. 잠시 뒤 다시 눌러 주세요.'); }
    });
  }

  function saveAdd() {
    showAddError('');
    var title, publisher, author, isbn, cover;
    if (add.mode === 'manual') {
      title = cleanText($('m-title').value);
      publisher = cleanText($('m-publisher').value);
      author = '';
      isbn = add.manualIsbn || '';
      cover = add.manualCover || '';
      if (!title) { showAddError('문제집 제목을 적어 주세요.'); $('m-title').focus(); return; }
    } else {
      if (!add.picked) {
        showAddError(add.mode === 'scan' ? '바코드를 찍거나 ISBN을 넣어 문제집을 찾아 주세요.' : '찾은 문제집을 먼저 골라 주세요.');
        return;
      }
      title = cleanText(add.picked.title);
      publisher = cleanText(add.picked.publisher);
      author = cleanText(add.picked.author);
      isbn = add.picked.isbn || '';
      cover = add.picked.cover || '';
      if (!title) { showAddError('제목이 없는 문제집이에요. 직접 쓰기에서 제목을 적어 주세요.'); return; }
    }
    var start = $('add-start').value || '';
    var end = $('add-end').value || '';
    if (!end || !dateOk(end)) { showAddError('끝낸 날을 골라 주세요.'); return; }
    if (start && !dateOk(start)) { showAddError('시작한 날을 다시 확인해 주세요.'); return; }
    if (start && start > end) { showAddError('시작한 날이 끝낸 날보다 늦어요.'); return; }

    var now = Date.now();
    var rec = {
      id: uuid(),
      child: child,
      title: title,
      publisher: publisher,
      author: author,
      isbn: normIsbn(isbn),
      cover: cover,
      startDate: start,
      endDate: end,
      color: nextColor(child),
      createdAt: now,
      updatedAt: now,
      deleted: false
    };
    records[rec.id] = rec;
    markDirty();
    stopScan();
    $('add-dialog').close();
    setTimeout(function () {
      renderAll();
      var wrap = $('tower-wrap');
      try { wrap.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    }, 90);
    toast('『' + title + '』 완북! 책기둥이 한 권 높아졌어요');
  }

  /* ---------- 이미지로 남기기 ---------- */
  var artCache = null;
  var exportBlob = null;
  var exportUrl = null;
  var exportFileName = 'wanbook.png';

  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { reject(new Error('image load failed')); };
      img.src = src;
    });
  }

  function drawRoundRect(g, x, y, w, h, r) {
    r = Math.min(r, h / 2, w / 2);
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function ellipsize(g, text, maxW) {
    text = String(text || '');
    if (g.measureText(text).width <= maxW) return text;
    var lo = 1, hi = text.length;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (g.measureText(text.slice(0, mid) + '…').width <= maxW) lo = mid; else hi = mid - 1;
    }
    return text.slice(0, lo).trim() + '…';
  }

  function generateExport(list) {
    var fontJobs = [];
    try {
      if (document.fonts && document.fonts.load) {
        fontJobs.push(document.fonts.load('700 100px "Gowun Batang"'));
        fontJobs.push(document.fonts.load('900 40px "Noto Sans KR"'));
        fontJobs.push(document.fonts.load('700 30px "Noto Sans KR"'));
        fontJobs.push(document.fonts.load('500 24px "Noto Sans KR"'));
      }
    } catch (e) {}
    var fontsReady = Promise.all(fontJobs.map(function (p) { return p.catch(function () {}); })).then(function () {
      if (document.fonts && document.fonts.ready) return document.fonts.ready.catch(function () {});
    });
    var artReady = artCache ? Promise.resolve(artCache) : loadImage('./assets/tintin-reading.png?v=20261216-3').then(function (img) { artCache = img; return img; }, function () { return null; });

    return Promise.all([fontsReady, artReady]).then(function (res) {
      var art = res[1];
      var W = 1080;
      var n = list.length;
      var spineH = 70, gap = 10;
      var H = Math.max(1350, 700 + n * (spineH + gap) + 170);
      var c = document.createElement('canvas');
      c.width = W;
      c.height = H;
      var g = c.getContext('2d');

      /* 바탕 — 땡땡 그림의 노란색 */
      var bg = g.createRadialGradient(W / 2, -120, 80, W / 2, -120, H * 0.95);
      bg.addColorStop(0, '#F8D68C');
      bg.addColorStop(0.55, '#F4CE80');
      bg.addColorStop(1, '#EFC772');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);

      var pad = 80;
      g.textBaseline = 'alphabetic';
      g.textAlign = 'left';

      /* 작은 책등 마크 + 완북 */
      var markX = pad, markY = 70;
      var markCols = ['#C83E2B', '#2E6F40', '#79B4D9'];
      var markW = [34, 29, 24];
      for (var m = 0; m < 3; m++) {
        g.fillStyle = markCols[m];
        drawRoundRect(g, markX, markY + (2 - m) * 11, markW[m], 8, 4);
        g.fill();
      }
      g.fillStyle = '#1D1B18';
      g.font = '900 40px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      g.fillText('완북', pad + 52, 106);

      /* 아이 이름 */
      g.textAlign = 'right';
      g.font = '900 34px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      g.fillStyle = '#1D1B18';
      g.fillText(CHILD_NAME[child], W - pad, 102);
      g.textAlign = 'left';

      /* 제목 */
      g.fillStyle = '#1D1B18';
      g.font = '700 84px "Gowun Batang", "Noto Serif CJK KR", serif';
      g.fillText(CHILD_NAME[child] + '의', pad - 4, 250);
      g.fillStyle = '#C83E2B';
      g.font = '700 170px "Gowun Batang", "Noto Serif CJK KR", serif';
      g.fillText('완북', pad - 10, 426);
      g.fillStyle = 'rgba(29,27,24,.62)';
      g.font = '600 30px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      g.fillText('다 푼 문제집을 차곡차곡', pad, 498);

      /* 총 N권 */
      g.fillStyle = '#1D1B18';
      g.font = '900 52px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      g.fillText('총 ', pad, 588);
      var cw = g.measureText('총 ').width;
      g.fillStyle = '#C83E2B';
      g.font = '900 78px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      g.fillText(String(n), pad + cw - 2, 592);
      var nw = g.measureText(String(n)).width;
      g.fillStyle = '#1D1B18';
      g.font = '900 44px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      g.fillText('권', pad + cw + nw + 4, 590);

      /* 땡땡 그림 */
      if (art) {
        var aw = 360, ah = aw * art.height / art.width;
        g.drawImage(art, W - pad - aw + 8, 88, aw, ah);
      }

      /* 책기둥 */
      var groundY = H - 132;
      g.save();
      g.fillStyle = 'rgba(29,27,24,.14)';
      g.beginPath();
      g.ellipse(W / 2, groundY + 14, 392, 17, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();

      var maxW = 740;
      list.forEach(function (r, i) {
        var hsh = hashStr(r.id);
        var frac = 0.86 + ((hsh % 12) / 100);
        var w = maxW * frac;
        var x = (W - w) / 2;
        var y = groundY - (i + 1) * (spineH + gap) + gap;
        var color = TONE_HEX[r.color] || TONE_HEX.red;
        var ink = TONE_INK[r.color] || '#FFF3DC';

        drawRoundRect(g, x, y, w, spineH, 12);
        g.save();
        g.clip();
        g.fillStyle = color;
        g.fillRect(x, y, w, spineH);
        var sh = g.createLinearGradient(0, y, 0, y + spineH);
        sh.addColorStop(0, 'rgba(255,255,255,.17)');
        sh.addColorStop(0.4, 'rgba(255,255,255,0)');
        sh.addColorStop(1, 'rgba(0,0,0,.13)');
        g.fillStyle = sh;
        g.fillRect(x, y, w, spineH);
        var side = g.createLinearGradient(x, 0, x + w, 0);
        side.addColorStop(0, 'rgba(0,0,0,.07)');
        side.addColorStop(0.05, 'rgba(0,0,0,0)');
        side.addColorStop(0.95, 'rgba(0,0,0,0)');
        side.addColorStop(1, 'rgba(255,255,255,.08)');
        g.fillStyle = side;
        g.fillRect(x, y, w, spineH);
        g.restore();

        var dateTxt = fmtShort(r.endDate);
        g.textBaseline = 'middle';
        g.font = '700 27px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
        var dw = g.measureText(dateTxt).width;
        g.fillStyle = ink;
        g.globalAlpha = 0.76;
        g.textAlign = 'right';
        g.fillText(dateTxt, x + w - 32, y + spineH / 2 + 2);
        g.globalAlpha = 1;
        g.textAlign = 'left';
        g.font = '900 33px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
        var maxTw = w - 32 - dw - 40;
        g.fillStyle = ink;
        g.fillText(ellipsize(g, r.title, maxTw), x + 28, y + spineH / 2 + 2);
        g.textBaseline = 'alphabetic';
      });

      /* 아래 문구 */
      var d = new Date();
      var foot = d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + ' 기록 · 완북';
      g.fillStyle = 'rgba(29,27,24,.5)';
      g.font = '500 24px "Noto Sans KR", "Apple SD Gothic Neo", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillText(foot, W / 2, H - 50);
      g.textAlign = 'left';
      return c;
    });
  }

  function exportName() {
    var d = new Date();
    return '완북_' + CHILD_NAME[child] + '_' + d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + '.png';
  }

  function openExport() {
    var list = activeRecords(child);
    if (!list.length) return;
    generateExport(list).then(function (canvas) {
      canvas.toBlob(function (blob) {
        if (!blob) { toast('이미지를 만들지 못했어요.'); return; }
        if (exportUrl) { try { URL.revokeObjectURL(exportUrl); } catch (e) {} }
        exportBlob = blob;
        exportUrl = URL.createObjectURL(blob);
        exportFileName = exportName();
        $('export-img').src = exportUrl;
        var dl = $('export-download');
        dl.href = exportUrl;
        dl.download = exportFileName;
        var shareBtn = $('export-share');
        var canShare = false;
        try {
          if (navigator.canShare && window.File) {
            var f = new File([blob], exportFileName, { type: 'image/png' });
            canShare = navigator.canShare({ files: [f] });
          }
        } catch (e) { canShare = false; }
        shareBtn.hidden = !canShare;
        $('export-dialog').showModal();
      }, 'image/png');
    }).catch(function () {
      toast('이미지를 만들지 못했어요. 잠시 후 다시 해 보세요.');
    });
  }

  /* ---------- 이벤트 연결 ---------- */
  function wire() {
    $('tab-yehyun').addEventListener('click', function () { switchChild('yehyun'); });
    $('tab-yeseo').addEventListener('click', function () { switchChild('yeseo'); });

    $('add-btn').addEventListener('click', openAdd);
    $('export-btn').addEventListener('click', openExport);

    $('add-close').addEventListener('click', function () { $('add-dialog').close(); });
    $('add-dialog').addEventListener('close', function () { stopScan(); });
    $('add-dialog').addEventListener('cancel', function () { stopScan(); });
    $('add-dialog').addEventListener('click', function (e) { if (e.target === $('add-dialog')) $('add-dialog').close(); });

    var modeTabs = document.querySelectorAll('.mode-tabs button');
    for (var i = 0; i < modeTabs.length; i++) {
      modeTabs[i].addEventListener('click', function () { setMode(this.dataset.mode); });
    }

    $('search-form').addEventListener('submit', function (e) { e.preventDefault(); $('search-q').blur(); runSearch(); });
    $('search-to-manual').addEventListener('click', function () { setMode('manual'); });
    $('picked-clear').addEventListener('click', function () { add.picked = null; updatePickedUI(); });

    $('scan-start').addEventListener('click', function () {
      if (scanReader) stopScan(); else startScan();
    });
    $('isbn-form').addEventListener('submit', function (e) {
      e.preventDefault();
      $('isbn-input').blur();
      lookupIsbnFlow($('isbn-input').value, 'scan-status');
    });

    $('add-save').addEventListener('click', saveAdd);
    $('m-title').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); saveAdd(); } });
    $('m-publisher').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); saveAdd(); } });

    $('detail-close').addEventListener('click', function () { $('detail-dialog').close(); });
    $('detail-dialog').addEventListener('click', function (e) { if (e.target === $('detail-dialog')) $('detail-dialog').close(); });
    $('d-edit-btn').addEventListener('click', startDetailEdit);
    $('d-cancel-btn').addEventListener('click', function () { setDetailEdit(false); });
    $('d-save-btn').addEventListener('click', saveDetailEdit);
    $('d-delete-btn').addEventListener('click', deleteDetail);
    $('e-title').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); saveDetailEdit(); } });

    $('export-close').addEventListener('click', function () { $('export-dialog').close(); });
    $('export-dialog').addEventListener('click', function (e) { if (e.target === $('export-dialog')) $('export-dialog').close(); });
    $('export-share').addEventListener('click', function () {
      if (!exportBlob) return;
      try {
        var file = new File([exportBlob], exportFileName, { type: 'image/png' });
        navigator.share({ files: [file], title: '완북 기록 · ' + CHILD_NAME[child] }).catch(function () {});
      } catch (e) {}
    });
    $('export-download').addEventListener('click', function () {
      /* 길게 눌러 저장하는 방법 안내도 함께 */
      setTimeout(function () { toast('저장이 안 되면 이미지를 길게 눌러 저장해 보세요'); }, 900);
    });
  }

  /* ---------- 시작 ---------- */
  function currentFamilyKey() {
    try { return new URLSearchParams(window.location.hash.slice(1)).get('family') || ''; }
    catch (e) { return ''; }
  }

  function boot() {
    if (currentFamilyKey() !== FAMILY_KEY) {
      $('gate').hidden = false;
      $('app').hidden = true;
      return;
    }
    loadLocal();
    wire();
    renderAll();

    pull(true).then(function (res) {
      if (res && res.changed) saveLocal();
      if (res && res.error) online = false;
      loaded = true;
      renderAll();
      updateSyncStatus();
    }).catch(function () {
      loaded = true;
      online = false;
      renderAll();
    });

    setInterval(function () {
      if (document.visibilityState === 'hidden') return;
      pollNow();
    }, POLL_MS);
    window.addEventListener('focus', pollNow);
    window.addEventListener('online', function () { online = true; pollNow(); });
    window.addEventListener('offline', function () { online = false; updateSyncStatus(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') pollNow();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
