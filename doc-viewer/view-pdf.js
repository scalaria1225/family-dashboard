/* PDF 보기 — PDF.js로 이 기기 안에서만 그립니다 */
import * as pdfjsLib from './vendor/pdf/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf/pdf.worker.min.mjs', import.meta.url).href;

const DPR_MAX = 2;
const MAX_LIVE = 8;           // 동시에 붙잡아 두는 페이지 캔버스 수
const ZOOM_MIN = 0.6;
const ZOOM_MAX = 3;

export async function mount({ bytes, pagesEl, scrollEl, report, onPages }) {
  report('PDF를 읽는 중…');

  const doc = await pdfjsLib.getDocument({
    data: bytes,
    cMapUrl: new URL('./vendor/pdf/cmaps/', import.meta.url).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('./vendor/pdf/standard_fonts/', import.meta.url).href,
  }).promise;

  const total = doc.numPages;
  const sizes = new Array(total);
  const pageEls = new Array(total);
  const rendered = new Set();
  const rendering = new Set();
  const state = { zoom: 1, baseWidth: 0, current: 1, dead: false };

  // 1) 쪽 크기 알아 두고 자리 만들기
  for (let i = 0; i < total; i += 1) {
    let vp = null;
    try {
      const page = await doc.getPage(i + 1);
      vp = page.getViewport({ scale: 1 });
    } catch (e) { vp = null; }
    sizes[i] = vp ? { w: vp.width, h: vp.height } : { w: 595, h: 842 };
  }
  if (state.dead) return null;

  pagesEl.innerHTML = '';
  const frag = document.createDocumentFragment();
  sizes.forEach((s, i) => {
    const div = document.createElement('div');
    div.className = 'pdf-page';
    div.dataset.index = String(i);
    div.innerHTML = '<div class="page-loading">' + (i + 1) + '</div>';
    frag.appendChild(div);
    pageEls[i] = div;
  });
  pagesEl.appendChild(frag);

  function containerWidth() {
    const w = scrollEl.clientWidth || 0;
    const vw = window.innerWidth || document.documentElement.clientWidth || 360;
    return Math.max(240, (w > 240 ? w : vw) - 16);
  }

  function layout() {
    state.baseWidth = containerWidth();
    const w = state.baseWidth * state.zoom;
    pageEls.forEach((el, i) => {
      el.style.width = w + 'px';
      el.style.height = Math.round(w * (sizes[i].h / sizes[i].w)) + 'px';
      clearPage(i);
    });
    rendered.clear();
    rendering.clear();
  }

  function clearPage(i) {
    const el = pageEls[i];
    if (!el) return;
    el.querySelectorAll('canvas, .textLayer').forEach((n) => n.remove());
    if (!el.querySelector('.page-loading')) {
      const ph = document.createElement('div');
      ph.className = 'page-loading';
      ph.textContent = String(i + 1);
      el.appendChild(ph);
    }
  }

  async function renderPage(i) {
    if (state.dead || rendered.has(i) || rendering.has(i)) return;
    const el = pageEls[i];
    if (!el) return;
    rendering.add(i);
    try {
      const page = await doc.getPage(i + 1);
      if (state.dead) return;
      const base = page.getViewport({ scale: 1 });
      const cssW = Math.round(state.baseWidth * state.zoom);
      const scale = cssW / base.width;
      const vp = page.getViewport({ scale });
      const dpr = Math.min(window.devicePixelRatio || 1, DPR_MAX);

      let canvas = el.querySelector('canvas');
      if (!canvas) {
        canvas = document.createElement('canvas');
        el.insertBefore(canvas, el.firstChild);
      }
      canvas.width = Math.floor(vp.width * dpr);
      canvas.height = Math.floor(vp.height * dpr);
      canvas.style.width = cssW + 'px';
      canvas.style.height = Math.round(vp.height) + 'px';
      el.style.height = Math.round(vp.height) + 'px';

      const ctx = canvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({
        canvasContext: ctx,
        viewport: vp,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null,
      }).promise;

      const ph = el.querySelector('.page-loading');
      if (ph) ph.remove();

      // 글자 선택 · 복사용 레이어
      try {
        const layer = document.createElement('div');
        layer.className = 'textLayer';
        layer.style.setProperty('--scale-factor', String(scale));
        el.appendChild(layer);
        const textContent = await page.getTextContent();
        const textLayer = new pdfjsLib.TextLayer({
          textContentSource: textContent,
          container: layer,
          viewport: vp,
        });
        await textLayer.render();
      } catch (e) {
        /* 글자 레이어는 없어도 그린 화면은 그대로 */
      }

      rendered.add(i);
      evict(i);
    } catch (err) {
      if (err && err.name && err.name.indexOf('RenderingCancelled') !== -1) return;
      const el2 = pageEls[i];
      if (el2) el2.innerHTML = '<div class="page-loading">이 쪽을 그리지 못했어요</div>';
    } finally {
      rendering.delete(i);
    }
  }

  function evict(keep) {
    if (rendered.size <= MAX_LIVE) return;
    const list = Array.from(rendered).sort((a, b) => Math.abs(b - keep) - Math.abs(a - keep));
    const drop = list[0];
    if (drop === keep) return;
    clearPage(drop);
    rendered.delete(drop);
  }

  let rafPending = false;
  function scheduleRender() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(() => {
      rafPending = false;
      renderVisible();
      updateCurrent();
    });
  }

  function renderVisible() {
    const vh = window.innerHeight || 800;
    const top = window.scrollY;
    const bottom = top + vh;
    pageEls.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const elTop = r.top + top;
      const elBottom = r.bottom + top;
      if (elBottom > top - vh * 0.7 && elTop < bottom + vh * 0.7) renderPage(i);
    });
  }

  let navLock = 0;
  function lockNav(ms) {
    navLock = Date.now() + (ms || 800);
  }

  function updateCurrent() {
    if (Date.now() < navLock) return;
    // 지금 화면 맨 위에 걸쳐 있는 쪽을 '보고 있는 쪽'으로 센다
    const top = 72;
    let best = state.current;
    let bestD = Infinity;
    pageEls.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      if (r.bottom < top) return;
      const d = Math.abs(r.top - top);
      if (d < bestD) { bestD = d; best = i + 1; }
    });
    if (best !== state.current) {
      state.current = best;
      onPages(best, total);
    }
  }

  function goTo(pageNo) {
    const idx = Math.min(total, Math.max(1, pageNo)) - 1;
    const el = pageEls[idx];
    if (!el) return;
    const y = el.getBoundingClientRect().top + window.scrollY - 66;
    lockNav(850);
    window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    state.current = idx + 1;
    onPages(state.current, total);
    setTimeout(() => { updateCurrent(); }, 900);
  }

  const onScroll = () => scheduleRender();
  const onResize = () => {
    const keep = state.current;
    layout();
    const el = pageEls[keep - 1];
    if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 66));
    scheduleRender();
  };

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', onResize);

  layout();
  onPages(1, total);
  renderPage(0);
  scheduleRender();

  const view = {
    kind: 'pdf',
    label: 'PDF',
    pageCount: total,
    next() { goTo(state.current + 1); },
    prev() { goTo(state.current - 1); },
    zoomIn() { setZoom(state.zoom * 1.25); },
    zoomOut() { setZoom(state.zoom / 1.25); },
    refit() {
      const w = containerWidth();
      if (Math.abs(w - state.baseWidth) < 6) return;
      const keep = state.current;
      layout();
      const el = pageEls[keep - 1];
      if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 66));
      renderPage(keep - 1);
      scheduleRender();
    },
    get zoom() { return state.zoom; },
    get zoomPercent() { return Math.round(state.zoom * 100); },
    get current() { return state.current; },
    async copyText() {
      const parts = [];
      for (let i = 0; i < total; i += 1) {
        try {
          const page = await doc.getPage(i + 1);
          const tc = await page.getTextContent();
          const text = tc.items.map((it) => it.str || '').join(' ').replace(/[ \t]+/g, ' ').trim();
          if (text) parts.push(text);
        } catch (e) { /* 한 쪽 실패는 넘어감 */ }
      }
      return parts.join('\n\n');
    },
    destroy() {
      state.dead = true;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      pageEls.forEach((el) => { el.innerHTML = ''; });
      try { doc.destroy(); } catch (e) { /* 무시 */ }
    },
  };

  function setZoom(z) {
    const next = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
    if (Math.abs(next - state.zoom) < 0.001) return;
    state.zoom = next;
    const keep = state.current;
    lockNav(750);
    layout();
    const el = pageEls[keep - 1];
    if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 66));
    renderPage(keep - 1);
    scheduleRender();
  }

  return view;
}
