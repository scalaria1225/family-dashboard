/* 엑셀 문서(.xlsx / .xls / .csv) 보기 — SheetJS를 필요할 때만 불러옵니다 */

const MAX_ROWS = 1500;   // 한 시트에 이만큼만 그린다 (휴대폰이 버벅이지 않게)
const FIT_LIMIT = 0.66;  // 이보다 더 줄여야 하면 표를 가로로 넘겨 보게 한다
const CELL_MIN = 46;
const CELL_MAX = 190;

let xlsxPromise = null;
function loadXlsx() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!xlsxPromise) {
    xlsxPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = './vendor/xlsx.full.min.js';
      s.onload = () => resolve(window.XLSX);
      s.onerror = () => reject(new Error('엑셀 기능을 불러오지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.'));
      document.head.appendChild(s);
    });
  }
  return xlsxPromise;
}

function decodeText(bytes) {
  if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
    return new TextDecoder('utf-8').decode(bytes.subarray(3));
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch (e) {
    try {
      return new TextDecoder('euc-kr').decode(bytes);
    } catch (e2) {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

function limitRange(XLSX, ws) {
  const ref = ws['!ref'];
  if (!ref) return ws;
  const r = XLSX.utils.decode_range(ref);
  const rowCount = r.e.r - r.s.r + 1;
  if (rowCount <= MAX_ROWS) return ws;
  const copy = Object.assign({}, ws);
  copy['!ref'] = XLSX.utils.encode_range({ s: r.s, e: { r: r.s.r + MAX_ROWS - 1, c: r.e.c } });
  if (ws['!merges']) {
    copy['!merges'] = ws['!merges'].filter((m) => m.e.r <= r.s.r + MAX_ROWS - 1);
  }
  copy.__truncated = rowCount;
  return copy;
}

function rowIsEmpty(tr) {
  if (!tr) return false;
  if ((tr.textContent || '').trim() !== '') return false;
  for (let i = 0; i < tr.cells.length; i += 1) {
    const c = tr.cells[i];
    if ((c.colSpan || 1) > 1 || (c.rowSpan || 1) > 1) return false;
  }
  return true;
}

function trimEmptyRows(table) {
  while (table.rows.length > 1 && rowIsEmpty(table.rows[0])) table.deleteRow(0);
  let last = table.rows.length - 1;
  while (last > 0 && rowIsEmpty(table.rows[last])) {
    table.deleteRow(last);
    last -= 1;
  }
}

/* 앞쪽 몇 줄 안에서 '여러 칸이 채워진 짧은 글' 줄을 머리글로 고른다 (제목 줄을 머리글로 쓰지 않게) */
function findHeaderRow(table) {
  const limit = Math.min(table.rows.length, 6);
  for (let i = 0; i < limit; i += 1) {
    const tr = table.rows[i];
    if (tr.cells.length < 2) continue;
    let filled = 0;
    let ok = true;
    for (let j = 0; j < tr.cells.length; j += 1) {
      const txt = (tr.cells[j].textContent || '').trim();
      if (txt.length > 24) { ok = false; break; }
      if (txt) filled += 1;
    }
    if (ok && filled >= 2) return tr;
  }
  return null;
}

const measurer = document.createElement('canvas').getContext('2d');
if (measurer) measurer.font = '400 15px -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

function measure(text) {
  if (!measurer) return text.length * 14;
  return measurer.measureText(text).width;
}

/* 칸 내용에 맞춰 열 폭을 잡고, 화면에 거의 들어가면 조금 줄여서 넘기지 않아도 되게 한다 */
function layoutColumns(table, holderWidth, scale) {
  const rows = Array.prototype.slice.call(table.rows);
  const cols = [];
  rows.forEach((row) => {
    let col = 0;
    for (let i = 0; i < row.cells.length; i += 1) {
      const cell = row.cells[i];
      cell.dataset.col = String(col);
      const span = Math.max(1, cell.colSpan || 1);
      let longest = 0;
      (cell.textContent || '').split('\n').forEach((line) => {
        const t = line.trim();
        if (!t) return;
        longest = Math.max(longest, measure(t.length > 40 ? t.slice(0, 40) + '…' : t));
      });
      const want = Math.min(Math.max((longest + 18) / span, 56), CELL_MAX / span);
      for (let k = 0; k < span; k += 1) {
        const idx = col + k;
        cols[idx] = Math.max(cols[idx] || 56, want);
      }
      col += span;
    }
  });

  const total = cols.reduce((a, b) => a + (b || 56), 0) * scale;
  let factor = 1;
  if (holderWidth && total > holderWidth) {
    const f = holderWidth / total;
    if (f >= FIT_LIMIT) factor = f;
  }

  const widths = cols.map((c) => Math.max(CELL_MIN, Math.round((c || 56) * scale * factor)));
  const sum = widths.reduce((a, b) => a + b, 0);

  const oldGroup = table.querySelector('colgroup');
  if (oldGroup) oldGroup.remove();
  const group = document.createElement('colgroup');
  widths.forEach((w) => {
    const col = document.createElement('col');
    col.style.width = w + 'px';
    group.appendChild(col);
  });
  table.insertBefore(group, table.firstChild);
  table.style.tableLayout = 'fixed';
  table.style.width = Math.max(holderWidth || 0, sum) + 'px';

  rows.forEach((row) => {
    for (let i = 0; i < row.cells.length; i += 1) row.cells[i].style.minWidth = '';
  });
}

export async function mount({ bytes, file, body, tabs, scroll, report, scale = 1 }) {
  report('엑셀 파일을 읽는 중…');
  const XLSX = await loadXlsx();

  const ext = ((file.name || '').split('.').pop() || '').toLowerCase();
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4B;
  const isOle = bytes[0] === 0xD0 && bytes[1] === 0xCF;

  let wb;
  if (ext === 'csv' || ext === 'txt' || (!isZip && !isOle)) {
    wb = XLSX.read(decodeText(bytes), { type: 'string', cellDates: true, cellNF: true, raw: false });
  } else {
    wb = XLSX.read(bytes, { type: 'array', cellDates: true, cellNF: true });
  }

  const names = wb.SheetNames || [];
  if (!names.length) throw new Error('시트를 찾지 못했어요. 빈 파일일 수 있어요.');

  let active = names[0];
  const state = { scale };

  function measureWidth() {
    const w = scroll.clientWidth || 0;
    const vw = window.innerWidth || document.documentElement.clientWidth || 360;
    return (w > 240 ? w : vw) - 2;
  }
  const numFmt = new Intl.NumberFormat('ko-KR');

  function renderSheet(name) {
    active = name;
    const ws = wb.Sheets[name];
    const shown = limitRange(XLSX, ws);
    const html = XLSX.utils.sheet_to_html(shown, { id: 'sheet-table' });
    body.innerHTML = '';

    const holder = document.createElement('div');
    holder.innerHTML = html;
    const table = holder.querySelector('table');
    if (!table) {
      body.innerHTML = '<p class="sheet-note">이 시트에는 보여 줄 내용이 없어요.</p>';
      return;
    }
    table.classList.add('sheet-table');

    trimEmptyRows(table);

    // 숫자는 오른쪽 정렬
    table.querySelectorAll('td, th').forEach((cell) => {
      if (cell.dataset && cell.dataset.t === 'n') cell.classList.add('num');
    });

    // 머리글 줄로 보이는 줄은 굵게·옅은 배경으로만 표시한다 (순서를 바꾸지 않는다)
    const headerRow = findHeaderRow(table);
    if (headerRow) {
      Array.prototype.slice.call(headerRow.cells).forEach((cell) => cell.classList.add('hd'));
    }

    body.appendChild(table);

    if (shown.__truncated) {
      const note = document.createElement('p');
      note.className = 'sheet-note';
      note.textContent = `전체 ${numFmt.format(shown.__truncated)}행 중 앞 ${numFmt.format(MAX_ROWS)}행까지 보여 드려요.`;
      body.appendChild(note);
    }

    layoutColumns(table, measureWidth(), state.scale);
    scroll.scrollTop = 0;
    scroll.scrollLeft = 0;
    Array.prototype.forEach.call(tabs.querySelectorAll('.sheet-tab'), (b) => {
      b.classList.toggle('active', b.dataset.name === name);
    });
  }

  function buildTabs() {
    tabs.innerHTML = '';
    names.forEach((name) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sheet-tab';
      b.dataset.name = name;
      b.textContent = name;
      b.addEventListener('click', () => {
        if (name === active) return;
        renderSheet(name);
      });
      tabs.appendChild(b);
    });
    tabs.hidden = names.length < 2;
  }

  buildTabs();
  renderSheet(names[0]);

  const view = {
    kind: 'sheet',
    label: ext === 'csv' ? 'CSV' : (ext === 'xls' ? 'XLS' : 'XLSX'),
    sheetCount: names.length,
    setScale(k) {
      state.scale = k;
      body.style.fontSize = (15 * k).toFixed(2) + 'px';
      const table = body.querySelector('table.sheet-table');
      if (table) layoutColumns(table, measureWidth(), k);
    },
    copyText() {
      const ws = wb.Sheets[active];
      return XLSX.utils.sheet_to_csv(ws, { FS: '\t', blankrows: false }).trim();
    },
    destroy() {
      body.innerHTML = '';
      tabs.innerHTML = '';
      wb = null;
    },
  };
  view.setScale(scale);
  return view;
}
