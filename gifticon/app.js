/* 기프티콘함 — 100% local (IndexedDB) gifticon wallet */
(() => {
  'use strict';

  /* ══════════════════════ 카테고리 · 키워드 ══════════════════════ */
  const CATEGORIES = [
    { id: 'cafe', label: '카페·음료' },
    { id: 'bakery', label: '베이커리·디저트' },
    { id: 'mart', label: '편의점·마트' },
    { id: 'food', label: '외식·배달' },
    { id: 'etc', label: '상품권·기타' },
  ];
  const CAT_LABEL = Object.fromEntries(CATEGORIES.map(c => [c.id, c.label]));

  const BRANDS = [
    { name: '투썸플레이스', cat: 'cafe', aliases: ['투썸플레이스', '투썸'] },
    { name: '스타벅스', cat: 'cafe', aliases: ['스타벅스'] },
    { name: '메가커피', cat: 'cafe', aliases: ['메가커피', '메가엠지씨', '메가MGC'] },
    { name: '컴포즈커피', cat: 'cafe', aliases: ['컴포즈커피', '컴포즈'] },
    { name: '이디야커피', cat: 'cafe', aliases: ['이디야커피', '이디야'] },
    { name: '공차', cat: 'cafe', aliases: ['공차'] },
    { name: '할리스', cat: 'cafe', aliases: ['할리스커피', '할리스'] },
    { name: '빽다방', cat: 'cafe', aliases: ['빽다방'] },
    { name: '파리바게뜨', cat: 'bakery', aliases: ['파리바게뜨', '파리바게트'] },
    { name: '뚜레쥬르', cat: 'bakery', aliases: ['뚜레쥬르'] },
    { name: '배스킨라빈스', cat: 'bakery', aliases: ['배스킨라빈스', '배라'] },
    { name: '던킨', cat: 'bakery', aliases: ['던킨도너츠', '던킨'] },
    { name: '설빙', cat: 'bakery', aliases: ['설빙'] },
    { name: '이마트24', cat: 'mart', aliases: ['이마트24'] },
    { name: 'CU', cat: 'mart', aliases: ['CU', '씨유'] },
    { name: 'GS25', cat: 'mart', aliases: ['GS25'] },
    { name: '세븐일레븐', cat: 'mart', aliases: ['세븐일레븐'] },
    { name: '이마트', cat: 'mart', aliases: ['이마트'] },
    { name: '홈플러스', cat: 'mart', aliases: ['홈플러스'] },
    { name: '교촌치킨', cat: 'food', aliases: ['교촌치킨', '교촌'] },
    { name: 'BBQ', cat: 'food', aliases: ['BBQ'] },
    { name: 'BHC', cat: 'food', aliases: ['BHC'] },
    { name: '도미노피자', cat: 'food', aliases: ['도미노피자', '도미노'] },
    { name: '맥도날드', cat: 'food', aliases: ['맥도날드'] },
    { name: '버거킹', cat: 'food', aliases: ['버거킹'] },
    { name: '롯데리아', cat: 'food', aliases: ['롯데리아'] },
    { name: '배달의민족', cat: 'food', aliases: ['배달의민족', '배민'] },
    { name: '요기요', cat: 'food', aliases: ['요기요'] },
    { name: '아웃백', cat: 'food', aliases: ['아웃백'] },
    { name: '빕스', cat: 'food', aliases: ['VIPS', '빕스'] },
    { name: '올리브영', cat: 'etc', aliases: ['올리브영'] },
    { name: '다이소', cat: 'etc', aliases: ['다이소'] },
    { name: '신세계', cat: 'etc', aliases: ['신세계'] },
    { name: '롯데', cat: 'etc', aliases: ['롯데'] },
    { name: '해피콘', cat: 'etc', aliases: ['해피콘'] },
    { name: '문화상품권', cat: 'etc', aliases: ['문화상품권', '컬쳐랜드', '컬처랜드'] },
  ];

  const CAT_KEYWORDS = {
    cafe: ['투썸플레이스', '투썸', '스타벅스', '메가커피', '메가엠지씨', '컴포즈커피', '컴포즈', '이디야', '공차', '할리스', '빽다방', '커피', '카페', '아메리카노', '라떼', '카푸치노', '에스프레소', '스무디', '에이드', '프라푸치노', '아이스티', '음료'],
    bakery: ['파리바게뜨', '파리바게트', '뚜레쥬르', '배스킨라빈스', '배라', '던킨도너츠', '던킨', '설빙', '베이커리', '케이크', '도넛', '와플', '마카롱', '크루아상', '아이스크림', '빵', '쿠키', '브라우니', '젤라또', '디저트'],
    mart: ['이마트24', '이마트', '홈플러스', '롯데마트', 'GS25', 'CU', '씨유', '세븐일레븐', '편의점', '마트', '노브랜드'],
    food: ['교촌치킨', '교촌', 'BBQ', 'BHC', '도미노피자', '도미노', '맥도날드', '버거킹', '롯데리아', '배달의민족', '배민', '요기요', '아웃백', '빕스', 'VIPS', '치킨', '피자', '버거', '햄버거', '배달', 'KFC', '맘스터치', '파파존스', '서브웨이', '김밥', '분식', '초밥', '우동', '돈까스', '국밥', '샐러드', '외식'],
    etc: ['올리브영', '다이소', '신세계', '롯데', '해피콘', '문화상품권', '컬쳐랜드', '컬처랜드', '상품권', '금영', '티머니', '캐시비', 'CGV', '메가박스', '주유권', '백화점'],
  };

  const CAT_GLYPH = {
    cafe: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9.5h11v5.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9.5Z"/><path d="M16 11.5h1.4a2.5 2.5 0 0 1 0 5H16"/><path d="M8 4.5v1.8M11 4v2.3"/></svg>',
    bakery: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7.6"/><circle cx="12" cy="12" r="2.4"/><path d="M7.1 7.4c1.3 1 2.1 2.1 2.5 3.4M16.9 7.4c-1.3 1-2.1 2.1-2.5 3.4M7.1 16.6c1.3-1 2.1-2.1 2.5-3.4M16.9 16.6c-1.3-1-2.1-2.1-2.5-3.4"/></svg>',
    mart: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 8.6h10.8l1 9.8a2 2 0 0 1-2 2.2H7.6a2 2 0 0 1-2-2.2l1-9.8Z"/><path d="M9 8.6V7a3 3 0 0 1 6 0v1.6"/></svg>',
    food: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5h16a8 8 0 0 1-16 0Z"/><path d="M9 8.6c0-1.1.9-1.5.9-2.6M13 8.6c0-1.1.9-1.5.9-2.6"/></svg>',
    etc: '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.8" y="6" width="16.4" height="12" rx="2.6"/><path d="M14.2 6v12" stroke-dasharray="1.5 2.4"/></svg>',
  };

  /* ══════════════════════ 작은 유틸 ══════════════════════ */
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const uid = () => (window.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  const fmtWon = (n) => Number(n || 0).toLocaleString('ko-KR');

  let kstFmt = null;
  function todayKST() {
    try {
      if (!kstFmt) kstFmt = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
      return kstFmt.format(new Date());
    } catch (e) {
      const d = new Date(Date.now() + 9 * 3600 * 1000);
      return d.toISOString().slice(0, 10);
    }
  }
  function dateToUTC(s) { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); }
  function daysBetween(a, b) { return Math.round((dateToUTC(b) - dateToUTC(a)) / 86400000); }
  function formatDateDot(s) { return (s || '').replace(/-/g, '.'); }
  function formatShortDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return s || '';
    return s.slice(0, 4) === todayKST().slice(0, 4) ? s.slice(5).replace('-', '.') : s.replace(/-/g, '.');
  }
  function formatBarcode(digits) {
    const d = String(digits || '').replace(/\D/g, '');
    if (!d) return '';
    return d.replace(/(.{4})/g, '$1-').replace(/-$/, '');
  }
  function parseWonInput(str) {
    const d = String(str || '').replace(/[^\d]/g, '');
    return d ? parseInt(d, 10) : null;
  }
  function normalizeBarcode(str) {
    const d = String(str || '').replace(/\D/g, '');
    if (!d) return '';
    return (d.length >= 12 && d.length <= 16) ? d : null;
  }
  function ddayInfo(c) {
    if (!c.expiry) return null;
    const diff = daysBetween(todayKST(), c.expiry);
    if (diff < 0) return { diff, cls: 'expired', label: '만료' };
    if (diff === 0) return { diff, cls: 'hot', label: 'D-DAY' };
    if (diff <= 7) return { diff, cls: 'hot', label: 'D-' + diff };
    if (diff <= 14) return { diff, cls: 'warm', label: 'D-' + diff };
    return { diff, cls: 'calm', label: 'D-' + diff };
  }
  function remainingOf(c) {
    const init = Number(c.initialAmount) || 0;
    const used = (c.usages || []).reduce((s, u) => s + (Number(u.amount) || 0), 0);
    return Math.max(0, init - used);
  }
  function couponValue(c) { return c.type === 'balance' ? remainingOf(c) : (Number(c.faceValue) || 0); }
  function isExpired(c) { return !!c.expiry && c.expiry < todayKST(); }

  /* ══════════════════════ IndexedDB ══════════════════════ */
  const DB_NAME = 'gifticon-box';
  const DB_VER = 1;
  let db = null;
  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('coupons')) d.createObjectStore('coupons', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('images')) d.createObjectStore('images', { keyPath: 'id' });
      };
      req.onsuccess = () => { db = req.result; resolve(db); };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('idb blocked'));
    });
  }
  function dbAll(store) {
    return new Promise((res, rej) => {
      const r = db.transaction(store, 'readonly').objectStore(store).getAll();
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  function dbPut(store, val) {
    return new Promise((res, rej) => {
      const r = db.transaction(store, 'readwrite').objectStore(store).put(val);
      r.onsuccess = () => res();
      r.onerror = () => rej(r.error);
    });
  }
  function dbDelete(store, id) {
    return new Promise((res, rej) => {
      const r = db.transaction(store, 'readwrite').objectStore(store).delete(id);
      r.onsuccess = () => res();
      r.onerror = () => rej(r.error);
    });
  }
  function dbClear(store) {
    return new Promise((res, rej) => {
      const r = db.transaction(store, 'readwrite').objectStore(store).clear();
      r.onsuccess = () => res();
      r.onerror = () => rej(r.error);
    });
  }

  /* ══════════════════════ 상태 ══════════════════════ */
  const state = {
    coupons: [],
    tab: 'active',
    category: 'all',
    query: '',
    sort: 'expiry',
  };
  let imageCache = new Map(); // imageId -> dataURL

  /* ══════════════════════ OCR 파싱 ══════════════════════ */
  function containsKeyword(text, kw) {
    if (/^[A-Za-z0-9]+$/.test(kw)) {
      const re = new RegExp('(^|[^A-Za-z0-9])' + kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^A-Za-z0-9]|$)', 'i');
      return re.test(text);
    }
    return text.includes(kw);
  }
  function keywordIndex(text, kw) {
    if (/^[A-Za-z0-9]+$/.test(kw)) {
      const re = new RegExp('(^|[^A-Za-z0-9])' + kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=$|[^A-Za-z0-9])', 'i');
      const m = re.exec(text);
      return m ? m.index + m[1].length : -1;
    }
    return text.indexOf(kw);
  }
  function detectBrand(text) {
    let best = null;
    for (const brand of BRANDS) {
      for (const alias of brand.aliases) {
        const idx = keywordIndex(text, alias);
        if (idx < 0) continue;
        if (!best || alias.length > best.alias.length || (alias.length === best.alias.length && idx < best.idx)) {
          best = { brand, alias, idx };
        }
      }
    }
    return best;
  }
  function classifyCategory(text) {
    let best = null;
    for (const cat of CATEGORIES) {
      for (const kw of CAT_KEYWORDS[cat.id] || []) {
        if (!containsKeyword(text, kw)) continue;
        if (!best || kw.length > best.len) best = { cat: cat.id, len: kw.length };
      }
    }
    return best ? best.cat : '';
  }
  function detectProduct(text, brandAlias) {
    const lines = String(text || '').split(/\r?\n/).map(s => s.replace(/\s+/g, ' ').trim()).filter(s => s.length >= 2);
    const skip = /(유효기간|사용기한|사용\s*기간|바코드|교환권|금액권|잔액|발행|주문|결제|승인|매장|캠페인|기프티콘|선물하기|쿠폰|상품권|문의|전화|고객센터|운영시간|교환처|교환\s*처|포인트|적립|할인|영수증|주문번호|발급|사용처|유의사항|반품|취소)/;
    const hasHangul = (s) => /[가-힣]/.test(s);
    const mostlyDigits = (s) => {
      const alnum = s.replace(/[^0-9A-Za-z가-힣]/g, '');
      if (!alnum) return true;
      const digits = (s.match(/\d/g) || []).length;
      return digits / alnum.length > 0.6;
    };
    const clean = (s) => s.replace(/^[\s:·\-–|]+/, '').replace(/[\s:·\-–|]+$/, '').replace(/\s*[\d,]+\s*원\s*$/, '').trim();
    const compact = (s) => s.replace(/\s+/g, '');
    if (brandAlias) {
      for (const line of lines) {
        const cl = compact(line);
        const idx = cl.toLowerCase().indexOf(brandAlias.toLowerCase());
        if (idx < 0) continue;
        const rest = clean(cl.slice(idx + brandAlias.length));
        const before = clean(cl.slice(0, idx));
        const cand = rest.length >= 2 ? rest : before;
        if (cand.length >= 2 && cand.length <= 40 && !mostlyDigits(cand) && !skip.test(cand)) return cand;
      }
    }
    for (const line of lines) {
      if (line.length < 3 || line.length > 36) continue;
      if (skip.test(line)) continue;
      if (mostlyDigits(line)) continue;
      if (/\d{4}\s*[.\-\/]\s*\d{1,2}\s*[.\-\/]\s*\d{1,2}/.test(line)) continue;
      if (/\d[\d\s\-]{9,}/.test(line)) continue;
      if (!hasHangul(line) && !/[A-Za-z]{3,}/.test(line)) continue;
      if (brandAlias && compact(line).toLowerCase() === brandAlias.toLowerCase()) continue;
      const cand = clean(line);
      if (cand.length >= 2 && cand.length <= 36 && !skip.test(cand)) return cand;
    }
    return '';
  }
  function findBarcode(text) {
    const t = String(text || '').replace(/\u00a0/g, ' ');
    const candidates = [];
    let m;
    const dashed = /\d{4}\s*[-\u2010-\u2015]\s*\d{4}\s*[-\u2010-\u2015]\s*\d{4}(?:\s*[-\u2010-\u2015]\s*\d{4})?/g;
    while ((m = dashed.exec(t))) candidates.push({ idx: m.index, digits: m[0].replace(/\D/g, '') });
    const spaced = /\d{4}(?:[ \t]{1,3}\d{4}){2,3}/g;
    while ((m = spaced.exec(t))) {
      let d = m[0].replace(/\D/g, '');
      if (d.length === 16 && /^\s*원/.test(t.slice(m.index + m[0].length))) d = d.slice(0, 12);
      candidates.push({ idx: m.index, digits: d });
    }
    const cont = /(^|[^\d])(\d{12,16})(?!\d)/g;
    while ((m = cont.exec(t))) candidates.push({ idx: m.index + m[1].length, digits: m[2] });
    const valid = candidates.filter(c => c.digits.length >= 12 && c.digits.length <= 16);
    if (!valid.length) return '';
    valid.sort((a, b) => a.idx - b.idx);
    return valid[0].digits;
  }
  function findExpiry(text) {
    const t = String(text || '').replace(/\u00a0/g, ' ');
    const found = [];
    const add = (y, mo, d) => {
      y = +y; mo = +mo; d = +d;
      if (y < 100) y += 2000;
      if (y < 2020 || y > 2035 || mo < 1 || mo > 12 || d < 1 || d > 31) return;
      const dt = new Date(Date.UTC(y, mo - 1, d));
      if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return;
      found.push(`${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    };
    let m;
    const kor = /(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일?/g;
    while ((m = kor.exec(t))) add(m[1], m[2], m[3]);
    const ymd = /(?:^|[^\d])(\d{4})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})(?!\d)/g;
    while ((m = ymd.exec(t))) add(m[1], m[2], m[3]);
    const yymd = /(?:^|[^\d])(\d{2})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})(?!\d)/g;
    while ((m = yymd.exec(t))) add(m[1], m[2], m[3]);
    if (!found.length) return '';
    found.sort();
    return found[found.length - 1];
  }
  function findAmount(text) {
    const t = String(text || '').replace(/\u00a0/g, ' ');
    const nums = [];
    let m;
    const re = /(\d{1,3}(?:,\d{3})+|\d{3,7})\s*원/g;
    while ((m = re.exec(t))) {
      const v = parseInt(m[1].replace(/,/g, ''), 10);
      if (v >= 100 && v <= 10000000) nums.push({ v, idx: m.index });
    }
    if (nums.length) {
      const labeled = nums.filter(n => /(정가|금액|총액|권면|액면|가격|판매가|상품가|충전)/.test(t.slice(Math.max(0, n.idx - 14), n.idx)));
      const pool = labeled.length ? labeled : nums;
      return Math.max(...pool.map(n => n.v));
    }
    // OCR이 '원'을 잘못 읽었을 때를 위한 대체 패턴 (예: '정가 4,5008' → 4,500)
    const compact = t.replace(/\s+/g, '');
    const labeled = [];
    const re2 = /(정가|금액|총액|권면|액면|가격|판매가|상품가|충전)[^\d]{0,4}(\d{1,3}(?:,\d{3})+)/g;
    while ((m = re2.exec(compact))) {
      const v = parseInt(m[2].replace(/,/g, ''), 10);
      if (v >= 100 && v <= 10000000) labeled.push(v);
    }
    if (labeled.length) return Math.max(...labeled);
    const grouped = [];
    const re3 = /(\d{1,3}(?:,\d{3})+)/g;
    while ((m = re3.exec(t))) {
      const v = parseInt(m[1].replace(/,/g, ''), 10);
      if (v >= 100 && v <= 10000000) grouped.push(v);
    }
    return grouped.length ? Math.max(...grouped) : null;
  }
  function parseReceipt(raw) {
    const text = String(raw || '').replace(/\u00a0/g, ' ');
    const empty = { barcode: '', expiry: '', amount: null, type: 'exchange', brand: '', product: '', category: '' };
    if (!text.trim()) return empty;
    const compact = text.replace(/\s+/g, '');
    const brandInfo = detectBrand(compact);
    const brand = brandInfo ? brandInfo.brand.name : '';
    const category = brandInfo ? brandInfo.brand.cat : classifyCategory(compact);
    const type = /(잔액|금액권|금액형|충전권)/.test(compact) ? 'balance' : 'exchange';
    return {
      barcode: findBarcode(text),
      expiry: findExpiry(text),
      amount: findAmount(text),
      type,
      brand,
      product: detectProduct(text, brandInfo ? brandInfo.alias : ''),
      category,
    };
  }

  /* ══════════════════════ OCR 엔진 (lazy CDN) ══════════════════════ */
  const OCR = {
    lib: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
    worker: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js',
    core: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.1',
    lang: 'https://tessdata.projectnaptha.com/4.0.0',
  };
  let tesseractLibPromise = null;
  let ocrWorkerPromise = null;
  let ocrProgressCb = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => resolve();
      s.onerror = () => { s.remove(); reject(new Error('script load failed: ' + src)); };
      document.head.appendChild(s);
    });
  }
  function ensureTesseract() {
    if (window.Tesseract) return Promise.resolve(window.Tesseract);
    if (!tesseractLibPromise) {
      tesseractLibPromise = loadScript(OCR.lib)
        .then(() => { if (!window.Tesseract) throw new Error('Tesseract missing'); return window.Tesseract; })
        .catch(err => { tesseractLibPromise = null; throw err; });
    }
    return tesseractLibPromise;
  }
  function getOcrWorker() {
    if (ocrWorkerPromise) return ocrWorkerPromise;
    ocrWorkerPromise = (async () => {
      const T = await ensureTesseract();
      const worker = await T.createWorker('kor+eng', 1, {
        workerPath: OCR.worker,
        corePath: OCR.core,
        langPath: OCR.lang,
        logger: (m) => { if (ocrProgressCb) ocrProgressCb(m); },
      });
      return worker;
    })().catch(err => { ocrWorkerPromise = null; throw err; });
    return ocrWorkerPromise;
  }
  async function ocrRecognize(dataUrl, onProgress) {
    const worker = await getOcrWorker();
    ocrProgressCb = onProgress;
    const { data } = await worker.recognize(dataUrl);
    return (data && data.text) || '';
  }

  /* ══════════════════════ DOM refs ══════════════════════ */
  const els = {};
  function cacheEls() {
    document.querySelectorAll('[id]').forEach(el => { els[el.id] = el; });
    els.list = $('list');
    els.chips = $('chips');
  }

  /* ══════════════════════ 이미지 압축 ══════════════════════ */
  function fileToDataURL(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(fr.result);
      fr.onerror = () => rej(fr.error || new Error('read fail'));
      fr.readAsDataURL(file);
    });
  }
  function loadImageEl(src) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => res(img);
      img.onerror = () => rej(new Error('decode fail'));
      img.src = src;
    });
  }
  async function compressImage(file) {
    const src = await fileToDataURL(file);
    const img = await loadImageEl(src);
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) throw new Error('bad image');
    const maxEdge = 1400;
    const scale = Math.min(1, maxEdge / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * scale));
    const ch = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = cw; canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, cw, ch);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, cw, ch);
    return canvas.toDataURL('image/jpeg', 0.85);
  }

  /* ══════════════════════ 오버레이 · 토스트 · 다이얼로그 ══════════════════════ */
  const overlayEls = () => [$('form-overlay'), $('detail-overlay'), $('backup-overlay'), $('dialog-overlay'), $('lightbox')].filter(Boolean);
  function syncScrollLock() {
    const anyOpen = overlayEls().some(el => !el.hidden);
    document.documentElement.classList.toggle('modal-open', anyOpen);
  }
  function openOverlay(el) { el.hidden = false; syncScrollLock(); }
  function closeOverlay(el) { el.hidden = true; syncScrollLock(); }

  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  let dialogResolve = null;
  function showDialog({ title, message, buttons }) {
    return new Promise((resolve) => {
      dialogResolve = resolve;
      $('dialog-title').textContent = title;
      $('dialog-message').textContent = message;
      const wrap = $('dialog-actions');
      wrap.innerHTML = '';
      buttons.forEach(b => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'd-' + (b.kind || 'soft');
        btn.textContent = b.label;
        btn.addEventListener('click', () => {
          const r = dialogResolve; dialogResolve = null;
          closeOverlay($('dialog-overlay'));
          if (r) r(b.value);
        });
        wrap.appendChild(btn);
      });
      openOverlay($('dialog-overlay'));
    });
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* fall through */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed'; ta.style.top = '-1000px'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  /* 라이트박스 */
  let lightboxSrc = '';
  function openLightbox(src) {
    if (!src) return;
    lightboxSrc = src;
    const lb = $('lightbox');
    $('lightbox-img').src = src;
    lb.classList.remove('zoomed');
    const stage = $('lightbox-stage');
    stage.scrollTop = 0; stage.scrollLeft = 0;
    lb.hidden = false;
    syncScrollLock();
  }
  function closeLightbox() {
    const lb = $('lightbox');
    lb.hidden = true;
    lb.classList.remove('zoomed');
    $('lightbox-img').removeAttribute('src');
    lightboxSrc = '';
    syncScrollLock();
  }

  /* ══════════════════════ 목록 렌더 ══════════════════════ */
  function cmpExpiry(a, b) {
    const ax = a.expiry || '9999-12-31', bx = b.expiry || '9999-12-31';
    if (ax !== bx) return ax < bx ? -1 : 1;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  }
  function computeView() {
    const today = todayKST();
    const q = state.query.trim().toLowerCase();
    const tabbed = state.coupons.filter(c => {
      const expired = !!c.expiry && c.expiry < today;
      const usable = c.status === 'active' && !expired;
      if ((state.tab === 'active') !== usable) return false;
      if (!q) return true;
      const hay = [c.brand, c.product, c.memo, c.barcode, CAT_LABEL[c.category] || ''].join(' ').toLowerCase();
      return hay.includes(q);
    });
    const counts = { all: tabbed.length };
    for (const cat of CATEGORIES) counts[cat.id] = tabbed.filter(c => c.category === cat.id).length;
    const filtered = state.category === 'all' ? tabbed.slice() : tabbed.filter(c => c.category === state.category);
    filtered.sort((a, b) => {
      if (state.sort === 'recent') return (b.createdAt || '').localeCompare(a.createdAt || '');
      if (state.sort === 'amount') return (couponValue(b) - couponValue(a)) || cmpExpiry(a, b);
      return cmpExpiry(a, b);
    });
    return { filtered, counts };
  }

  function renderSummary() {
    const today = todayKST();
    const usable = state.coupons.filter(c => c.status === 'active' && !(c.expiry && c.expiry < today));
    const soon = usable.filter(c => {
      if (!c.expiry) return false;
      const d = daysBetween(today, c.expiry);
      return d >= 0 && d <= 7;
    });
    const total = usable.reduce((s, c) => s + couponValue(c), 0);
    $('sum-usable').textContent = usable.length;
    $('sum-soon').textContent = soon.length;
    $('sum-soon-cell').classList.toggle('is-soon', soon.length > 0);
    $('sum-value').textContent = fmtWon(total);
  }

  function renderChips(counts) {
    const items = [{ id: 'all', label: '전체' }, ...CATEGORIES];
    els.chips.innerHTML = items.map(it =>
      `<button type="button" class="chip" role="tab" data-cat="${it.id}" aria-selected="${state.category === it.id}">${esc(it.label)}<span class="count">${counts[it.id] ?? 0}</span></button>`
    ).join('');
  }

  function cardHTML(c) {
    const dd = ddayInfo(c);
    const catLabel = CAT_LABEL[c.category] || CAT_LABEL.etc;
    const brandLine = [c.brand, catLabel].filter(Boolean).join(' · ');
    const title = c.product || c.brand || '이름 없는 기프티콘';
    const img = c.imageId ? imageCache.get(c.imageId) : null;
    const glyph = CAT_GLYPH[c.category] || CAT_GLYPH.etc;
    const thumb = img
      ? `<img src="${img}" alt="" loading="lazy" decoding="async">`
      : `<span class="thumb-glyph" aria-hidden="true">${glyph}</span>`;
    let badge = '';
    if (c.status === 'used') badge = `<span class="badge used">사용완료</span>`;
    else if (dd) badge = `<span class="badge ${dd.cls}">${dd.label}</span>`;

    let valueHTML = '';
    if (c.type === 'balance') {
      const rem = remainingOf(c), init = Number(c.initialAmount) || 0;
      const pct = init > 0 ? Math.max(0, Math.min(100, Math.round(rem / init * 100))) : 0;
      valueHTML = `<span class="card-value"><span class="bal-line"><span class="bal-rem">${fmtWon(rem)}<span>원</span></span><span class="bal-of">/ ${fmtWon(init)}원</span></span></span>
        <span class="bar" aria-hidden="true"><i style="width:${pct}%"></i></span>`;
    } else {
      const parts = [];
      if (c.faceValue) parts.push(`<span class="price">${fmtWon(c.faceValue)}원</span>`);
      if (c.barcode) parts.push(`<span class="value-muted">${esc(formatBarcode(c.barcode))}</span>`);
      if (parts.length) valueHTML = `<span class="card-value">${parts.join('')}</span>`;
    }

    let foot = '';
    if (c.status === 'used') {
      foot = `<div class="card-foot"><button type="button" class="quick-btn undo" data-act="quick-undo">되돌리기</button></div>`;
    } else if (c.type === 'exchange') {
      foot = `<div class="card-foot"><button type="button" class="quick-btn" data-act="quick-use">사용 완료</button></div>`;
    }

    const done = c.status === 'used' || isExpired(c);
    const aria = `${brandLine} ${title}${dd ? ', ' + dd.label : ''}`;
    return `<article class="card${done ? ' is-done' : ''}" data-id="${esc(c.id)}">
      <button type="button" class="card-main" data-act="open" aria-label="${esc(aria)}">
        <span class="thumb">${thumb}</span>
        <span class="card-info">
          <span class="card-row1"><span class="card-brand">${esc(brandLine)}</span>${badge}</span>
          <span class="card-title">${esc(title)}</span>
          ${valueHTML}
        </span>
      </button>
      ${foot}
    </article>`;
  }

  function renderEmpty() {
    const filtered = state.query.trim() || state.category !== 'all';
    const btn = $('empty-add-btn');
    if (state.coupons.length === 0) {
      $('empty-title').textContent = '아직 기프티콘이 없어요';
      $('empty-text').textContent = '사진을 올리면 바코드 번호·유효기간·금액을 자동으로 읽어 임박한 순서대로 모아 드려요.';
      btn.hidden = false; btn.textContent = '첫 기프티콘 등록'; btn.dataset.mode = 'add';
    } else if (state.tab === 'active' && filtered) {
      $('empty-title').textContent = '조건에 맞는 기프티콘이 없어요';
      $('empty-text').textContent = '검색어나 업종을 바꿔 보세요.';
      btn.hidden = false; btn.textContent = '필터 지우기'; btn.dataset.mode = 'reset';
    } else if (state.tab === 'done') {
      $('empty-title').textContent = '사용완료·만료된 기프티콘이 없어요';
      $('empty-text').textContent = '사용을 마친 기프티콘이 여기에 모여요.';
      btn.hidden = true;
    } else {
      $('empty-title').textContent = '사용가능한 기프티콘이 없어요';
      $('empty-text').textContent = '새 기프티콘을 등록하거나 사용완료 탭을 확인해 보세요.';
      btn.hidden = false; btn.textContent = '＋ 기프티콘 등록'; btn.dataset.mode = 'add';
    }
  }

  function render() {
    const view = computeView();
    renderSummary();
    renderChips(view.counts);
    if (!view.filtered.length) {
      els.list.innerHTML = '';
      $('empty').hidden = false;
      renderEmpty();
    } else {
      $('empty').hidden = true;
      els.list.innerHTML = view.filtered.map(cardHTML).join('');
    }
    els.list.dataset.tab = state.tab;
  }

  /* ══════════════════════ 저장 도우미 ══════════════════════ */
  function upsertLocal(coupon) {
    const i = state.coupons.findIndex(c => c.id === coupon.id);
    if (i >= 0) state.coupons[i] = coupon; else state.coupons.push(coupon);
  }
  async function persistCoupon(c) {
    c.updatedAt = new Date().toISOString();
    await dbPut('coupons', c);
    upsertLocal(c);
  }
  async function setStatusQuick(id, status) {
    const c = state.coupons.find(x => x.id === id);
    if (!c) return;
    c.status = status;
    c.autoUsed = false;
    c.usedAt = status === 'used' ? new Date().toISOString() : null;
    await persistCoupon(c);
    render();
    toast(status === 'used' ? '사용 완료로 옮겼어요' : '다시 사용가능으로 돌렸어요');
  }
  async function deleteCoupon(c) {
    try {
      await dbDelete('coupons', c.id);
      if (c.imageId) {
        const stillUsed = state.coupons.some(x => x.id !== c.id && x.imageId === c.imageId);
        if (!stillUsed) { await dbDelete('images', c.imageId); imageCache.delete(c.imageId); }
      }
    } catch (e) { console.warn(e); }
    state.coupons = state.coupons.filter(x => x.id !== c.id);
  }
  async function loadFromDB() {
    const [coupons, images] = await Promise.all([dbAll('coupons'), dbAll('images')]);
    state.coupons = coupons || [];
    imageCache = new Map((images || []).map(i => [i.id, i.dataUrl]));
  }

  /* ══════════════════════ 등록 · 수정 시트 ══════════════════════ */
  let formMode = 'add';
  let editCoupon = null;
  let queue = [];        // [{ id, dataUrl, ocr: null|{status,text,parsed,progress}, existing? }]
  let queueIdx = 0;
  let formType = 'exchange';
  let formCategory = null;
  let formCategoryTouched = false;
  let formTypeTouched = false;
  let manualMode = false;
  let formOpen = false;
  let savedCount = 0;

  function resetFormFields() {
    $('f-brand').value = '';
    $('f-product').value = '';
    $('f-barcode').value = '';
    $('f-expiry').value = '';
    $('f-price').value = '';
    $('f-amount').value = '';
    $('f-memo').value = '';
    formType = 'exchange';
    formCategory = null;
    formCategoryTouched = false;
    formTypeTouched = false;
  }

  function syncFormTypeUI() {
    document.querySelectorAll('#type-seg button[data-type]').forEach(b => {
      b.setAttribute('aria-selected', String(b.dataset.type === formType));
    });
    $('f-price-field').hidden = formType !== 'exchange';
    $('f-amount-field').hidden = formType !== 'balance';
  }

  function renderFormChips() {
    $('form-chips').innerHTML = CATEGORIES.map(it =>
      `<button type="button" class="chip" role="tab" data-cat="${it.id}" aria-selected="${formCategory === it.id}">${esc(it.label)}</button>`
    ).join('');
  }

  function updateImageArea() {
    const item = queue[queueIdx];
    const hasImg = !!item;
    $('manual-bar').hidden = hasImg || !manualMode;
    $('upload-box').hidden = hasImg || manualMode;
    $('preview-box').hidden = !hasImg;
    if (hasImg) {
      $('preview-img').src = item.dataUrl;
      const showCount = formMode === 'add' && queue.length > 1;
      $('preview-count').hidden = !showCount;
      $('preview-count').textContent = `${queueIdx + 1} / ${queue.length}`;
      renderOcrUI(item);
    } else {
      $('preview-img').removeAttribute('src');
      $('ocr-line').hidden = true;
      $('ocr-details').hidden = true;
    }
  }

  function renderOcrUI(item) {
    const ocr = item && item.ocr;
    const line = $('ocr-line');
    const details = $('ocr-details');
    const raw = $('ocr-raw');
    if (!ocr || ocr.status === 'skip') { line.hidden = true; details.hidden = true; return; }
    line.hidden = false;
    line.dataset.state = ocr.status;
    const textEl = $('ocr-text');
    if (ocr.status === 'loading') {
      const p = Math.round((ocr.progress || 0) * 100);
      textEl.textContent = p > 0 ? `사진에서 글자를 읽고 있어요… ${p}%` : '사진에서 글자를 읽고 있어요…';
      details.hidden = true;
      details.open = false;
    } else if (ocr.status === 'done') {
      const p = ocr.parsed || {};
      const found = [];
      if (p.barcode) found.push('바코드 번호');
      if (p.expiry) found.push('유효기간');
      if (p.amount) found.push('금액');
      if (p.brand) found.push(p.brand);
      else if (p.product) found.push('상품명');
      if (found.length) textEl.textContent = `사진에서 찾은 내용: ${found.join(' · ')}. 맞는지 확인해 주세요.`;
      else textEl.textContent = '사진에서 바코드·유효기간을 찾지 못했어요. 직접 입력해 주세요.';
      const t = (ocr.text || '').trim();
      if (t) { details.hidden = false; raw.textContent = t; } else details.hidden = true;
    } else {
      textEl.textContent = '사진에서 글자를 읽지 못했어요. 번호와 내용은 직접 입력해 주세요.';
      details.hidden = true;
    }
  }

  function applyParsed(p) {
    if (!p) return;
    if (p.brand && !$('f-brand').value.trim()) $('f-brand').value = p.brand;
    if (p.product && !$('f-product').value.trim()) $('f-product').value = p.product;
    if (p.barcode && !$('f-barcode').value.trim()) $('f-barcode').value = formatBarcode(p.barcode);
    if (p.expiry && !$('f-expiry').value) $('f-expiry').value = p.expiry;
    if (p.category && !formCategoryTouched) { formCategory = p.category; renderFormChips(); }
    if (p.type === 'balance' && !formTypeTouched) { formType = 'balance'; syncFormTypeUI(); }
    if (p.amount) {
      if (formType === 'balance') {
        if (!$('f-amount').value.trim()) $('f-amount').value = fmtWon(p.amount);
      } else if (!$('f-price').value.trim()) {
        $('f-price').value = fmtWon(p.amount);
      }
    }
  }

  async function startOcr(idx) {
    const item = queue[idx];
    if (!item) return;
    item.ocr = { status: 'loading', text: '', parsed: null, progress: 0 };
    if (queueIdx === idx) renderOcrUI(item);
    try {
      const text = await ocrRecognize(item.dataUrl, (m) => {
        if (m && m.status === 'recognizing text') {
          item.ocr.progress = m.progress || 0;
          if (formOpen && queue[idx] === item && queueIdx === idx) renderOcrUI(item);
        }
      });
      if (queue[idx] !== item) return;
      item.ocr = { status: 'done', text, parsed: parseReceipt(text), progress: 1 };
    } catch (err) {
      console.warn('[ocr] failed', err);
      if (queue[idx] !== item) return;
      item.ocr = { status: 'fail', text: '', parsed: null };
    }
    if (formOpen && queue[idx] === item && queueIdx === idx) {
      if (item.ocr.status === 'done') applyParsed(item.ocr.parsed);
      renderOcrUI(item);
    }
  }

  function loadQueueItem() {
    updateImageArea();
    const item = queue[queueIdx];
    if (item && !item.ocr) startOcr(queueIdx);
  }

  function openForm(opts = {}) {
    formMode = opts.mode === 'edit' ? 'edit' : 'add';
    editCoupon = opts.coupon || null;
    queue = []; queueIdx = 0; savedCount = 0;
    manualMode = false;
    $('form-title').textContent = formMode === 'edit' ? '정보 수정' : '기프티콘 등록';
    $('form-save').textContent = '저장';
    $('ocr-details').open = false;

    if (formMode === 'edit' && editCoupon) {
      $('f-brand').value = editCoupon.brand || '';
      $('f-product').value = editCoupon.product || '';
      $('f-barcode').value = editCoupon.barcode ? formatBarcode(editCoupon.barcode) : '';
      $('f-expiry').value = editCoupon.expiry || '';
      $('f-price').value = editCoupon.faceValue ? fmtWon(editCoupon.faceValue) : '';
      $('f-amount').value = editCoupon.initialAmount ? fmtWon(editCoupon.initialAmount) : '';
      $('f-memo').value = editCoupon.memo || '';
      formType = editCoupon.type === 'balance' ? 'balance' : 'exchange';
      formCategory = editCoupon.category || null;
      formCategoryTouched = true;
      formTypeTouched = true;
      const img = editCoupon.imageId ? imageCache.get(editCoupon.imageId) : null;
      if (img) queue = [{ id: 'existing', dataUrl: img, ocr: { status: 'skip' }, existing: true }];
    } else {
      resetFormFields();
    }
    syncFormTypeUI();
    renderFormChips();
    formOpen = true;
    openOverlay($('form-overlay'));
    loadQueueItem();
    $('form-body').scrollTop = 0;
  }

  function closeForm() {
    closeOverlay($('form-overlay'));
    formOpen = false;
    queue = []; queueIdx = 0; manualMode = false;
    editCoupon = null; formMode = 'add'; savedCount = 0;
  }

  function onFormCancel() {
    const mode = formMode;
    const done = savedCount;
    closeForm();
    if (mode === 'add' && done > 0) toast(`${done}장은 저장했어요`);
  }

  async function handlePickedFiles(fileList) {
    const files = [...fileList].filter(f => (f.type && f.type.startsWith('image/')) || /\.(jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(f.name || ''));
    if (!files.length) { toast('사진 파일을 골라 주세요'); return; }
    toast(files.length > 1 ? `사진 ${files.length}장을 불러오는 중이에요…` : '사진을 불러오는 중이에요…');
    const items = [];
    for (const f of files) {
      try {
        const dataUrl = await compressImage(f);
        items.push({ id: uid(), dataUrl, ocr: null });
      } catch (e) { console.warn('compress failed', e); }
    }
    if (!items.length) { toast('사진을 불러오지 못했어요. 다른 사진으로 해 주세요.'); return; }
    const wasManual = manualMode;
    manualMode = false;
    if (formMode === 'edit') {
      queue = [items[0]]; queueIdx = 0;
    } else {
      if (!wasManual) resetFormFields();
      queue = items; queueIdx = 0;
      syncFormTypeUI(); renderFormChips();
    }
    $('form-body').scrollTop = 0;
    loadQueueItem();
  }

  async function onFormSave() {
    const brand = $('f-brand').value.trim();
    const product = $('f-product').value.trim();
    if (!brand && !product) {
      toast('브랜드나 상품명 중 하나는 적어 주세요');
      ($('f-brand').value.trim() ? $('f-product') : $('f-brand')).focus();
      return;
    }
    const barcodeRaw = $('f-barcode').value.trim();
    const barcode = normalizeBarcode(barcodeRaw);
    if (barcodeRaw && barcode === null) {
      toast('바코드 번호는 숫자 12~16자리로 적어 주세요');
      $('f-barcode').focus();
      return;
    }
    const expiry = $('f-expiry').value || '';
    const faceValue = formType === 'exchange' ? parseWonInput($('f-price').value) : null;
    const initialAmount = formType === 'balance' ? parseWonInput($('f-amount').value) : null;
    if (formType === 'balance' && !initialAmount) {
      toast('총액을 적어 주세요');
      $('f-amount').focus();
      return;
    }
    const memo = $('f-memo').value.trim();
    const category = formCategory || classifyCategory(brand + ' ' + product) || 'etc';
    const item = queue[queueIdx] || null;
    const now = new Date().toISOString();
    const mode = formMode;

    let coupon;
    if (mode === 'edit' && editCoupon) {
      coupon = Object.assign({}, editCoupon);
    } else {
      coupon = { id: uid(), status: 'active', autoUsed: false, usages: [], createdAt: now };
    }
    Object.assign(coupon, {
      brand, product, category,
      type: formType,
      barcode: barcode || '',
      expiry,
      faceValue: faceValue || null,
      initialAmount: initialAmount || null,
      memo,
      updatedAt: now,
    });

    try {
      const oldImageId = coupon.imageId || null;
      let newImageId = oldImageId;
      if (item && !item.existing) {
        newImageId = uid();
        await dbPut('images', { id: newImageId, dataUrl: item.dataUrl });
        imageCache.set(newImageId, item.dataUrl);
      } else if (!item) {
        newImageId = null;
      }
      coupon.imageId = newImageId;
      if (oldImageId && oldImageId !== newImageId) {
        await dbDelete('images', oldImageId);
        imageCache.delete(oldImageId);
      }
      coupon.updatedAt = new Date().toISOString();
      await dbPut('coupons', coupon);
      upsertLocal(coupon);
    } catch (e) {
      console.error(e);
      toast('저장하지 못했어요. 잠시 후 다시 해 주세요');
      return;
    }

    savedCount++;
    if (mode === 'add' && queueIdx < queue.length - 1) {
      queueIdx++;
      resetFormFields();
      syncFormTypeUI();
      renderFormChips();
      $('form-body').scrollTop = 0;
      updateImageArea();
      const next = queue[queueIdx];
      if (next && !next.ocr) startOcr(queueIdx);
      toast(`${savedCount}장 저장했어요. 다음 사진을 확인해 주세요`);
      render();
      return;
    }

    const total = savedCount;
    const editingId = mode === 'edit' ? coupon.id : null;
    closeForm();
    render();
    if (mode === 'edit') toast('정보를 수정했어요');
    else toast(total > 1 ? `${total}장을 저장했어요` : '기프티콘을 저장했어요');
    if (editingId && !$('detail-overlay').hidden) { detailId = editingId; renderDetail(); }
  }

  function onRemoveImage() {
    if (formMode === 'edit') {
      queue = []; queueIdx = 0;
      manualMode = false;
    } else {
      if (!queue.length) return;
      queue.splice(queueIdx, 1);
      if (queueIdx >= queue.length) queueIdx = Math.max(0, queue.length - 1);
    }
    updateImageArea();
  }

  /* ══════════════════════ 상세 시트 ══════════════════════ */
  let detailId = null;

  function usageRowHTML(u) {
    return `<div class="usage-row" data-uid="${esc(u.id)}">
      <div class="u-main"><span class="u-memo">${esc(u.memo || '사용')}</span><span class="u-date">${esc(formatShortDate(u.date))}</span></div>
      <span class="u-amt">−${fmtWon(u.amount)}원</span>
      <button type="button" class="u-del" data-act="del-usage">삭제</button>
    </div>`;
  }

  function balanceSectionHTML(c) {
    const rem = remainingOf(c);
    const init = Number(c.initialAmount) || 0;
    const used = Math.max(0, init - rem);
    const pctRem = init > 0 ? Math.max(0, Math.min(100, Math.round(rem / init * 100))) : 0;
    const pctUsed = init > 0 ? Math.max(0, Math.min(100, Math.round(used / init * 100))) : 0;
    const usages = (c.usages || []).slice().sort((a, b) =>
      (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
    return `<section class="detail-card bal-card">
      <span class="label">남은 금액</span>
      <div class="bal-top">
        <div class="bal-big"><strong>${fmtWon(rem)}</strong><span>원</span></div>
        <div class="bal-total">총액 ${fmtWon(init)}원</div>
      </div>
      <div class="bar" aria-hidden="true"><i style="width:${pctRem}%"></i></div>
      <div class="bal-sub">${fmtWon(used)}원 사용 · ${pctUsed}%</div>
      ${rem === 0 ? '<div class="bal-note">잔액을 모두 사용했어요</div>' : ''}
      <div class="usage-form">
        <div class="usage-title">사용 기록 추가</div>
        <div class="usage-amt-row">
          <input id="u-amount" type="text" inputmode="numeric" placeholder="사용 금액" autocomplete="off" aria-label="사용 금액" maxlength="9">
          <button type="button" class="btn-primary" data-act="add-usage">기록 추가</button>
        </div>
        <div class="usage-chips">
          <button type="button" class="usage-chip" data-add="1000">+1,000</button>
          <button type="button" class="usage-chip" data-add="5000">+5,000</button>
          <button type="button" class="usage-chip" data-add="full">전액</button>
        </div>
        <div class="usage-meta">
          <input id="u-date" type="date" value="${todayKST()}" aria-label="사용 날짜">
          <input id="u-memo" type="text" placeholder="메모 (선택) 예: 아이스라떼" autocomplete="off" maxlength="40" aria-label="사용 메모">
        </div>
      </div>
      <div class="usage-list">
        ${usages.length ? usages.map(usageRowHTML).join('') : '<div class="usage-empty">아직 사용 기록이 없어요</div>'}
      </div>
    </section>`;
  }

  function detailInnerHTML(c) {
    const dd = ddayInfo(c);
    const catLabel = CAT_LABEL[c.category] || CAT_LABEL.etc;
    const img = c.imageId ? imageCache.get(c.imageId) : null;
    const title = c.product || c.brand || '이름 없는 기프티콘';
    const brandLine = [c.brand || '기프티콘', catLabel].join(' · ');
    const meta = [
      catLabel,
      c.expiry ? `유효기간 ${formatDateDot(c.expiry)}` : '유효기간 없음',
      c.type === 'balance' ? '잔액관리형' : '교환권',
    ].join(' · ');

    let badges = '';
    if (c.status === 'used') badges += '<span class="badge used">사용완료</span>';
    else if (dd) badges += `<span class="badge ${dd.cls}">${dd.label}</span>`;
    if (c.status === 'used' && dd && dd.cls === 'expired') badges += '<span class="badge expired">만료</span>';

    const imgHTML = img
      ? `<div class="detail-img" id="detail-img" role="button" tabindex="0" aria-label="사진 크게 보기"><img src="${img}" alt="기프티콘 사진" draggable="false"><span class="zoom-hint">탭해서 크게 보기</span></div>`
      : '';

    const bcHTML = c.barcode
      ? `<section class="detail-card barcode-box" id="barcode-box">
          <span class="label">바코드 번호</span>
          <div class="barcode-num" id="detail-barcode">${esc(formatBarcode(c.barcode))}</div>
          <button type="button" class="btn-copy" data-act="copy">번호 복사</button>
        </section>`
      : `<section class="detail-card barcode-box" id="barcode-box">
          <span class="label">바코드 번호</span>
          <div class="barcode-none">저장된 바코드 번호가 없어요. 정보 수정에서 추가할 수 있어요.</div>
        </section>`;

    const priceHTML = (c.type === 'exchange' && c.faceValue)
      ? `<section class="detail-card price-card"><span class="label">정가</span><span class="price-big">${fmtWon(c.faceValue)}원</span></section>`
      : '';
    const memoHTML = c.memo
      ? `<section class="detail-card memo-card"><span class="label">메모</span><div class="memo-text">${esc(c.memo)}</div></section>`
      : '';
    const toggleLabel = c.status === 'used' ? '다시 사용가능으로' : '사용 완료';
    const toggleClass = c.status === 'used' ? 'btn-soft is-teal' : 'btn-soft';

    return `<header class="sheet-head"><h2>기프티콘 상세</h2><button type="button" class="icon-btn" data-act="close-detail">닫기</button></header>
      <div class="sheet-body detail-body">
        ${imgHTML}
        <div class="detail-head">
          <div class="detail-brandline"><span class="detail-brand">${esc(brandLine)}</span>${badges}</div>
          <h2 class="detail-title">${esc(title)}</h2>
          <div class="detail-meta">${esc(meta)}</div>
        </div>
        ${bcHTML}
        ${c.type === 'balance' ? balanceSectionHTML(c) : priceHTML}
        ${memoHTML}
        <div class="detail-actions">
          <button type="button" class="${toggleClass}" data-act="toggle-status">${toggleLabel}</button>
          <button type="button" class="btn-soft" data-act="edit">정보 수정</button>
        </div>
        <button type="button" class="btn-text danger detail-delete" data-act="delete">이 기프티콘 삭제</button>
      </div>`;
  }

  function renderDetail() {
    const c = state.coupons.find(x => x.id === detailId);
    if (!c) return;
    const prev = document.querySelector('#detail-overlay .sheet-body');
    const scrollTop = prev ? prev.scrollTop : 0;
    $('detail-content').innerHTML = detailInnerHTML(c);
    const sb = document.querySelector('#detail-overlay .sheet-body');
    if (sb) sb.scrollTop = scrollTop;
  }

  function openDetail(id) {
    detailId = id;
    renderDetail();
    openOverlay($('detail-overlay'));
  }

  async function copyBarcode(c) {
    const text = (c.barcode || '').replace(/\D/g, '');
    if (!text) return;
    const ok = await copyText(text);
    toast(ok ? '바코드 번호를 복사했어요' : '복사하지 못했어요. 번호를 길게 눌러 복사해 주세요');
  }

  async function addUsageFromDetail(c) {
    const amtInput = $('u-amount');
    if (!amtInput) return;
    const amount = parseInt(amtInput.value.replace(/[^\d]/g, ''), 10);
    const rem = remainingOf(c);
    if (!amount || amount <= 0) { toast('사용 금액을 적어 주세요'); amtInput.focus(); return; }
    if (amount > rem) { toast(`남은 금액(${fmtWon(rem)}원)보다 클 수 없어요`); amtInput.focus(); return; }
    const memo = ($('u-memo') && $('u-memo').value.trim()) || '';
    const date = ($('u-date') && $('u-date').value) || todayKST();
    c.usages = [...(c.usages || []), { id: uid(), amount, date, memo, createdAt: new Date().toISOString() }];
    const newRem = remainingOf(c);
    let msg = `${fmtWon(amount)}원 사용을 기록했어요`;
    if (newRem === 0) {
      c.status = 'used';
      c.autoUsed = true;
      c.usedAt = new Date().toISOString();
      msg = '잔액을 모두 사용해서 사용 완료로 옮겼어요';
    }
    await persistCoupon(c);
    renderDetail();
    render();
    toast(msg);
  }

  async function deleteUsageFromDetail(c, usageId) {
    if (!usageId) return;
    c.usages = (c.usages || []).filter(u => u.id !== usageId);
    let msg = '사용 기록을 삭제했어요';
    const rem = remainingOf(c);
    if (c.status === 'used' && c.autoUsed && rem > 0) {
      c.status = 'active';
      c.autoUsed = false;
      c.usedAt = null;
      msg = '기록을 지워 다시 사용가능으로 돌아왔어요';
    }
    await persistCoupon(c);
    renderDetail();
    render();
    toast(msg);
  }

  async function toggleStatusFromDetail(c) {
    let msg;
    if (c.status === 'used') {
      c.status = 'active'; c.autoUsed = false; c.usedAt = null;
      msg = '다시 사용가능으로 돌렸어요';
    } else {
      c.status = 'used'; c.autoUsed = false; c.usedAt = new Date().toISOString();
      msg = '사용 완료로 표시했어요';
    }
    await persistCoupon(c);
    renderDetail();
    render();
    toast(msg);
  }

  async function deleteCouponFlow(c) {
    const name = c.product || c.brand || '기프티콘';
    const ok = await showDialog({
      title: '기프티콘을 삭제할까요?',
      message: `‘${name}’을(를) 삭제하면 되돌릴 수 없어요.\n사진과 사용 기록도 함께 지워져요.`,
      buttons: [
        { label: '취소', value: false, kind: 'soft' },
        { label: '삭제', value: true, kind: 'danger' },
      ],
    });
    if (!ok) return;
    await deleteCoupon(c);
    closeOverlay($('detail-overlay'));
    detailId = null;
    render();
    toast('삭제했어요');
  }

  /* ══════════════════════ 백업 · 복원 ══════════════════════ */
  function renderBackupInfo() {
    $('backup-count').textContent = `이 기기에 기프티콘 ${state.coupons.length}개 · 사진 ${imageCache.size}장이 저장돼 있어요.`;
  }
  function exportBackup() {
    const includeImages = $('bk-images').checked;
    const images = {};
    if (includeImages) {
      for (const c of state.coupons) {
        if (c.imageId && imageCache.has(c.imageId)) images[c.imageId] = imageCache.get(c.imageId);
      }
    }
    const payload = {
      app: 'gifticon-box',
      version: 1,
      exportedAt: new Date().toISOString(),
      includeImages,
      coupons: state.coupons.map(c => JSON.parse(JSON.stringify(c))),
      images,
    };
    const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gifticon-backup-${todayKST().replace(/-/g, '')}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(includeImages ? '사진까지 담은 백업 파일을 저장했어요' : '상품 정보만 담은 백업 파일을 저장했어요');
  }
  function normalizeImportedCoupon(c) {
    const nowIso = new Date().toISOString();
    return {
      id: String(c.id),
      brand: String(c.brand || ''),
      product: String(c.product || ''),
      category: CAT_LABEL[c.category] ? c.category : 'etc',
      type: c.type === 'balance' ? 'balance' : 'exchange',
      barcode: String(c.barcode || '').replace(/\D/g, ''),
      expiry: /^\d{4}-\d{2}-\d{2}$/.test(c.expiry || '') ? c.expiry : '',
      faceValue: Number.isFinite(+c.faceValue) && +c.faceValue > 0 ? Math.round(+c.faceValue) : null,
      initialAmount: Number.isFinite(+c.initialAmount) && +c.initialAmount > 0 ? Math.round(+c.initialAmount) : null,
      usages: Array.isArray(c.usages)
        ? c.usages.filter(u => u && Number.isFinite(+u.amount)).map(u => ({
            id: String(u.id || uid()),
            amount: Math.round(+u.amount),
            date: /^\d{4}-\d{2}-\d{2}$/.test(u.date || '') ? u.date : todayKST(),
            memo: String(u.memo || ''),
            createdAt: u.createdAt || nowIso,
          }))
        : [],
      status: c.status === 'used' ? 'used' : 'active',
      autoUsed: !!c.autoUsed,
      usedAt: c.usedAt || null,
      memo: String(c.memo || ''),
      imageId: c.imageId ? String(c.imageId) : null,
      createdAt: c.createdAt || nowIso,
      updatedAt: c.updatedAt || nowIso,
    };
  }
  async function importBackupFile(file) {
    let data;
    try { data = JSON.parse(await file.text()); }
    catch (e) { toast('백업 파일을 읽지 못했어요'); return; }
    if (!data || !Array.isArray(data.coupons)) { toast('기프티콘함 백업 파일이 아니에요'); return; }
    const coupons = data.coupons.filter(c => c && typeof c === 'object' && c.id).map(normalizeImportedCoupon);
    const images = (data.images && typeof data.images === 'object') ? data.images : {};
    const imgEntries = Object.entries(images).filter(([id, url]) => typeof url === 'string' && url.startsWith('data:image'));
    const choice = await showDialog({
      title: '백업을 어떻게 불러올까요?',
      message: `${coupons.length}개의 기프티콘${imgEntries.length ? `과 사진 ${imgEntries.length}장` : ''}이 들어 있어요.\n기존 목록에 합치거나, 백업으로 덮어쓸 수 있어요.`,
      buttons: [
        { label: '취소', value: '', kind: 'soft' },
        { label: '기존 목록에 합치기', value: 'merge', kind: 'primary' },
        { label: '백업으로 덮어쓰기', value: 'replace', kind: 'danger' },
      ],
    });
    if (!choice) return;
    try {
      if (choice === 'replace') {
        await dbClear('coupons');
        await dbClear('images');
        state.coupons = [];
        imageCache = new Map();
        for (const [id, url] of imgEntries) {
          await dbPut('images', { id, dataUrl: url });
          imageCache.set(id, url);
        }
        for (const c of coupons) await dbPut('coupons', c);
        await loadFromDB();
        render();
        toast(`백업으로 ${coupons.length}개를 불러왔어요`);
      } else {
        const byId = new Map(state.coupons.map(c => [c.id, c]));
        let added = 0, updated = 0;
        for (const c of coupons) {
          const ex = byId.get(c.id);
          if (!ex) { await dbPut('coupons', c); added++; }
          else if ((c.updatedAt || '') > (ex.updatedAt || '')) { await dbPut('coupons', c); updated++; }
        }
        for (const [id, url] of imgEntries) {
          if (!imageCache.has(id)) {
            await dbPut('images', { id, dataUrl: url });
            imageCache.set(id, url);
          }
        }
        await loadFromDB();
        render();
        toast(`백업에서 ${added + updated}개를 합쳤어요${updated ? ` (새로 ${added} · 갱신 ${updated})` : ''}`);
      }
    } catch (e) {
      console.error(e);
      toast('백업을 불러오지 못했어요');
    }
  }

  /* ══════════════════════ 이벤트 연결 ══════════════════════ */
  function bindWonInput(input) {
    input.addEventListener('input', () => {
      const v = input.value.replace(/[^\d]/g, '').slice(0, 9);
      if (v !== input.value) input.value = v;
    });
    input.addEventListener('focus', () => {
      const d = input.value.replace(/[^\d]/g, '');
      if (d) input.value = d;
    });
    input.addEventListener('blur', () => {
      const d = input.value.replace(/[^\d]/g, '');
      if (d) input.value = parseInt(d, 10).toLocaleString('ko-KR');
    });
  }

  function wireEvents() {
    /* 헤더 · 목록 */
    $('add-btn').addEventListener('click', () => openForm({ mode: 'add' }));
    $('empty-add-btn').addEventListener('click', () => {
      if ($('empty-add-btn').dataset.mode === 'reset') {
        state.query = ''; state.category = 'all';
        $('search-input').value = '';
        render();
      } else openForm({ mode: 'add' });
    });
    $('backup-btn').addEventListener('click', () => {
      renderBackupInfo();
      openOverlay($('backup-overlay'));
    });

    $('status-seg').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-tab]');
      if (!btn) return;
      state.tab = btn.dataset.tab;
      document.querySelectorAll('#status-seg button[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b === btn)));
      render();
    });

    $('search-input').addEventListener('input', (e) => { state.query = e.target.value; render(); });
    $('sort-select').addEventListener('change', (e) => { state.sort = e.target.value; render(); });

    els.chips.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-cat]');
      if (!btn) return;
      state.category = btn.dataset.cat;
      render();
    });

    els.list.addEventListener('click', (e) => {
      const card = e.target.closest('.card');
      if (!card) return;
      const id = card.dataset.id;
      const actEl = e.target.closest('[data-act]');
      const act = actEl ? actEl.dataset.act : 'open';
      if (act === 'quick-use') setStatusQuick(id, 'used');
      else if (act === 'quick-undo') setStatusQuick(id, 'active');
      else openDetail(id);
    });

    /* 등록 · 수정 시트 */
    $('form-close').addEventListener('click', onFormCancel);
    $('form-cancel').addEventListener('click', onFormCancel);
    $('form-save').addEventListener('click', onFormSave);

    const pick = () => { $('file-input').value = ''; $('file-input').click(); };
    $('pick-btn').addEventListener('click', pick);
    $('change-img-btn').addEventListener('click', pick);
    $('file-input').addEventListener('change', (e) => {
      const files = e.target.files;
      if (files && files.length) handlePickedFiles(files);
    });

    $('manual-btn').addEventListener('click', () => {
      manualMode = true;
      updateImageArea();
      $('f-brand').focus();
    });
    $('manual-photo-btn').addEventListener('click', () => {
      manualMode = false;
      updateImageArea();
    });
    $('remove-img-btn').addEventListener('click', onRemoveImage);

    $('preview-frame').addEventListener('click', () => {
      const item = queue[queueIdx];
      if (item) openLightbox(item.dataUrl);
    });
    $('preview-frame').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const item = queue[queueIdx];
        if (item) openLightbox(item.dataUrl);
      }
    });

    $('type-seg').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-type]');
      if (!btn) return;
      formType = btn.dataset.type;
      formTypeTouched = true;
      syncFormTypeUI();
    });
    $('form-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-cat]');
      if (!btn) return;
      formCategory = btn.dataset.cat;
      formCategoryTouched = true;
      renderFormChips();
    });

    $('f-barcode').addEventListener('input', () => {
      const v = $('f-barcode').value.replace(/[^\d\-\s]/g, '');
      if (v !== $('f-barcode').value) $('f-barcode').value = v;
    });
    $('f-barcode').addEventListener('blur', () => {
      const d = $('f-barcode').value.replace(/\D/g, '');
      if (d.length >= 12 && d.length <= 16) $('f-barcode').value = formatBarcode(d);
    });
    bindWonInput($('f-price'));
    bindWonInput($('f-amount'));

    /* 상세 시트 */
    $('detail-overlay').addEventListener('click', (e) => {
      if (e.target === $('detail-overlay')) { closeOverlay($('detail-overlay')); return; }
      const c = state.coupons.find(x => x.id === detailId);
      if (e.target.closest('#detail-img')) {
        const img = c && c.imageId ? imageCache.get(c.imageId) : null;
        if (img) openLightbox(img);
        return;
      }
      const chip = e.target.closest('.usage-chip');
      if (chip && c) {
        const amtInput = $('u-amount');
        if (!amtInput) return;
        const cur = parseInt(amtInput.value.replace(/[^\d]/g, ''), 10) || 0;
        if (chip.dataset.add === 'full') amtInput.value = String(remainingOf(c));
        else amtInput.value = String(cur + parseInt(chip.dataset.add, 10));
        amtInput.focus();
        return;
      }
      const actEl = e.target.closest('[data-act]');
      if (!actEl) return;
      const act = actEl.dataset.act;
      if (act === 'close-detail') { closeOverlay($('detail-overlay')); return; }
      if (!c) return;
      if (act === 'copy') copyBarcode(c);
      else if (act === 'toggle-status') toggleStatusFromDetail(c);
      else if (act === 'edit') {
        closeOverlay($('detail-overlay'));
        openForm({ mode: 'edit', coupon: c });
      }
      else if (act === 'delete') deleteCouponFlow(c);
      else if (act === 'add-usage') addUsageFromDetail(c);
      else if (act === 'del-usage') {
        const row = e.target.closest('.usage-row');
        deleteUsageFromDetail(c, row && row.dataset.uid);
      }
    });
    $('detail-overlay').addEventListener('input', (e) => {
      if (e.target && e.target.id === 'u-amount') {
        const v = e.target.value.replace(/[^\d]/g, '').slice(0, 9);
        if (v !== e.target.value) e.target.value = v;
      }
    });
    $('detail-overlay').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.target.id === 'u-amount' || e.target.id === 'u-memo')) {
        e.preventDefault();
        const c = state.coupons.find(x => x.id === detailId);
        if (c) addUsageFromDetail(c);
      }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.id === 'detail-img') {
        e.preventDefault();
        const c = state.coupons.find(x => x.id === detailId);
        const img = c && c.imageId ? imageCache.get(c.imageId) : null;
        if (img) openLightbox(img);
      }
    });

    /* 백업 시트 */
    $('backup-close').addEventListener('click', () => closeOverlay($('backup-overlay')));
    $('backup-overlay').addEventListener('click', (e) => {
      if (e.target === $('backup-overlay')) closeOverlay($('backup-overlay'));
    });
    $('bk-export').addEventListener('click', exportBackup);
    $('bk-import').addEventListener('click', () => { $('import-input').value = ''; $('import-input').click(); });
    $('import-input').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) importBackupFile(f);
    });

    /* 라이트박스 */
    $('lightbox-close').addEventListener('click', closeLightbox);
    $('lightbox-stage').addEventListener('click', () => {
      const lb = $('lightbox');
      lb.classList.toggle('zoomed');
      const stage = $('lightbox-stage');
      stage.scrollTop = 0; stage.scrollLeft = 0;
      $('lightbox-hint').textContent = lb.classList.contains('zoomed') ? '탭하면 원래 크기로' : '탭하면 확대 · 축소';
    });

    /* 키보드 */
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!$('lightbox').hidden) { closeLightbox(); return; }
      if (!$('dialog-overlay').hidden) return;
      if (!$('backup-overlay').hidden) { closeOverlay($('backup-overlay')); return; }
      if (!$('detail-overlay').hidden) { closeOverlay($('detail-overlay')); return; }
      if (!$('form-overlay').hidden) onFormCancel();
    });

    /* 날짜 바뀜 반영 */
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) render();
    });
  }

  /* ══════════════════════ 시작 ══════════════════════ */
  async function init() {
    cacheEls();
    wireEvents();
    syncFormTypeUI();
    renderFormChips();
    try {
      await openDB();
      await loadFromDB();
    } catch (e) {
      console.error(e);
      toast('저장 공간을 열지 못했어요. 브라우저 설정을 확인해 주세요');
    }
    render();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
