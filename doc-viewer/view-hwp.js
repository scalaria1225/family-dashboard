/* 한글 문서(.hwp / .hwpx) 보기 */
import { HwpxReader, hwpToHwpx, detectFormat } from './vendor/hwp-convert.browser.mjs';

const FIT_LIMIT = 0.72;   // 이보다 더 줄여야 하면 표를 가로로 넘겨 보게 한다
const CELL_MIN = 46;      // 칸 최소 폭(px)

const measurer = document.createElement('canvas').getContext('2d');
if (measurer) {
  measurer.font = '400 15px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';
}

function textWidthPx(line) {
  if (!measurer) return line.length * 14;
  return measurer.measureText(line).width;
}

export async function mount({ bytes, file, paper, report, scale = 1 }) {
  const lower = (file.name || '').toLowerCase();
  const fmt = detectFormat(bytes);

  let hwpxBytes = bytes;
  let label = 'HWPX';
  if (fmt === 'hwp' || fmt === 'hwp3' || lower.endsWith('.hwp')) {
    report('한글 파일을 읽는 중…');
    hwpxBytes = await hwpToHwpx(bytes);
    label = 'HWP';
  }

  report('문서를 그리는 중…');
  const reader = new HwpxReader();
  const buf = hwpxBytes.buffer.byteLength === hwpxBytes.byteLength
    ? hwpxBytes.buffer
    : hwpxBytes.buffer.slice(hwpxBytes.byteOffset, hwpxBytes.byteOffset + hwpxBytes.byteLength);
  await reader.loadFromArrayBuffer(buf);
  const html = await reader.extractHtml({
    embedImages: true,
    renderStyles: true,
    renderTables: true,
    tableHeaderFirstRow: false,
  });

  if (!html || !html.trim()) {
    throw new Error('문서 안에서 보여 줄 내용을 찾지 못했어요. 빈 문서이거나 그림만 있는 문서일 수 있어요.');
  }

  paper.innerHTML = html;
  tidy(paper);
  paper.hidden = false;

  const view = {
    kind: 'hwp',
    label,
    wideTable: false,
    setScale(k) { applyScale(paper, k); },
    copyText() { return (paper.innerText || '').replace(/\n{3,}/g, '\n\n').trim(); },
    destroy() { paper.innerHTML = ''; },
  };
  view.setScale(scale);
  return view;
}

function tidy(paper) {
  // 1) 글자 크기를 기억해 두었다가 확대/축소에 다시 쓴다
  paper.querySelectorAll('[style*="font-size"]').forEach((el) => {
    const v = parseFloat(el.style.fontSize);
    if (!isFinite(v)) return;
    el.dataset.fs = String(v);
    el.dataset.fsu = el.style.fontSize.replace(/[0-9.]+/, '') || 'pt';
  });

  // 2) 표: 칸이 둘 이상인 표에만 테두리, 칸 폭은 글자 양에 맞춰
  paper.querySelectorAll('table').forEach((table) => {
    const rows = Array.prototype.slice.call(table.rows);
    let maxCells = 0;
    rows.forEach((row) => { maxCells = Math.max(maxCells, row.cells.length); });
    if (maxCells < 2) return;
    table.classList.add('grid');
    planColumns(table, rows);
    if (!table.parentElement.closest('td, th')) {
      const wrap = document.createElement('div');
      wrap.className = 'tbl-scroll';
      table.parentNode.insertBefore(wrap, table);
      wrap.appendChild(table);
    }
  });

  // 3) 링크는 새 창에서
  paper.querySelectorAll('a[href]').forEach((a) => {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  });

  // 4) 끝에 딸린 빈 줄 정리
  const isEmptyBlock = (el) => {
    if (!el || !/^(P|DIV)$/.test(el.tagName)) return false;
    if (el.querySelector('img, table')) return false;
    return (el.textContent || '').replace(/[\s\u00a0]/g, '') === '';
  };
  let last = paper.lastElementChild;
  while (last && isEmptyBlock(last)) {
    const prev = last.previousElementSibling;
    last.remove();
    last = prev;
  }

  // 5) 그림은 화면에 들어올 때 그리게
  paper.querySelectorAll('img').forEach((img) => {
    img.loading = 'lazy';
    img.decoding = 'async';
  });
}

/* 칸마다 열 번호와 '글자에 맞는 기본 폭'을 정해 둔다 (글자 크기 1배 기준) */
function planColumns(table, rows) {
  let colCount = 0;
  rows.forEach((row) => {
    let col = 0;
    for (let i = 0; i < row.cells.length; i += 1) {
      const cell = row.cells[i];
      cell.dataset.col = String(col);
      col += Math.max(1, cell.colSpan || 1);
    }
    colCount = Math.max(colCount, col);
  });

  const desired = new Array(colCount).fill(58);
  rows.forEach((row) => {
    for (let i = 0; i < row.cells.length; i += 1) {
      const cell = row.cells[i];
      const start = parseInt(cell.dataset.col, 10) || 0;
      const span = Math.max(1, cell.colSpan || 1);
      let longest = 0;
      (cell.textContent || '').split('\n').forEach((line) => {
        const t = line.trim();
        if (!t) return;
        longest = Math.max(longest, textWidthPx(t.length > 46 ? t.slice(0, 46) + '…' : t));
      });
      const want = Math.min(Math.max(longest + 20, 58), 250) / span;
      for (let k = 0; k < span && start + k < colCount; k += 1) {
        desired[start + k] = Math.max(desired[start + k], want);
      }
    }
  });

  rows.forEach((row) => {
    for (let i = 0; i < row.cells.length; i += 1) {
      const cell = row.cells[i];
      const idx = parseInt(cell.dataset.col, 10) || 0;
      cell.dataset.mw = String(Math.round(desired[idx]));
    }
  });
}

/* 글자 배율과 화면 폭에 맞춰 칸 폭을 다시 적용한다 */
function applyScale(paper, k) {
  paper.querySelectorAll('[data-fs]').forEach((el) => {
    const base = parseFloat(el.dataset.fs);
    if (!isFinite(base)) return;
    el.style.fontSize = (base * k).toFixed(2) + (el.dataset.fsu || 'pt');
  });
  paper.style.fontSize = (15 * k).toFixed(2) + 'px';
  layoutTables(paper, k);
}

function layoutTables(paper, k) {
  paper.querySelectorAll('table.grid').forEach((table) => {
    const rows = Array.prototype.slice.call(table.rows);
    const topLevel = !table.parentElement.closest('td, th');
    const desired = [];
    rows.forEach((row) => {
      for (let i = 0; i < row.cells.length; i += 1) {
        const cell = row.cells[i];
        const idx = parseInt(cell.dataset.col, 10) || 0;
        const base = parseFloat(cell.dataset.mw) || 58;
        if (!isFinite(desired[idx]) || base > desired[idx]) desired[idx] = base;
      }
    });

    let factor = 1;
    if (topLevel) {
      const total = desired.reduce((a, b) => a + (isFinite(b) ? b : 58), 0) * k;
      const container = table.parentElement.clientWidth || 0;
      if (container && total > container) {
        const f = container / total;
        if (f >= FIT_LIMIT) factor = f;
      }
    }

    rows.forEach((row) => {
      for (let i = 0; i < row.cells.length; i += 1) {
        const cell = row.cells[i];
        const idx = parseInt(cell.dataset.col, 10) || 0;
        const base = parseFloat(cell.dataset.mw) || 58;
        cell.style.minWidth = Math.max(CELL_MIN, Math.round(base * k * factor)) + 'px';
      }
    });
  });
}

export function hasWideTable(paper) {
  let wide = false;
  paper.querySelectorAll('.tbl-scroll').forEach((wrap) => {
    const t = wrap.firstElementChild;
    if (t && t.scrollWidth - wrap.clientWidth > 4) wide = true;
  });
  return wide;
}
