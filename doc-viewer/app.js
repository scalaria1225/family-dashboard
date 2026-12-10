/* 문서 뷰어 — 한글(.hwp·.hwpx) · 엑셀(.xlsx·.xls·.csv) · PDF를 브라우저 안에서만 열어 봅니다.
   파일은 어디로도 전송되지 않습니다.

   주의: 무거운 라이브러리(pdf.js 4.x, hwp-convert, SheetJS)는 위에서 한꺼번에 불러오지 않고
   파일을 실제로 열 때 그 형식에 맞는 것만 동적으로 불러옵니다. 예전에는 pdf.js를 처음부터
   불러왔는데, 아이폰 사파리 16.4 미만에서는 pdf.js의 문법(클래스 정적 블록)을 읽지 못해
   app.js 전체가 실행되지 않아 '파일 열기' 버튼까지 모두 죽었습니다. */

/* 오래된 아이폰 사파리에서도 동작하도록 라이브러리가 쓰는 최신 API를 미리 채워 둡니다. */
(function installShims() {
  if (!Promise.withResolvers) {
    Promise.withResolvers = function withResolvers() {
      let resolve;
      let reject;
      const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
      return { promise, resolve, reject };
    };
  }
  if (!Object.hasOwn) {
    Object.hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  }
  if (!Array.prototype.at) {
    Object.defineProperty(Array.prototype, 'at', {
      configurable: true, writable: true,
      value: function at(n) {
        const len = this.length >>> 0;
        let i = Math.trunc(Number(n)) || 0;
        if (i < 0) i += len;
        return (i < 0 || i >= len) ? undefined : this[i];
      },
    });
  }
  if (!Array.prototype.findLast) {
    Object.defineProperty(Array.prototype, 'findLast', {
      configurable: true, writable: true,
      value: function findLast(fn) {
        for (let i = this.length - 1; i >= 0; i -= 1) {
          if (fn(this[i], i, this)) return this[i];
        }
        return undefined;
      },
    });
  }
  if (!String.prototype.replaceAll) {
    Object.defineProperty(String.prototype, 'replaceAll', {
      configurable: true, writable: true,
      value: function replaceAll(search, replacement) {
        const target = String(this);
        if (search instanceof RegExp) return target.replace(search, replacement);
        return target.split(String(search)).join(String(replacement));
      },
    });
  }
  if (!globalThis.structuredClone) {
    globalThis.structuredClone = function structuredCloneLite(value) {
      const seen = new Map();
      const copy = (v) => {
        if (v === null || typeof v !== 'object') return v;
        if (seen.has(v)) return seen.get(v);
        if (v instanceof Date) return new Date(v.getTime());
        if (v instanceof ArrayBuffer) return v.slice(0);
        if (ArrayBuffer.isView(v)) return v.slice ? v.slice() : new v.constructor(v);
        if (Array.isArray(v)) {
          const arr = [];
          seen.set(v, arr);
          v.forEach((item) => arr.push(copy(item)));
          return arr;
        }
        if (v instanceof Map) {
          const map = new Map();
          seen.set(v, map);
          v.forEach((val, key) => map.set(key, copy(val)));
          return map;
        }
        if (v instanceof Set) {
          const set = new Set();
          seen.set(v, set);
          v.forEach((val) => set.add(copy(val)));
          return set;
        }
        const out = {};
        seen.set(v, out);
        Object.keys(v).forEach((key) => { out[key] = copy(v[key]); });
        return out;
      };
      return copy(value);
    };
  }
})();

const $ = (id) => document.getElementById(id);

const els = {
  picker: $('picker'),
  landing: $('landing'),
  viewer: $('viewer'),
  paper: $('paper'),
  sheet: $('sheet'),
  sheetBody: $('sheetBody'),
  sheetScroll: $('sheetScroll'),
  sheetTabs: $('sheetTabs'),
  pdf: $('pdf'),
  pdfPages: $('pdfPages'),
  pdfScroll: $('pdfScroll'),
  pdfBar: $('pdfBar'),
  pdfPageInfo: $('pdfPageInfo'),
  pdfZoomInfo: $('pdfZoomInfo'),
  docMeta: $('docMeta'),
  bar: $('bar'),
  barFile: $('barFile'),
  fileName: $('fileName'),
  loading: $('loading'),
  loadingText: $('loadingText'),
  errorCard: $('errorCard'),
  errorText: $('errorText'),
  toast: $('toast'),
  dropHint: $('dropHint'),
  toolsScale: $('toolsScale'),
};

const SCALE_KEY = 'docViewerScale';
const SCALE_MIN = 0.7;
const SCALE_MAX = 2.0;
const SCALE_STEP = 0.1;

const state = {
  scale: readScale(),
  busy: false,
  busyAt: 0,
  hasDoc: false,
  view: null,
  baseMeta: '',
  dragDepth: 0,
  lastFile: null,
  restoring: false,
  loadToken: 0,
};

/* ── 글자 크기 ─────────────────────────────── */
function readScale() {
  const saved = parseFloat(localStorage.getItem(SCALE_KEY) || '');
  if (isFinite(saved) && saved >= SCALE_MIN && saved <= SCALE_MAX) return saved;
  return window.innerWidth < 560 ? 1.1 : 1.0;
}

function applyScale() {
  if (state.view && state.view.setScale) state.view.setScale(state.scale);
  $('fsDown').disabled = state.scale <= SCALE_MIN + 0.001;
  $('fsUp').disabled = state.scale >= SCALE_MAX - 0.001;
  if (state.view && state.view.kind === 'hwp') {
    const wide = hasWideTable(els.paper);
    if (wide !== state.wideTable) {
      state.wideTable = wide;
      updateDocMeta();
    }
  }
}

function stepScale(dir) {
  const next = Math.round((state.scale + dir * SCALE_STEP) * 100) / 100;
  state.scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, next));
  try { localStorage.setItem(SCALE_KEY, String(state.scale)); } catch (e) { /* 무시 */ }
  applyScale();
}

/* ── 작은 도우미 ───────────────────────────── */
let toastTimer = 0;
function toast(msg, ms = 2200) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  requestAnimationFrame(() => els.toast.classList.add('show'));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.remove('show');
    setTimeout(() => { if (!els.toast.classList.contains('show')) els.toast.hidden = true; }, 220);
  }, ms);
}

let loadingTimer = 0;
function setLoading(text) {
  els.loadingText.textContent = text;
  els.loading.hidden = false;
  document.body.classList.add('loading');
  // 어떤 이유로든 읽기가 끝나지 않아도 화면이 로딩에 갇히지 않게 한다
  clearTimeout(loadingTimer);
  loadingTimer = setTimeout(() => {
    if (els.loading.hidden) return;
    hideLoading();
    if (!state.hasDoc) {
      showError('문서를 읽는 데 시간이 너무 오래 걸려요.\n파일이 아주 크거나, 잠시 뒤 다시 시도해 주세요.');
    } else {
      toast('문서를 읽지 못했어요. 다시 시도해 주세요.', 4000);
    }
    state.busy = false;
  }, 45000);
}

function hideLoading() {
  clearTimeout(loadingTimer);
  els.loading.hidden = true;
  document.body.classList.remove('loading');
}

function nextPaint() {
  return new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

function fileSizeLabel(bytes) {
  if (bytes < 1024) return bytes + 'B';
  if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + 'KB';
  return (bytes / 1024 / 1024).toFixed(1) + 'MB';
}

function updateDocMeta() {
  els.docMeta.textContent = state.baseMeta + (state.wideTable ? ' · 넓은 표는 옆으로 넘겨 보세요' : '');
}

function syncBarHeight() {
  document.documentElement.style.setProperty('--bar-h', els.bar.offsetHeight + 'px');
}

/* ── 파일 고르기 ───────────────────────────── */
function openPicker() {
  try { els.picker.click(); } catch (e) { /* 무시 */ }
}

/* File 객체를 읽는 세 가지 길 (iOS에서 첫 방법이 막히는 경우가 있어 차례로 시도) */
function readFileBytes(file) {
  const first = (typeof file.arrayBuffer === 'function')
    ? file.arrayBuffer()
    : Promise.reject(new Error('arrayBuffer를 쓸 수 없어요'));
  return first
    .catch(() => new Response(file).arrayBuffer())
    .catch(() => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('파일을 읽지 못했어요.'));
      reader.readAsArrayBuffer(file);
    }));
}

/* 고른 파일을 바로 처리한다 — 아이폰은 고른 직후에 읽어야 파일 접근이 확실하다 */
function startFile(file) {
  if (!file) return;
  const bytesPromise = readFileBytes(file);
  bytesPromise.catch(() => { /* handleFile이 안내한다 */ });
  // File 객체를 이미 잡아 두었으니 입력값을 비워도 된다 (다음에 같은 파일도 다시 고를 수 있게)
  setTimeout(() => { try { els.picker.value = ''; } catch (e) { /* 무시 */ } }, 1500);
  handleFile(file, bytesPromise);
}

/* 넓은 표에 '옆으로 넘겨 보세요' 안내를 붙일지 (한글 문서용) */
function hasWideTable(paper) {
  let wide = false;
  paper.querySelectorAll('.tbl-scroll').forEach((wrap) => {
    const t = wrap.firstElementChild;
    if (t && t.scrollWidth - wrap.clientWidth > 4) wide = true;
  });
  return wide;
}

/* ── 첫 페이지로 돌아가기 ─────────────────── */
function goHome() {
  // 진행 중인 열기 작업이 있으면 그 결과는 버린다
  state.loadToken += 1;
  state.busy = false;
  state.restoring = false;

  resetStage();
  state.hasDoc = false;
  state.lastFile = null;
  state.wideTable = false;
  state.baseMeta = '';

  els.docMeta.textContent = '';
  els.fileName.textContent = '문서';
  els.barFile.hidden = true;
  els.errorCard.hidden = true;
  els.viewer.hidden = true;
  els.landing.hidden = false;
  els.toolsScale.hidden = true;
  els.sheetTabs.hidden = true;
  els.pdfBar.hidden = true;
  els.dropHint.hidden = true;
  els.loading.hidden = true;
  document.title = '문서 뷰어 — HWP · 엑셀 · PDF';

  document.body.classList.remove('viewing', 'failed', 'loading', 'dragging', 'fmt-hwp', 'fmt-sheet', 'fmt-pdf');
  document.body.classList.add('home');
  window.scrollTo(0, 0);
  syncBarHeight();
}

function wireInput() {
  // '파일 열기 · 새 파일 · 다른 파일 열기'는 <label for="picker">라서 누르면
  // 사파리가 파일 고르기를 직접 연다. (스크립트로 input.click()을 부르지 않아 iOS에서도 확실하다)
  ['btnOpen', 'btnNew', 'btnRetry'].forEach((id) => {
    const el = $(id);
    if (!el) return;
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPicker(); }
    });
  });
  $('btnHome').addEventListener('click', goHome);
  $('fsDown').addEventListener('click', () => stepScale(-1));
  $('fsUp').addEventListener('click', () => stepScale(1));
  $('copy').addEventListener('click', copyBody);
  $('print').addEventListener('click', () => window.print());

  $('pdfPrev').addEventListener('click', () => { if (isPdf()) state.view.prev(); });
  $('pdfNext').addEventListener('click', () => { if (isPdf()) state.view.next(); });
  $('pdfZoomIn').addEventListener('click', () => { if (isPdf()) { state.view.zoomIn(); syncPdfBar(); } });
  $('pdfZoomOut').addEventListener('click', () => { if (isPdf()) { state.view.zoomOut(); syncPdfBar(); } });

  const onChange = () => {
    const file = els.picker.files && els.picker.files[0];
    startFile(file);
  };
  els.picker.addEventListener('change', onChange);
  // iOS 15 이하에서는 change 대신 input만 오는 경우가 있다
  els.picker.addEventListener('input', () => {
    if (els.picker.files && els.picker.files[0]) onChange();
  });
}

function isPdf() {
  return state.view && state.view.kind === 'pdf';
}

function syncPdfBar() {
  if (!isPdf()) return;
  const v = state.view;
  els.pdfPageInfo.textContent = `${v.current} / ${v.pageCount}`;
  els.pdfZoomInfo.textContent = v.zoomPercent + '%';
  $('pdfPrev').disabled = v.current <= 1;
  $('pdfNext').disabled = v.current >= v.pageCount;
  $('pdfZoomOut').disabled = v.zoom <= 0.6;
  $('pdfZoomIn').disabled = v.zoom >= 3;
}

/* ── 끌어다 놓기 (컴퓨터) ──────────────────── */
function wireDragAndDrop() {
  const hasFiles = (e) => {
    const types = e.dataTransfer && e.dataTransfer.types;
    return !!types && Array.prototype.indexOf.call(types, 'Files') !== -1;
  };

  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    state.dragDepth += 1;
    els.dropHint.hidden = false;
    document.body.classList.add('dragging');
  });
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return;
    state.dragDepth = Math.max(0, state.dragDepth - 1);
    if (state.dragDepth === 0) {
      els.dropHint.hidden = true;
      document.body.classList.remove('dragging');
    }
  });
  window.addEventListener('drop', (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    state.dragDepth = 0;
    els.dropHint.hidden = true;
    document.body.classList.remove('dragging');
    const file = e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleFile(file);
  });
  window.addEventListener('resize', syncBarHeight);
}

/* ── 형식 알아보기 ─────────────────────────── */
function sniff(bytes) {
  const b = bytes;
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2D) return 'pdf';
  if (b.length >= 8 && b[0] === 0xD0 && b[1] === 0xCF && b[2] === 0x11 && b[3] === 0xE0
      && b[4] === 0xA1 && b[5] === 0xB1 && b[6] === 0x1A && b[7] === 0xE1) return 'ole2';
  if (b.length >= 4 && b[0] === 0x50 && b[1] === 0x4B && (b[2] === 0x03 || b[2] === 0x05 || b[2] === 0x07)) return 'zip';
  return 'other';
}

const SHEET_EXT = ['xlsx', 'xlsm', 'xlsb', 'xls', 'csv'];
const KNOWN_UNSUPPORTED = ['docx', 'doc', 'pptx', 'ppt', 'odt', 'odp', 'ods', 'gul'];

function orderFor(sig, ext) {
  if (sig === 'pdf') return ['pdf'];
  if (sig === 'zip' || sig === 'ole2') {
    return SHEET_EXT.indexOf(ext) !== -1 ? ['sheet', 'hwp'] : ['hwp', 'sheet'];
  }
  // 시그니처가 없는 파일은 확장자로만 판단한다 (깨진 한글 파일을 표로 착각하지 않게)
  if (ext === 'csv' || ext === 'txt') return ['sheet'];
  if (ext === 'hwp' || ext === 'hwpx') return ['hwp'];
  return ['sheet'];
}

function friendlyError(err, name) {
  const raw = (err && err.message) || String(err || '알 수 없는 오류');
  if (err && err.own) return raw;
  if (/기능을 불러오지 못했어요/.test(raw)) return raw;
  if (/dynamically imported module|Importing a module script failed|Failed to fetch/i.test(raw)) {
    return '화면 조각을 불러오지 못했어요.\n인터넷 연결을 확인하고 잠시 뒤 다시 시도해 주세요.';
  }
  if (err && (err.name === 'HwpEncryptedError' || /암호/i.test(raw))) {
    return '암호가 걸린 문서라 열 수 없어요.\n한글에서 암호를 풀고 다시 저장한 파일로 열어 주세요.';
  }
  if (/password/i.test(raw) || (err && err.name === 'PasswordException')) {
    return '암호가 걸린 PDF예요. 암호를 푼 파일로 다시 시도해 주세요.';
  }
  if (err && err.name === 'HwpUnsupportedError') {
    return raw + '\n한글(한컴오피스)에서 HWP 5.0 형식으로 다시 저장하면 열 수 있어요.';
  }
  if (err && (err.name === 'InvalidPDFException' || err.name === 'InvalidHwpxFormatError' || err.name === 'HwpInvalidFormatError')) {
    return '문서 형식이 아니거나 파일이 손상된 것 같아요.\n다시 받은 파일로 시도해 주세요.';
  }
  if (/한글 문서\(\.hwp/.test(raw)) {
    return raw;
  }
  return '이 파일은 열지 못했어요.\n' + raw;
}

/* ── 열기 ──────────────────────────────────── */
function resetStage() {
  if (state.view && state.view.destroy) {
    try { state.view.destroy(); } catch (e) { /* 무시 */ }
  }
  state.view = null;
  els.paper.innerHTML = '';
  els.paper.hidden = true;
  els.sheetBody.innerHTML = '';
  els.sheetTabs.innerHTML = '';
  els.pdfPages.innerHTML = '';
  els.sheet.hidden = true;
  els.pdf.hidden = true;
  els.pdfBar.hidden = true;
  document.body.classList.remove('fmt-hwp', 'fmt-sheet', 'fmt-pdf');
}

async function handleFile(file, bytesPromise) {
  if (state.busy && Date.now() - state.busyAt < 20000) return;
  const name = file.name || '문서';
  const ext = (name.split('.').pop() || '').toLowerCase();
  state.busy = true;
  state.busyAt = Date.now();
  const keepDoc = state.hasDoc;
  const token = ++state.loadToken;

  try {
    if (KNOWN_UNSUPPORTED.indexOf(ext) !== -1) {
      const own = new Error(ext.indexOf('ppt') === 0
        ? '파워포인트 파일은 아직 열 수 없어요.\nPDF로 저장해서 열어 주세요.'
        : '워드 파일은 아직 열 수 없어요.\nPDF로 저장해서 열어 주세요.');
      own.own = true;
      throw own;
    }

    setLoading('파일을 읽는 중…');
    // 폭을 재려면 화면에 자리가 잡혀 있어야 해서 미리 보이게 한다 (로딩 화면이 덮고 있음)
    els.viewer.hidden = false;
    document.body.classList.add('viewing');

    // 고른 직후부터 읽기 시작한 바이트를 그대로 쓴다 (iOS는 잠시 뒤 파일 접근이 막힐 수 있음)
    const bytes = new Uint8Array(await (bytesPromise || readFileBytes(file)));
    await nextPaint();
    if (token !== state.loadToken) return;   // 그새 첫 페이지로 돌아갔으면 그만둔다
    if (!bytes.length) {
      const own = new Error('파일이 비어 있어요. 다시 받은 파일로 시도해 주세요.');
      own.own = true;
      throw own;
    }
    const sig = sniff(bytes);
    const order = orderFor(sig, ext);

    // 시그니처가 없는 엑셀(예: 공공기관에서 내려받은 HTML 형식 .xls)도 표로 열어 본다
    if (sig === 'other' && SHEET_EXT.indexOf(ext) === -1
        && ext !== 'txt' && ext !== 'hwp' && ext !== 'hwpx') {
      const own = new Error('한글 · 엑셀 · PDF 문서가 아닌 것 같아요.\n파일을 다시 확인해 주세요.');
      own.own = true;
      throw own;
    }

    let lastErr = null;
    for (const kind of order) {
      resetStage();
      // 폭을 재야 하므로 그릇을 먼저 보이게 한다
      if (kind === 'hwp') els.paper.hidden = false;
      else if (kind === 'sheet') els.sheet.hidden = false;
      else els.pdf.hidden = false;
      const report = (text) => { if (token === state.loadToken) setLoading(text); };
      try {
        let view;
        if (kind === 'hwp') {
          const { mount: mountHwp } = await import('./view-hwp.js');
          view = await mountHwp({
            bytes, file, paper: els.paper, scale: state.scale, report,
          });
        } else if (kind === 'sheet') {
          const { mount: mountSheet } = await import('./view-sheet.js');
          view = await mountSheet({
            bytes, file, body: els.sheetBody, tabs: els.sheetTabs,
            scroll: els.sheetScroll, scale: state.scale, report,
          });
        } else {
          const { mount: mountPdf } = await import('./view-pdf.js');
          view = await mountPdf({
            bytes: bytes.slice(), pagesEl: els.pdfPages, scrollEl: els.pdfScroll,
            report,
            onPages: () => syncPdfBar(),
          });
        }
        if (!view) throw new Error('문서를 열지 못했어요.');
        if (token !== state.loadToken) {
          try { if (view.destroy) view.destroy(); } catch (e) { /* 무시 */ }
          resetStage();
          return;
        }

        state.view = view;
        state.hasDoc = true;
        state.lastFile = file;
        state.wideTable = false;
        state.baseMeta = buildMeta(view, file);
        document.title = name + ' — 문서 뷰어';
        els.fileName.textContent = name;
        els.barFile.hidden = false;
        els.errorCard.hidden = true;
        els.viewer.hidden = false;
        document.body.classList.remove('home', 'failed');
        document.body.classList.add('viewing', 'fmt-' + kind);
        showTools(kind);
        updateDocMeta();
        applyScale();
        if (view.refit) view.refit();
        syncBarHeight();
        window.scrollTo(0, 0);
        if (kind === 'pdf') syncPdfBar();
        return;
      } catch (e) {
        lastErr = e;
        if (token !== state.loadToken) return;
        resetStage();
        // 라이브러리를 못 불러온 경우에는 다른 형식으로 시도해도 결과가 같다
        if (/불러오지 못했어요|화면 조각/.test(String((e && e.message) || ''))) throw e;
        await nextPaint();
      }
    }
    throw lastErr || new Error('문서를 열지 못했어요.');
  } catch (err) {
    if (token !== state.loadToken) return;
    const msg = friendlyError(err, name);
    hideLoading();
    if (keepDoc && state.lastFile && !state.restoring) {
      toast(msg.split('\n')[0], 4000);
      state.restoring = true;
      state.busy = false;
      await handleFile(state.lastFile);
      state.restoring = false;
      return;
    }
    showError(msg);
  } finally {
    if (token === state.loadToken) {
      hideLoading();
      state.busy = false;
    }
  }
}

function buildMeta(view, file) {
  let meta = `${view.label} · ${fileSizeLabel(file.size)}`;
  if (view.kind === 'sheet' && view.sheetCount > 1) meta += ` · 시트 ${view.sheetCount}개`;
  if (view.kind === 'pdf') meta += ` · ${view.pageCount}쪽`;
  return meta;
}

function showTools(kind) {
  const showScale = kind === 'hwp' || kind === 'sheet';
  els.toolsScale.hidden = !showScale;
  $('copy').hidden = false;
  $('print').hidden = kind === 'pdf' ? false : false;
  els.pdfBar.hidden = kind !== 'pdf';
  els.sheetTabs.hidden = !(kind === 'sheet' && state.view && state.view.sheetCount > 1);
}

function showError(msg) {
  if (state.hasDoc) {
    toast(msg.split('\n')[0], 4000);
    return;
  }
  els.errorText.textContent = msg;
  els.viewer.hidden = true;
  els.landing.hidden = true;
  els.errorCard.hidden = false;
  els.toolsScale.hidden = true;
  els.pdfBar.hidden = true;
  els.sheetTabs.hidden = true;
  els.paper.hidden = true;
  els.sheet.hidden = true;
  els.pdf.hidden = true;
  document.body.classList.remove('viewing', 'home');
  document.body.classList.add('failed');
}

/* ── 본문 복사 ─────────────────────────────── */
async function copyBody() {
  if (!state.hasDoc || !state.view || !state.view.copyText) return;
  try {
    setLoading('글자를 모으는 중…');
    await nextPaint();
    const text = (await state.view.copyText() || '').trim();
    hideLoading();
    if (!text) {
      toast('복사할 글자가 없어요');
      return;
    }
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-2000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, text.length);
        ok = document.execCommand('copy');
        ta.remove();
      } catch (e2) { ok = false; }
    }
    toast(ok ? '문서 글자를 복사했어요' : '복사하지 못했어요. 길게 눌러 선택해 주세요.');
  } catch (e) {
    hideLoading();
    toast('글자를 모으지 못했어요');
  }
}

/* ── 홈 화면 앱으로 열기 · 다른 앱에서 공유해서 열기 ── */
async function wireShareTarget() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch (e) {
    return; // 등록이 안 되어도 문서 보기는 그대로 동작
  }

  const params = new URLSearchParams(location.search);
  if (!params.has('shared') && !params.has('shareerror')) return;

  history.replaceState(null, '', location.pathname);

  if (params.has('shareerror')) {
    toast('공유한 파일을 받지 못했어요. 파일 열기로 골라 주세요.', 4000);
    return;
  }

  try {
    const cache = await caches.open('doc-viewer-share');
    const key = new URL('shared-document', document.baseURI).href;
    const res = await cache.match(key);
    if (!res) {
      toast('공유한 파일을 찾지 못했어요. 파일 열기로 골라 주세요.', 4000);
      return;
    }
    await cache.delete(key);
    const blob = await res.blob();
    const name = decodeURIComponent(res.headers.get('x-name') || '공유된 문서');
    const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
    handleFile(file);
  } catch (e) {
    toast('공유한 파일을 열지 못했어요.', 4000);
  }
}

/* ── 예상치 못한 오류도 화면에 보이게 ────── */
window.addEventListener('unhandledrejection', (e) => {
  const err = e && e.reason;
  console.error('[doc-viewer]', err);
  if (state.busy) return;                    // 열기 중 오류는 handleFile이 직접 안내한다
  if (document.body.classList.contains('loading')) return;
  const msg = friendlyError(err, '');
  if (state.hasDoc) toast(msg.split('\n')[0], 4000);
  else showError(msg);
});

/* ── 시작 ──────────────────────────────────── */
wireInput();
wireDragAndDrop();
syncBarHeight();
wireShareTarget();
window.__docViewerReady = true;
