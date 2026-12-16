/* Our Little Library — pop-up book artwork
   Planes are drawn 1:1 with their 3D surfaces so the folds line up to the pixel.
   wall : 620 x 400   (left wall  x 0 = open front edge -> 620 = spine ;
                        right wall x 0 = spine -> 620 = open front edge)
   floor: 620 x 620   (x runs along the right wall, y along the left wall ;
                        top-left corner = the spine, bottom-right = the room's front corner)
*/
(function () {
  const INK = '#2b3a8f';
  const PAL = ['#c9d8ef', '#f2d9a0', '#e9bfae', '#c8dfc4', '#d9cfe9', '#f0c9c2', '#bcd3e8', '#e6d3a8', '#dfe9c9', '#f6d3b0'];
  const f = (n) => Math.round(n * 10) / 10;

  function rnd(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
  }

  /* ---------- tiny helpers ---------- */
  function ink(x1, y1, x2, y2, amp = 1.1, w = 2, op = 1) {
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    return `<path d="M${f(x1)} ${f(y1)} Q${f(mx + nx * amp)} ${f(my + ny * amp)} ${f(x2)} ${f(y2)}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-opacity="${op}" stroke-linecap="round"/>`;
  }
  // soft round shadow without filters (concentric ellipses)
  function softEllipse(cx, cy, rx, ry, col = '#6d5836', k = 1, rot = 0) {
    let s = '';
    const steps = [[1, .032], [.86, .036], [.7, .038], [.54, .038], [.38, .036], [.22, .032]];
    for (const [sc, a] of steps) {
      s += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx * sc)}" ry="${f(ry * sc)}" fill="${col}" opacity="${(a * k).toFixed(3)}"${rot ? ` transform="rotate(${rot} ${f(cx)} ${f(cy)})"` : ''}/>`;
    }
    return s;
  }

  /* ---------- books & shelves ---------- */
  function bookRow(x0, y0, width, h, seed, cols) {
    const r = rnd(seed);
    const pal = cols || PAL;
    let out = '', x = x0 + 2;
    while (x < x0 + width - 5) {
      const bw = 7 + r() * 10;
      if (x + bw > x0 + width - 3) break;
      const bh = h * (0.7 + r() * 0.28);
      const col = pal[(r() * pal.length) | 0];
      const tilt = r() < 0.1 ? (r() < 0.5 ? -1 : 1) * (4 + r() * 4) : 0;
      const rot = tilt ? ` transform="rotate(${f(tilt)} ${f(x + bw / 2)} ${f(y0 + h)})"` : '';
      out += `<rect x="${f(x)}" y="${f(y0 + h - bh)}" width="${f(bw)}" height="${f(bh)}" rx="1.4" fill="${col}" stroke="${INK}" stroke-width="1.6" stroke-opacity=".78"${rot}/>`;
      out += `<line x1="${f(x + bw * 0.42)}" y1="${f(y0 + h - bh + 7)}" x2="${f(x + bw * 0.42)}" y2="${f(y0 + h - 7)}" stroke="${INK}" stroke-width="1" stroke-opacity=".3"${rot}/>`;
      x += bw + 1.6 + r() * 2.4;
    }
    return out;
  }

  function bookCase(x, y, w, h, rows, seed, o = {}) {
    const wood = o.wood || '#eccfa4';
    let out = `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="2" fill="#fbf2dd"/>`;
    const padT = 10, padB = 12, gap = (h - padT - padB) / rows;
    for (let i = 0; i < rows; i++) {
      const sy = y + padT + gap * (i + 1) - 8;
      out += bookRow(x + 11, sy - (gap - 10), w - 22, gap - 12, seed + i * 37, o.cols);
    }
    out += `<path d="M${f(x)} ${f(y)} h${f(w)} v${f(h)} h${f(-w)} z" fill="none" stroke="${INK}" stroke-width="2.6" stroke-opacity=".92" stroke-linejoin="round"/>`;
    for (let i = 1; i <= rows; i++) {
      const sy = y + padT + gap * i;
      out += `<rect x="${f(x + 2)}" y="${f(sy - 7)}" width="${f(w - 4)}" height="8" fill="${wood}" stroke="${INK}" stroke-width="1.6" stroke-opacity=".8"/>`;
    }
    out += `<rect x="${f(x + 2)}" y="${f(y + 2)}" width="${f(w - 4)}" height="7" fill="${wood}" stroke="${INK}" stroke-width="1.5" stroke-opacity=".7"/>`;
    return out;
  }

  // tall case with a softly arched crown (antique breakfront)
  function archedCase(x, y, w, h, rows, seed, o = {}) {
    const body = y + 20, bodyH = h - 20;
    let out = `<rect x="${f(x)}" y="${f(body)}" width="${f(w)}" height="${f(bodyH)}" fill="#fbf2dd" stroke="none"/>`;
    const padT = 12, padB = 14, gap = (bodyH - padT - padB) / rows;
    for (let i = 0; i < rows; i++) {
      const sy = body + padT + gap * (i + 1) - 8;
      out += bookRow(x + 12, sy - (gap - 10), w - 24, gap - 12, seed + i * 41, o.cols);
    }
    for (let i = 1; i <= rows; i++) {
      const sy = body + padT + gap * i;
      out += `<rect x="${f(x + 3)}" y="${f(sy - 7)}" width="${f(w - 6)}" height="8" fill="#e2c69a" stroke="${INK}" stroke-width="1.6" stroke-opacity=".8"/>`;
    }
    out += `<rect x="${f(x)}" y="${f(body)}" width="${f(w)}" height="${f(bodyH)}" fill="none" stroke="${INK}" stroke-width="2.8" stroke-opacity=".94"/>`;
    // crown
    out += `<path d="M${f(x - 8)} ${f(body + 4)} V${f(y + 16)} Q${f(x - 8)} ${f(y)} ${f(x + 10)} ${f(y)} H${f(x + w - 10)} Q${f(x + w + 8)} ${f(y)} ${f(x + w + 8)} ${f(y + 16)} V${f(body + 4)} z" fill="#e2c69a" stroke="${INK}" stroke-width="2.6" stroke-opacity=".92" stroke-linejoin="round"/>`;
    out += `<path d="M${f(x + 6)} ${f(y + 20)} H${f(x + w - 6)}" stroke="${INK}" stroke-width="1.4" stroke-opacity=".4"/>`;
    // base
    out += `<rect x="${f(x - 8)}" y="${f(y + h - 14)}" width="${f(w + 16)}" height="14" fill="#e2c69a" stroke="${INK}" stroke-width="2.2" stroke-opacity=".9"/>`;
    return out;
  }

  function frame(x, y, w, h, inner, tilt = 0) {
    const rot = tilt ? ` transform="rotate(${tilt} ${f(x + w / 2)} ${f(y + h / 2)})"` : '';
    return `<g${rot}>` +
      `<rect x="${f(x + 2)}" y="${f(y + 3)}" width="${f(w)}" height="${f(h)}" rx="4" fill="#d9cfae" opacity=".35"/>` +
      `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="4" fill="#fffdf4" stroke="${INK}" stroke-width="2.4" stroke-opacity=".85"/>` +
      `<rect x="${f(x + 7)}" y="${f(y + 7)}" width="${f(w - 14)}" height="${f(h - 14)}" rx="2" fill="none" stroke="${INK}" stroke-width="1.1" stroke-opacity=".3"/>` +
      `<g transform="translate(${f(x + w / 2)} ${f(y + h / 2)})">${inner}</g></g>`;
  }

  function plant(x, y, s = 1, pot = '#e0b48c') {
    let out = `<path d="M${f(x - 12 * s)} ${f(y - 20 * s)} h${f(24 * s)} l${f(-3.5 * s)} ${f(20 * s)} h${f(-17 * s)} z" fill="${pot}" stroke="${INK}" stroke-width="2.2" stroke-opacity=".88" stroke-linejoin="round"/>`;
    out += `<path d="M${f(x - 6 * s)} ${f(y - 20 * s)} C${f(x - 10 * s)} ${f(y - 40 * s)} ${f(x - 24 * s)} ${f(y - 44 * s)} ${f(x - 26 * s)} ${f(y - 58 * s)}" fill="none" stroke="${INK}" stroke-width="2" stroke-opacity=".8"/>`;
    out += `<path d="M${f(x + 4 * s)} ${f(y - 20 * s)} C${f(x + 8 * s)} ${f(y - 42 * s)} ${f(x + 22 * s)} ${f(y - 46 * s)} ${f(x + 24 * s)} ${f(y - 62 * s)}" fill="none" stroke="${INK}" stroke-width="2" stroke-opacity=".8"/>`;
    out += `<path d="M${f(x - 26 * s)} ${f(y - 58 * s)} c${f(-11 * s)} ${f(-9 * s)} ${f(-3 * s)} ${f(-21 * s)} ${f(7 * s)} ${f(-13 * s)} c${f(3 * s)} ${f(4 * s)} ${f(1 * s)} ${f(10 * s)} ${f(-3 * s)} ${f(12 * s)} z" fill="#cfe0c0" stroke="${INK}" stroke-width="1.9" stroke-opacity=".85"/>`;
    out += `<path d="M${f(x + 24 * s)} ${f(y - 62 * s)} c${f(11 * s)} ${f(-10 * s)} ${f(21 * s)} ${f(-1 * s)} ${f(10 * s)} ${f(11 * s)} c${f(-4 * s)} ${f(4 * s)} ${f(-10 * s)} ${f(2 * s)} ${f(-12 * s)} ${f(-3 * s)} z" fill="#cfe0c0" stroke="${INK}" stroke-width="1.9" stroke-opacity=".85"/>`;
    out += `<path d="M${f(x - 2 * s)} ${f(y - 22 * s)} c${f(-17 * s)} ${f(-2 * s)} ${f(-19 * s)} ${f(-18 * s)} ${f(-4 * s)} ${f(-21 * s)} c${f(10 * s)} ${f(-2 * s)} ${f(10 * s)} ${f(12 * s)} ${f(3 * s)} ${f(12 * s)} z" fill="#dbe8cb" stroke="${INK}" stroke-width="1.8" stroke-opacity=".8"/>`;
    return out;
  }

  const glowGrad = (id, col = '#fff3c2', op = '.9') =>
    `<radialGradient id="${id}" cx="50%" cy="50%" r="50%">
       <stop offset="0%" stop-color="#fffdf1" stop-opacity="${op}"/>
       <stop offset="38%" stop-color="${col}" stop-opacity=".55"/>
       <stop offset="72%" stop-color="${col}" stop-opacity=".18"/>
       <stop offset="100%" stop-color="${col}" stop-opacity="0"/>
     </radialGradient>`;

  /* =========================================================
     COVER
     ========================================================= */
  function coverArt() {
    const W = 580, H = 470, cx = W / 2;
    let s = '';
    s += `<rect width="${W}" height="${H}" fill="#fdf8ea"/>`;
    s += `<defs>${glowGrad('cvglow', '#ffe9a8', '.75')}</defs>`;
    s += `<ellipse cx="${cx}" cy="168" rx="150" ry="120" fill="url(#cvglow)"/>`;
    s += `<rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" fill="none" stroke="${INK}" stroke-width="3" stroke-opacity=".85"/>`;
    s += `<rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="none" stroke="${INK}" stroke-width="1.3" stroke-opacity=".4"/>`;
    s += `<path d="M46 15 V${H - 15}" stroke="${INK}" stroke-width="1.6" stroke-opacity=".45"/>`;
    for (let i = 0; i < 5; i++) s += `<path d="M18 ${44 + i * 26} h12" stroke="${INK}" stroke-width="2.4" stroke-opacity=".45" stroke-linecap="round"/>`;
    s += `<text x="26" y="${H - 34}" font-family="Caveat, serif" font-size="19" fill="${INK}" fill-opacity=".55" transform="rotate(-90 26 ${H - 34})">pop-up book</text>`;

    // scene: arched shelf + open book + lamp
    s += `<g transform="translate(${cx - 172} 72) scale(1.14)">
      <path d="M26 176 V92 A66 66 0 0 1 158 92 V176 Z" fill="#f8eed8" stroke="${INK}" stroke-width="2.6" stroke-opacity=".9" stroke-linejoin="round"/>
      <path d="M40 176 V94 A52 52 0 0 1 144 94 V176" fill="none" stroke="${INK}" stroke-width="1.4" stroke-opacity=".4"/>
      <path d="M26 120 H158 M26 150 H158" stroke="${INK}" stroke-width="1.8" stroke-opacity=".5"/>
      ${bookRow(32, 96, 120, 22, 11)}
      ${bookRow(32, 124, 120, 24, 23)}
      ${bookRow(32, 152, 120, 22, 41)}
      <path d="M64 196 c14 -10 30 -10 42 0 c12 -10 28 -10 42 0 l0 18 c-14 -8 -28 -8 -42 2 c-14 -10 -28 -10 -42 -2 z" fill="#fffdf5" stroke="${INK}" stroke-width="2.4" stroke-opacity=".92" stroke-linejoin="round"/>
      <path d="M106 197 v19" stroke="${INK}" stroke-width="1.5" stroke-opacity=".6"/>
      <!-- lamp on the right -->
      <g transform="translate(196 44)">
        <ellipse cx="26" cy="128" rx="26" ry="7" fill="#4553b5" stroke="${INK}" stroke-width="2.2" stroke-opacity=".92"/>
        <path d="M24 124 V40" stroke="#e9873c" stroke-width="6" stroke-linecap="round"/>
        <path d="M24 124 V40" stroke="${INK}" stroke-width="1.1" stroke-opacity=".35"/>
        <path d="M-4 40 h56 l14 42 h-84 z" fill="#fffaf0" stroke="${INK}" stroke-width="2.4" stroke-opacity=".92" stroke-linejoin="round"/>
        <path d="M-4 82 q8.4 8 16.8 0 q8.4 8 16.8 0 q8.4 8 16.8 0 q8.4 8 16.8 0 q8.4 8 16.8 0" fill="#fffaf0" stroke="${INK}" stroke-width="2" stroke-opacity=".9"/>
        <circle cx="24" cy="60" r="16" fill="#fff6cf" opacity=".9"/>
      </g>
      <path d="M214 112 a13 13 0 1 0 9 22 a15 15 0 0 1 -9 -22 z" fill="#f7e6a8" stroke="${INK}" stroke-width="1.8" stroke-opacity=".8"/>
      <g stroke="${INK}" stroke-width="1.7" stroke-opacity=".6" fill="none" stroke-linecap="round">
        <path d="M22 40 l0 9 M17.5 44.5 l9 0"/><path d="M214 0 l0 7 M210.5 3.5 l7 0"/>
      </g>
    </g>`;
    s += `<text x="${cx}" y="356" text-anchor="middle" font-family="Caveat, serif" font-size="66" font-weight="700" fill="${INK}">Our Little Library</text>`;
    s += `<text x="${cx}" y="390" text-anchor="middle" font-family="'Apple SD Gothic Neo', system-ui, sans-serif" font-size="15" fill="${INK}" fill-opacity=".6" letter-spacing="7">우리 집 작은 도서관</text>`;
    s += `<g opacity=".8"><path d="M${cx - 96} 428 h56 M${cx + 40} 428 h56" stroke="${INK}" stroke-width="1.8" stroke-opacity=".45" stroke-linecap="round"/>
      <text x="${cx}" y="436" text-anchor="middle" font-family="Caveat, serif" font-size="28" font-weight="600" fill="${INK}" fill-opacity=".7">tap to open</text></g>`;
    return `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">${s}</svg>`;
  }

  /* =========================================================
     ROOM 1 — YEHYUN : shelves round the walls, yellow sofa, stand lamp
     ========================================================= */
  function yehyunWallL() {
    return `<defs>${glowGrad('yg1')}</defs>
      <rect width="620" height="400" fill="#f9f2e0"/>
      <rect width="620" height="400" fill="#ffeec0" opacity=".18"/>
      ${bookCase(46, 96, 216, 296, 4, 101)}
      ${frame(306, 78, 96, 74, `<circle r="12" fill="#f7dfa0" stroke="${INK}" stroke-width="2" stroke-opacity=".85"/><path d="M-16 24 q16 -12 32 0" fill="none" stroke="${INK}" stroke-width="1.6" stroke-opacity=".5"/>`, -1.5)}
      ${frame(420, 106, 70, 88, `<path d="M-12 -16 q10 8 0 18 q-10 -10 0 -18 z" fill="#cfe0c0" stroke="${INK}" stroke-width="1.7" stroke-opacity=".75"/><path d="M0 28 v-26" stroke="${INK}" stroke-width="1.5" stroke-opacity=".45"/>`, 2)}
      ${plant(556, 386, 1.15)}
      <ellipse cx="292" cy="300" rx="150" ry="130" fill="url(#yg1)" opacity=".6"/>
      ${ink(0, 394, 620, 394, .7, 2.4, .5)}
      ${ink(0, 385, 620, 385, .5, 1.2, .26)}
      <path d="M0 0 H620" stroke="${INK}" stroke-width="2.4" stroke-opacity=".55"/>
      <path d="M0 0 V400" stroke="${INK}" stroke-width="2.2" stroke-opacity=".4"/>`;
  }

  function yehyunWallR() {
    return `<defs>${glowGrad('yg2')}</defs>
      <rect width="620" height="400" fill="#f8f1de"/>
      <rect width="620" height="400" fill="#ffeec0" opacity=".12"/>
      ${bookCase(30, 224, 300, 172, 2, 205)}
      ${bookCase(372, 110, 140, 286, 4, 307)}
      ${frame(534, 96, 76, 60, `<circle r="9" fill="#f7dfa0" stroke="${INK}" stroke-width="1.9" stroke-opacity=".85"/><path d="M-16 18 q16 -12 32 0" fill="none" stroke="${INK}" stroke-width="1.6" stroke-opacity=".5"/>`, 2)}
      ${plant(540, 384, .8, '#dcb0a0')}
      <ellipse cx="290" cy="260" rx="120" ry="110" fill="url(#yg2)" opacity=".28"/>
      ${ink(0, 394, 620, 394, .7, 2.4, .5)}
      ${ink(0, 385, 620, 385, .5, 1.2, .26)}
      <path d="M0 0 H620" stroke="${INK}" stroke-width="2.4" stroke-opacity=".55"/>
      <path d="M620 0 V400" stroke="${INK}" stroke-width="2.2" stroke-opacity=".4"/>`;
  }

  function yehyunFloor() {
    let planks = '';
    for (let i = 1; i < 11; i++) planks += `<path d="M0 ${i * 56} H620" stroke="${INK}" stroke-width="1.2" stroke-opacity=".18"/>`;
    // staggered board ends
    const r = rnd(31);
    for (let row = 0; row < 10; row++) {
      for (let k = 0; k < 3; k++) {
        const x = 40 + r() * 520;
        planks += `<path d="M${f(x)} ${row * 56} V${(row + 1) * 56}" stroke="${INK}" stroke-width="1.2" stroke-opacity=".13"/>`;
      }
    }
    return `<defs>
      <radialGradient id="yfloor" cx="46%" cy="44%" r="64%"><stop offset="0%" stop-color="#fbf0d8"/><stop offset="100%" stop-color="#e8d3aa"/></radialGradient>
      ${glowGrad('ypool', '#ffe9a3', '.8')}
    </defs>
    <rect width="620" height="620" fill="url(#yfloor)"/>
    ${planks}
    <g transform="translate(322 318)">
      <circle r="208" fill="#f6d5b6" opacity=".45"/>
      <circle r="196" fill="#fbe7ca" stroke="${INK}" stroke-width="2.2" stroke-opacity=".5"/>
      <circle r="150" fill="#f7dcc3" stroke="${INK}" stroke-width="1.8" stroke-opacity=".35" stroke-dasharray="7 8"/>
      <circle r="100" fill="#f5e0c9" stroke="${INK}" stroke-width="1.6" stroke-opacity=".25"/>
      <circle r="48" fill="#fae9d1" stroke="${INK}" stroke-width="1.6" stroke-opacity=".22"/>
    </g>
    <ellipse cx="112" cy="306" rx="150" ry="118" fill="url(#ypool)" opacity=".7" transform="rotate(-45 112 306)"/>
    ${softEllipse(300, 286, 140, 50, '#6d5836', 1.05, -45)}
    ${softEllipse(100, 330, 46, 20, '#6d5836', 1.1, -45)}`;
  }

  function lampArt() {
    return `<svg viewBox="0 0 140 280" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <defs><radialGradient id="bulbG" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fffdf0" stop-opacity=".95"/><stop offset="55%" stop-color="#ffe9a0" stop-opacity=".8"/><stop offset="100%" stop-color="#ffdf8a" stop-opacity="0"/></radialGradient></defs>
      <ellipse cx="70" cy="252" rx="42" ry="24" fill="url(#bulbG)" opacity=".55"/>
      <ellipse cx="70" cy="264" rx="34" ry="9" fill="#4553b5" stroke="${INK}" stroke-width="2.2" stroke-opacity=".9"/>
      <ellipse cx="70" cy="261" rx="34" ry="8" fill="none" stroke="${INK}" stroke-width="1" stroke-opacity=".3"/>
      <path d="M66 262 V92" stroke="#e9873c" stroke-width="6" stroke-linecap="round"/>
      <path d="M66 262 V92" stroke="${INK}" stroke-width="1.2" stroke-opacity=".3"/>
      <circle cx="70" cy="82" r="26" fill="url(#bulbG)"/>
      <path d="M28 20 h84 l18 62 q-10 9 -20 0 q-10 9 -20 0 q-10 9 -20 0 q-10 9 -20 0 q-10 9 -20 0 z" fill="#fffaf0" stroke="${INK}" stroke-width="2.6" stroke-opacity=".95" stroke-linejoin="round"/>
      <path d="M28 20 h84" stroke="${INK}" stroke-width="1.6" stroke-opacity=".5"/>
      <path d="M44 34 q26 12 52 0" fill="none" stroke="${INK}" stroke-width="1.2" stroke-opacity=".22"/>
      <path d="M100 82 v10" stroke="${INK}" stroke-width="1.5" stroke-opacity=".7"/>
      <path d="M100 92 v16" stroke="${INK}" stroke-width="1" stroke-opacity=".4" stroke-dasharray="2 3"/>
      <circle cx="100" cy="114" r="6" fill="#4553b5" stroke="${INK}" stroke-width="1.8" stroke-opacity=".9"/>
    </svg>`;
  }

  function sofaArt() {
    // 330 x 250 : IKEA-yellow sofa, Yehyun (grade 4) reading
    const Y = '#f7c93c', Y2 = '#e9b32a', Y3 = '#ffdc72', SK = '#f9dfc6', HAIR = '#4a3831';
    return `<svg viewBox="0 0 330 250" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <g stroke="${INK}" stroke-linejoin="round" stroke-linecap="round" fill="none">
        <path d="M56 208 l-8 26 M278 208 l8 26" stroke-width="7" stroke-opacity=".85"/>
        <path d="M56 208 l-8 26" stroke="#c98b52" stroke-width="4"/>
        <path d="M278 208 l8 26" stroke="#c98b52" stroke-width="4"/>
      </g>
      <!-- back -->
      <path d="M34 92 q0 -26 26 -26 h212 q26 0 26 26 v62 h-264 z" fill="${Y}" stroke="${INK}" stroke-width="2.8" stroke-opacity=".95"/>
      <path d="M50 96 q0 -16 18 -16 h86 q14 0 14 14 v52 h-118 z" fill="${Y3}" stroke="${INK}" stroke-width="1.8" stroke-opacity=".45"/>
      <path d="M174 96 q0 -16 18 -16 h72 q18 0 18 16 v50 h-108 z" fill="${Y3}" stroke="${INK}" stroke-width="1.8" stroke-opacity=".45"/>
      <!-- arms -->
      <path d="M22 118 q0 -16 16 -16 h18 v110 h-34 z" fill="${Y}" stroke="${INK}" stroke-width="2.6" stroke-opacity=".95"/>
      <path d="M308 118 q0 -16 -16 -16 h-18 v110 h34 z" fill="${Y}" stroke="${INK}" stroke-width="2.6" stroke-opacity=".95"/>
      <!-- seat -->
      <path d="M56 156 h104 v50 q0 8 -8 8 h-88 q-8 0 -8 -8 z" fill="${Y2}" stroke="${INK}" stroke-width="2.4" stroke-opacity=".9"/>
      <path d="M168 156 h104 v50 q0 8 -8 8 h-88 q-8 0 -8 -8 z" fill="${Y2}" stroke="${INK}" stroke-width="2.4" stroke-opacity=".9"/>
      <path d="M62 164 h92 M174 164 h92" stroke="${INK}" stroke-width="1.3" stroke-opacity=".22"/>
      <path d="M30 108 q-5 36 0 74" stroke="#fff6cf" stroke-width="5" stroke-opacity=".5"/>
      <!-- Yehyun -->
      <g stroke-linejoin="round" stroke-linecap="round">
        <!-- legs -->
        <path d="M228 178 q-2 22 -14 30" fill="none" stroke="#6d84c6" stroke-width="17"/>
        <path d="M252 178 q2 22 12 30" fill="none" stroke="#6d84c6" stroke-width="17"/>
        <path d="M228 178 q-2 22 -14 30" fill="none" stroke="${INK}" stroke-width="1.8" stroke-opacity=".28" transform="translate(0 -8.5)"/>
        <path d="M252 178 q2 22 12 30" fill="none" stroke="${INK}" stroke-width="1.8" stroke-opacity=".28" transform="translate(0 -8.5)"/>
        <ellipse cx="211" cy="212" rx="13" ry="7" fill="#fffdf6" stroke="${INK}" stroke-width="1.9" stroke-opacity=".75"/>
        <ellipse cx="267" cy="212" rx="13" ry="7" fill="#fffdf6" stroke="${INK}" stroke-width="1.9" stroke-opacity=".75"/>
        <!-- torso -->
        <path d="M212 116 q6 -14 28 -14 q22 0 28 14 l6 54 q-34 12 -68 0 z" fill="#f7f2e6" stroke="${INK}" stroke-width="2.5" stroke-opacity=".9"/>
        <path d="M220 128 q20 8 40 0" fill="none" stroke="${INK}" stroke-width="1.1" stroke-opacity=".22"/>
        <!-- neck -->
        <path d="M232 104 q4 8 8 8 q4 0 8 -8" fill="${SK}" stroke="${INK}" stroke-width="1.8" stroke-opacity=".5"/>
        <!-- head -->
        <ellipse cx="240" cy="80" rx="26" ry="27" fill="${SK}" stroke="${INK}" stroke-width="2.5" stroke-opacity=".9"/>
        <path d="M214 82 q-2 -34 26 -34 q28 0 26 34 q-1 6 -5 8 q-3 -18 -21 -18 q-18 0 -21 18 q-4 -2 -5 -8 z" fill="${HAIR}" stroke="${INK}" stroke-width="2.2" stroke-opacity=".85"/>
        <path d="M266 76 q9 4 7 20 q-1 8 -6 10" fill="${HAIR}" stroke="${INK}" stroke-width="2" stroke-opacity=".8"/>
        <!-- face, looking down at the book -->
        <path d="M230 86 q3 4 7 1 M247 87 q3 4 7 1" fill="none" stroke="${INK}" stroke-width="2" stroke-opacity=".75"/>
        <path d="M237 95 q4 4 8 0" fill="none" stroke="${INK}" stroke-width="1.7" stroke-opacity=".7"/>
        <circle cx="227" cy="88" r="2.6" fill="#e9a8a0" opacity=".55"/><circle cx="253" cy="88" r="2.6" fill="#e9a8a0" opacity=".55"/>
        <!-- arms -->
        <path d="M214 132 q-14 12 -14 22" fill="none" stroke="#f7f2e6" stroke-width="14" stroke-linecap="round"/>
        <path d="M214 132 q-14 12 -14 22" fill="none" stroke="${INK}" stroke-width="1.7" stroke-opacity=".3"/>
        <path d="M266 132 q14 12 14 22" fill="none" stroke="#f7f2e6" stroke-width="14" stroke-linecap="round"/>
        <path d="M266 132 q14 12 14 22" fill="none" stroke="${INK}" stroke-width="1.7" stroke-opacity=".3"/>
        <!-- open book -->
        <path d="M186 152 q30 -16 54 0 q-2 26 -27 26 q-25 0 -27 -26 z" fill="#fffdf6" stroke="${INK}" stroke-width="2.4" stroke-opacity=".92"/>
        <path d="M213 152 v26" stroke="${INK}" stroke-width="1.5" stroke-opacity=".55"/>
        <path d="M192 162 q10 -4 17 0 M218 162 q10 -4 17 0" stroke="${INK}" stroke-width="1.2" stroke-opacity=".3" fill="none"/>
        <path d="M186 152 q30 -16 54 0" fill="none" stroke="#e9b0a8" stroke-width="3.4" stroke-opacity=".8"/>
        <circle cx="183" cy="172" r="8" fill="${SK}" stroke="${INK}" stroke-width="1.9" stroke-opacity=".7"/>
        <circle cx="243" cy="172" r="8" fill="${SK}" stroke="${INK}" stroke-width="1.9" stroke-opacity=".7"/>
      </g>
    </svg>`;
  }

  /* =========================================================
     ROOM 2 — YESEO : L-sofa, Yeseo + long-eared rabbit
     ========================================================= */
  function yeseoWallL() {
    let bunting = `<path d="M14 34 q296 26 592 -4" fill="none" stroke="${INK}" stroke-width="1.8" stroke-opacity=".5"/>`;
    for (let i = 0; i < 9; i++) {
      const x = 34 + i * 62, col = ['#f2c0bb', '#f7dfa0', '#cfe4d3'][i % 3];
      const dy = Math.sin(i * 0.7) * 8;
      bunting += `<path d="M${x} ${44 + dy} l24 2 l-12 26 z" fill="${col}" stroke="${INK}" stroke-width="1.8" stroke-opacity=".75" stroke-linejoin="round"/>`;
    }
    return `<defs>
        <linearGradient id="sysky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#d6e5f5"/><stop offset="100%" stop-color="#eef4fb"/></linearGradient>
        ${glowGrad('sg1', '#fff0d8', '.5')}
      </defs>
      <rect width="620" height="400" fill="#f9f1df"/>
      <rect width="620" height="400" fill="#f7dfe9" opacity=".26"/>
      <path d="M430 302 V178 A50 50 0 0 1 530 178 V302 Z" fill="url(#sysky)" stroke="${INK}" stroke-width="2.8" stroke-opacity=".92"/>
      <path d="M480 128 V302 M430 220 H530" stroke="${INK}" stroke-width="1.9" stroke-opacity=".5"/>
      <path d="M446 150 a9 9 0 1 0 7 14 a10 10 0 0 1 -7 -14 z" fill="#f7e6a8" stroke="${INK}" stroke-width="1.6" stroke-opacity=".65"/>
      <g fill="${INK}" fill-opacity=".4"><circle cx="506" cy="170" r="2.2"/><circle cx="458" cy="196" r="1.7"/><circle cx="514" cy="250" r="1.7"/><circle cx="450" cy="266" r="1.9"/></g>
      ${bookCase(44, 214, 264, 182, 2, 411, { cols: ['#f2c0bb', '#f7dfa0', '#cfe4d3', '#cfdff2', '#e6c9e4'] })}
      ${bunting}
      ${frame(320, 104, 74, 58, `<g transform="scale(1.15)"><circle r="3" fill="${INK}" fill-opacity=".5"/><circle cx="-6" cy="-13" r="1.6" fill="${INK}" fill-opacity=".35"/><circle cx="7" cy="-15" r="1.2" fill="${INK}" fill-opacity=".35"/></g>`, -2)}
      ${ink(0, 394, 620, 394, .7, 2.4, .5)}
      ${ink(0, 385, 620, 385, .5, 1.2, .26)}
      <path d="M0 0 H620" stroke="${INK}" stroke-width="2.4" stroke-opacity=".55"/>
      <path d="M0 0 V400" stroke="${INK}" stroke-width="2.2" stroke-opacity=".4"/>`;
  }

  function yeseoWallR() {
    let stars = '';
    const r = rnd(77);
    for (let i = 0; i < 20; i++) {
      const x = 56 + r() * 500, y = 40 + r() * 140;
      const c = ['#f7dfa0', '#f2c0bb', '#cfe4d3'][i % 3];
      stars += `<path d="M${f(x)} ${f(y)} l3.2 7 l7.4 1 l-5.3 5.2 l1.2 7.4 l-6.5 -3.4 l-6.5 3.4 l1.2 -7.4 l-5.3 -5.2 l7.4 -1 z" fill="${c}" stroke="${INK}" stroke-width="1.3" stroke-opacity=".55" stroke-linejoin="round"/>`;
    }
    return `<rect width="620" height="400" fill="#f9f1e1"/>
      <rect width="620" height="400" fill="#dbe9f6" opacity=".26"/>
      <g>${stars}</g>
      ${bookCase(44, 212, 210, 184, 2, 517, { cols: ['#cfe4d3', '#f2c0bb', '#f7dfa0', '#d9cfe9'] })}
      ${bookCase(300, 140, 148, 256, 3, 619, { cols: ['#cfdff2', '#f2c0bb', '#f7dfa0', '#cfe4d3'] })}
      <path d="M470 128 q46 28 110 4" fill="none" stroke="${INK}" stroke-width="1.7" stroke-opacity=".5"/>
      <path d="M486 140 l17 2 l-9 20 z" fill="#f2c0bb" stroke="${INK}" stroke-width="1.6" stroke-opacity=".7"/>
      <path d="M518 146 l17 0 l-9 20 z" fill="#f7dfa0" stroke="${INK}" stroke-width="1.6" stroke-opacity=".7"/>
      <path d="M550 143 l17 -4 l-7 20 z" fill="#cfe4d3" stroke="${INK}" stroke-width="1.6" stroke-opacity=".7"/>
      ${plant(548, 384, 1)}
      ${ink(0, 394, 620, 394, .7, 2.4, .5)}
      ${ink(0, 385, 620, 385, .5, 1.2, .26)}
      <path d="M0 0 H620" stroke="${INK}" stroke-width="2.4" stroke-opacity=".55"/>
      <path d="M620 0 V400" stroke="${INK}" stroke-width="2.2" stroke-opacity=".4"/>`;
  }

  function yeseoFloor() {
    let planks = '';
    for (let i = 1; i < 11; i++) planks += `<path d="M0 ${i * 56} H620" stroke="${INK}" stroke-width="1.2" stroke-opacity=".16"/>`;
    const rr = rnd(57);
    for (let row = 0; row < 10; row++) {
      for (let k = 0; k < 3; k++) {
        const x = 40 + rr() * 520;
        planks += `<path d="M${f(x)} ${row * 56} V${(row + 1) * 56}" stroke="${INK}" stroke-width="1.2" stroke-opacity=".12"/>`;
      }
    }
    return `<defs><radialGradient id="sfloor" cx="46%" cy="44%" r="64%"><stop offset="0%" stop-color="#fdf5e4"/><stop offset="100%" stop-color="#ebdcbc"/></radialGradient></defs>
      <rect width="620" height="620" fill="url(#sfloor)"/>
      ${planks}
      <g transform="translate(310 312)">
        <rect x="-176" y="-136" width="352" height="272" rx="16" fill="#fbefd4" stroke="${INK}" stroke-width="2.2" stroke-opacity=".45"/>
        <rect x="-156" y="-116" width="312" height="232" rx="12" fill="#fdf6e6" stroke="${INK}" stroke-width="1.4" stroke-opacity=".28" stroke-dasharray="8 9"/>
        <path d="M-120 -60 q14 12 30 0 M-40 -78 q16 12 34 0 M46 -64 q16 12 34 0 M-96 40 q14 12 30 0 M-10 26 q16 12 34 0 M74 44 q16 12 34 0" fill="none" stroke="${INK}" stroke-width="1.3" stroke-opacity=".18"/>
      </g>
      ${softEllipse(300, 300, 148, 52, '#6d5836', 1.0, -45)}`;
  }

  function yeseoSofaArt() {
    // 360 x 240 : corner sofa (2 seats + chaise), Yeseo (grade 1) + long-eared rabbit
    const M = '#d9ebdc', M2 = '#c8dfcd', M3 = '#eef7f0', P = '#f7d3cb', SK = '#f9dfc6', HAIR = '#4a3831';
    return `<svg viewBox="0 0 360 240" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <!-- legs -->
      <path d="M56 200 l-6 16 M300 200 l6 16 M250 200 l4 16" stroke="${INK}" stroke-width="6" stroke-opacity=".7"/>
      <path d="M56 200 l-6 16" stroke="#c99a6e" stroke-width="3.2"/>
      <path d="M300 200 l6 16" stroke="#c99a6e" stroke-width="3.2"/>
      <path d="M250 200 l4 16" stroke="#c99a6e" stroke-width="3.2"/>
      <!-- back -->
      <rect x="24" y="74" width="226" height="94" rx="20" fill="${M}" stroke="${INK}" stroke-width="2.6" stroke-opacity=".93"/>
      <rect x="38" y="84" width="96" height="74" rx="13" fill="${M2}" stroke="${INK}" stroke-width="1.8" stroke-opacity=".5"/>
      <rect x="142" y="84" width="96" height="74" rx="13" fill="${M2}" stroke="${INK}" stroke-width="1.8" stroke-opacity=".5"/>
      <!-- left arm -->
      <rect x="10" y="110" width="36" height="90" rx="17" fill="${M}" stroke="${INK}" stroke-width="2.5" stroke-opacity=".93"/>
      <!-- right (chaise) arm -->
      <rect x="316" y="122" width="32" height="80" rx="15" fill="${M}" stroke="${INK}" stroke-width="2.5" stroke-opacity=".93"/>
      <!-- seat base -->
      <rect x="32" y="152" width="212" height="48" rx="10" fill="${M2}" stroke="${INK}" stroke-width="2.4" stroke-opacity=".9"/>
      <rect x="242" y="150" width="80" height="50" rx="10" fill="${M2}" stroke="${INK}" stroke-width="2.4" stroke-opacity=".9"/>
      <!-- seat cushions -->
      <rect x="40" y="146" width="96" height="34" rx="11" fill="${M3}" stroke="${INK}" stroke-width="2" stroke-opacity=".6"/>
      <rect x="142" y="146" width="96" height="34" rx="11" fill="${M3}" stroke="${INK}" stroke-width="2" stroke-opacity=".6"/>
      <path d="M48 158 h80 M150 158 h80" stroke="${INK}" stroke-width="1.3" stroke-opacity=".18"/>
      <!-- pink cushion -->
      <path d="M30 84 q17 -12 32 2 q4 24 -3 34 q-19 2 -28 -9 q-3 -14 -1 -27 z" fill="${P}" stroke="${INK}" stroke-width="2" stroke-opacity=".7"/>
      <!-- Yeseo -->
      <g stroke-linejoin="round" stroke-linecap="round">
        <path d="M96 172 q-2 18 -12 26" fill="none" stroke="#8fa8d8" stroke-width="15"/>
        <path d="M120 172 q2 18 12 26" fill="none" stroke="#8fa8d8" stroke-width="15"/>
        <path d="M96 172 q-2 18 -12 26" fill="none" stroke="${INK}" stroke-width="1.6" stroke-opacity=".22" transform="translate(0 -7.5)"/>
        <path d="M120 172 q2 18 12 26" fill="none" stroke="${INK}" stroke-width="1.6" stroke-opacity=".22" transform="translate(0 -7.5)"/>
        <ellipse cx="81" cy="200" rx="12" ry="6.5" fill="#fffdf6" stroke="${INK}" stroke-width="1.8" stroke-opacity=".7"/>
        <ellipse cx="135" cy="200" rx="12" ry="6.5" fill="#fffdf6" stroke="${INK}" stroke-width="1.8" stroke-opacity=".7"/>
        <path d="M84 116 q6 -14 24 -14 q18 0 24 14 l5 46 q-29 11 -58 0 z" fill="${P}" stroke="${INK}" stroke-width="2.4" stroke-opacity=".9"/>
        <path d="M92 126 q16 7 32 0" fill="none" stroke="${INK}" stroke-width="1.1" stroke-opacity=".2"/>
        <ellipse cx="108" cy="82" rx="24" ry="25" fill="${SK}" stroke="${INK}" stroke-width="2.4" stroke-opacity=".9"/>
        <path d="M84 84 q-2 -32 24 -32 q26 0 24 32 q-1 6 -5 8 q-3 -17 -19 -17 q-16 0 -19 17 q-4 -2 -5 -8 z" fill="${HAIR}" stroke="${INK}" stroke-width="2.2" stroke-opacity=".85"/>
        <path d="M84 74 q-14 4 -12 21 q2 11 9 13" fill="${HAIR}" stroke="${INK}" stroke-width="2" stroke-opacity=".8"/>
        <path d="M132 74 q14 4 12 21 q-2 11 -9 13" fill="${HAIR}" stroke="${INK}" stroke-width="2" stroke-opacity=".8"/>
        <path d="M98 88 q3 4 7 1 M114 89 q3 4 7 1" fill="none" stroke="${INK}" stroke-width="1.9" stroke-opacity=".75"/>
        <path d="M105 97 q4 4 8 0" fill="none" stroke="${INK}" stroke-width="1.6" stroke-opacity=".7"/>
        <circle cx="94" cy="90" r="2.4" fill="#e9a8a0" opacity=".55"/><circle cx="124" cy="90" r="2.4" fill="#e9a8a0" opacity=".55"/>
        <path d="M88 130 q-12 10 -13 20" fill="none" stroke="${P}" stroke-width="12" stroke-linecap="round"/>
        <path d="M130 130 q11 10 12 20" fill="none" stroke="${P}" stroke-width="12" stroke-linecap="round"/>
        <path d="M70 150 q20 -13 38 0 q-3 22 -19 22 q-16 0 -19 -22 z" fill="#fffdf6" stroke="${INK}" stroke-width="2.2" stroke-opacity=".9"/>
        <path d="M89 150 v22" stroke="${INK}" stroke-width="1.3" stroke-opacity=".5"/>
        <circle cx="67" cy="164" r="7" fill="${SK}" stroke="${INK}" stroke-width="1.7" stroke-opacity=".65"/>
        <circle cx="144" cy="162" r="7" fill="${SK}" stroke="${INK}" stroke-width="1.7" stroke-opacity=".65"/>
      </g>
      <!-- rabbit -->
      <g stroke-linejoin="round" stroke-linecap="round">
        <ellipse cx="196" cy="172" rx="27" ry="22" fill="#fffdf7" stroke="${INK}" stroke-width="2.3" stroke-opacity=".9"/>
        <path d="M172 176 q-11 6 -10 16 q1 8 8 8" fill="#fffdf7" stroke="${INK}" stroke-width="2.1" stroke-opacity=".85"/>
        <ellipse cx="196" cy="128" rx="20" ry="19" fill="#fffdf7" stroke="${INK}" stroke-width="2.3" stroke-opacity=".9"/>
        <path d="M186 112 q-8 -38 1 -41 q10 -3 12 38" fill="#fffdf7" stroke="${INK}" stroke-width="2.2" stroke-opacity=".9"/>
        <path d="M205 112 q4 -36 13 -34 q10 3 0 38" fill="#fffdf7" stroke="${INK}" stroke-width="2.2" stroke-opacity=".9"/>
        <path d="M188 103 q-3 -25 1 -29" stroke="#f2c0bb" stroke-width="4.5" opacity=".75" fill="none"/>
        <path d="M211 103 q3 -24 8 -26" stroke="#f2c0bb" stroke-width="4.5" opacity=".75" fill="none"/>
        <circle cx="189" cy="127" r="2.4" fill="${INK}"/><circle cx="203" cy="127" r="2.4" fill="${INK}"/>
        <path d="M193 134 q3 4 7 0" fill="none" stroke="${INK}" stroke-width="1.5" stroke-opacity=".7"/>
        <path d="M185 133 q-9 -2 -11 3 M207 133 q9 -2 11 3" stroke="${INK}" stroke-width="1.2" stroke-opacity=".3" fill="none"/>
        <path d="M178 162 q-8 7 -8 13" fill="none" stroke="#fffdf7" stroke-width="11" stroke-linecap="round"/>
        <path d="M214 162 q8 7 9 13" fill="none" stroke="#fffdf7" stroke-width="11" stroke-linecap="round"/>
        <path d="M170 174 q15 -11 27 0 q-3 16 -13 16 q-11 0 -14 -16 z" fill="#fffdf6" stroke="${INK}" stroke-width="2" stroke-opacity=".9"/>
        <path d="M184 174 v16" stroke="${INK}" stroke-width="1.2" stroke-opacity=".45"/>
        <ellipse cx="167" cy="186" rx="6" ry="4.5" fill="#fffdf7" stroke="${INK}" stroke-width="1.5" stroke-opacity=".6"/>
        <ellipse cx="199" cy="188" rx="6" ry="4.5" fill="#fffdf7" stroke="${INK}" stroke-width="1.5" stroke-opacity=".6"/>
      </g>
    </svg>`;
  }

  /* =========================================================
     ROOM 3 — LIBRARY : antique arched cases, gothic window, reading table
     ========================================================= */
  function gothicWindow(x, y, w, h) {
    const R = w / 2;
    let s = `<defs><linearGradient id="lwsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#cadcf0"/><stop offset="55%" stop-color="#e8f0f8"/><stop offset="100%" stop-color="#f8eedb"/></linearGradient></defs>`;
    s += `<path d="M${f(x)} ${f(y + h)} V${f(y + R)} A${f(R)} ${f(R)} 0 0 1 ${f(x + w)} ${f(y + R)} V${f(y + h)} Z" fill="url(#lwsky)"/>`;
    s += `<circle cx="${f(x + w * 0.6)}" cy="${f(y + h * 0.33)}" r="34" fill="#fff8dc" opacity=".9"/>`;
    s += `<path d="M${f(x + w / 2)} ${f(y + 4)} V${f(y + h)}" stroke="${INK}" stroke-width="2.6" stroke-opacity=".8"/>`;
    for (let i = 1; i <= 4; i++) s += `<path d="M${f(x + 3)} ${f(y + h * i / 5)} H${f(x + w - 3)}" stroke="${INK}" stroke-width="2.2" stroke-opacity=".65"/>`;
    s += `<path d="M${f(x + w / 2)} ${f(y + 16)} m-30 0 a30 30 0 0 1 60 0" fill="none" stroke="${INK}" stroke-width="1.8" stroke-opacity=".5"/>`;
    s += `<path d="M${f(x)} ${f(y + h)} V${f(y + R)} A${f(R)} ${f(R)} 0 0 1 ${f(x + w)} ${f(y + R)} V${f(y + h)} Z" fill="none" stroke="${INK}" stroke-width="3.2" stroke-opacity=".92"/>`;
    s += `<path d="M${f(x - 9)} ${f(y + h)} V${f(y + R)} A${f(R + 9)} ${f(R + 9)} 0 0 1 ${f(x + w + 9)} ${f(y + R)} V${f(y + h)}" fill="none" stroke="${INK}" stroke-width="1.6" stroke-opacity=".4"/>`;
    return s;
  }

  function ladderArt(x, yTop, yBot, lean) {
    // rolling ladder leaning against a case
    let s = `<g stroke="${INK}" stroke-width="2.2" stroke-opacity=".85">`;
    s += `<path d="M${f(x)} ${f(yBot)} L${f(x + lean)} ${f(yTop)} M${f(x + 46)} ${f(yBot)} L${f(x + 46 + lean)} ${f(yTop)}"/>`;
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      s += `<path d="M${f(x + lean * t)} ${f(yBot - (yBot - yTop) * t)} L${f(x + 46 + lean * t)} ${f(yBot - (yBot - yTop) * t)}" stroke-width="1.7"/>`;
    }
    s += `</g>`;
    return s;
  }

  function libraryWallL() {
    return `<defs>${glowGrad('lg1', '#ffeec0', '.6')}</defs>
      <rect width="620" height="400" fill="#f7efdd"/>
      <rect width="620" height="400" fill="#dfe6f2" opacity=".18"/>
      ${archedCase(30, 30, 244, 366, 4, 701)}
      ${ladderArt(300, 110, 380, 46)}
      ${plant(470, 384, 1.05, '#d8b088')}
      <ellipse cx="210" cy="260" rx="150" ry="140" fill="url(#lg1)" opacity=".35"/>
      ${ink(0, 394, 620, 394, .7, 2.6, .5)}
      ${ink(0, 384, 620, 384, .5, 1.2, .3)}
      <path d="M0 0 H620" stroke="${INK}" stroke-width="2.6" stroke-opacity=".6"/>
      <path d="M0 0 V400" stroke="${INK}" stroke-width="2.2" stroke-opacity=".4"/>`;
  }

  function libraryWallR() {
    return `<rect width="620" height="400" fill="#f8f0de"/>
      <rect width="620" height="400" fill="#e7ecf6" opacity=".16"/>
      ${archedCase(20, 104, 188, 292, 3, 811)}
      ${gothicWindow(250, 52, 176, 268)}
      ${archedCase(456, 140, 140, 256, 2, 907)}
      <path d="M240 320 L620 320 L620 398 L240 398 Z" fill="#fff3cf" opacity=".28"/>
      ${ink(0, 394, 620, 394, .7, 2.6, .5)}
      ${ink(0, 384, 620, 384, .5, 1.2, .28)}
      <path d="M0 0 H620" stroke="${INK}" stroke-width="2.6" stroke-opacity=".6"/>
      <path d="M620 0 V400" stroke="${INK}" stroke-width="2.2" stroke-opacity=".4"/>`;
  }

  function libraryFloor() {
    let planks = '';
    for (let i = 1; i < 11; i++) planks += `<path d="M0 ${i * 56} H620" stroke="${INK}" stroke-width="1.2" stroke-opacity=".2"/>`;
    const rl = rnd(73);
    for (let row = 0; row < 10; row++) {
      for (let k = 0; k < 3; k++) {
        const x = 40 + rl() * 520;
        planks += `<path d="M${f(x)} ${row * 56} V${(row + 1) * 56}" stroke="${INK}" stroke-width="1.2" stroke-opacity=".14"/>`;
      }
    }
    return `<defs>
      <linearGradient id="lfloor" x1="0" y1="1" x2="1" y2="0"><stop offset="0%" stop-color="#dfc094"/><stop offset="55%" stop-color="#ecd8b0"/><stop offset="100%" stop-color="#e1c49a"/></linearGradient>
      ${glowGrad('llib', '#fff3cf', '.7')}
    </defs>
    <rect width="620" height="620" fill="url(#lfloor)"/>
    ${planks}
    <g transform="translate(300 302)">
      <rect x="-186" y="-132" width="372" height="264" rx="7" fill="#dde4cd" stroke="${INK}" stroke-width="2.4" stroke-opacity=".5"/>
      <rect x="-158" y="-106" width="316" height="212" rx="5" fill="#eff2e4" stroke="${INK}" stroke-width="1.5" stroke-opacity=".3" stroke-dasharray="9 9"/>
      <path d="M-158 -106 h316 v212 h-316 z" fill="none"/>
    </g>
    <ellipse cx="330" cy="300" rx="170" ry="126" fill="url(#llib)" opacity=".45" transform="rotate(-45 330 300)"/>
    <g opacity=".5"><path d="M210 40 L320 40 L470 260 L330 300 Z" fill="#fff5d8"/>
      <path d="M250 40 L300 40 L420 240 L360 268 Z" fill="#fffbeb" opacity=".7"/></g>
    ${softEllipse(300, 292, 168, 56, '#5f4c33', 1.0, -45)}`;
  }

  function tableArt() {
    // 340 x 220 : classic reading table with a green banker's lamp and a chair
    return `<svg viewBox="0 0 340 220" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">
      <defs><radialGradient id="bankGlow" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#fffbe4" stop-opacity=".95"/><stop offset="50%" stop-color="#ffe9a8" stop-opacity=".45"/><stop offset="100%" stop-color="#ffdf8a" stop-opacity="0"/></radialGradient></defs>
      <!-- chair back peeking behind the table -->
      <g stroke-linejoin="round" stroke-linecap="round">
        <rect x="118" y="86" width="104" height="60" rx="14" fill="#ecd7b4" stroke="${INK}" stroke-width="2.4" stroke-opacity=".9"/>
        <path d="M138 92 V146 M158 88 V146 M176 88 V146 M194 92 V146" stroke="${INK}" stroke-width="1.6" stroke-opacity=".45"/>
        <rect x="110" y="80" width="120" height="12" rx="6" fill="#e0c79c" stroke="${INK}" stroke-width="2.2" stroke-opacity=".85"/>
        <!-- table -->
        <rect x="26" y="136" width="288" height="15" rx="4" fill="#e6c79c" stroke="${INK}" stroke-width="2.5" stroke-opacity=".92"/>
        <path d="M32 139 h276" stroke="#f9ebd2" stroke-width="1.8" stroke-opacity=".65"/>
        <rect x="26" y="151" width="288" height="9" rx="3" fill="#d8b285" stroke="${INK}" stroke-width="2.2" stroke-opacity=".8"/>
        <path d="M48 160 v46 M292 160 v46" stroke="${INK}" stroke-width="11" stroke-opacity=".9"/>
        <path d="M48 160 v46" stroke="#cda072" stroke-width="7"/>
        <path d="M292 160 v46" stroke="#cda072" stroke-width="7"/>
        <path d="M58 186 h224" stroke="${INK}" stroke-width="6" stroke-opacity=".55"/>
        <path d="M58 186 h224" stroke="#cda072" stroke-width="3.4"/>
        <!-- stacked books -->
        <rect x="62" y="120" width="62" height="16" rx="3" fill="#c9d8ef" stroke="${INK}" stroke-width="2" stroke-opacity=".8"/>
        <rect x="68" y="106" width="52" height="15" rx="3" fill="#f2d9a0" stroke="${INK}" stroke-width="2" stroke-opacity=".8"/>
        <path d="M74 113 h40" stroke="${INK}" stroke-width="1.2" stroke-opacity=".3"/>
        <!-- banker lamp -->
        <ellipse cx="176" cy="136" rx="26" ry="5.5" fill="#c8a45c" stroke="${INK}" stroke-width="2" stroke-opacity=".85"/>
        <path d="M176 134 V114" stroke="#c8a45c" stroke-width="5"/>
        <path d="M176 134 V114" stroke="${INK}" stroke-width="1.1" stroke-opacity=".35"/>
        <path d="M144 114 q32 -30 64 0 z" fill="#8fbb90" stroke="${INK}" stroke-width="2.5" stroke-opacity=".92"/>
        <path d="M144 114 q32 -30 64 0" fill="none" stroke="#f4f9ea" stroke-width="1.8" stroke-opacity=".6"/>
        <ellipse cx="176" cy="120" rx="34" ry="13" fill="url(#bankGlow)" opacity=".9"/>
        <!-- open book -->
        <path d="M234 122 q26 -13 50 0 q-2 14 -25 14 q-23 0 -25 -14 z" fill="#fffdf5" stroke="${INK}" stroke-width="2.1" stroke-opacity=".9"/>
        <path d="M259 122 v14" stroke="${INK}" stroke-width="1.2" stroke-opacity=".45"/>
        <path d="M240 128 q8 -3 14 0 M264 128 q8 -3 14 0" stroke="${INK}" stroke-width="1.1" stroke-opacity=".28" fill="none"/>
      </g>
    </svg>`;
  }

  /* ---------- folded page fan overlay ---------- */
  function wingFan() { return ''; }

  window.ART = {
    cover: coverArt,
    rooms: [
      {
        en: "Yehyun's Room", ko: '예현이 방',
        wallL: yehyunWallL, wallR: yehyunWallR, floor: yehyunFloor,
        standups: [
          { art: lampArt, fx: 92, fy: 322, w: 140, h: 280, yaw: -6, cls: 'lamp' },
          { art: sofaArt, fx: 316, fy: 286, w: 330, h: 250, yaw: -12, cls: 'sofa' }
        ],
        glow: { fx: 104, fy: 300, size: 620, cy: -170 }
      },
      {
        en: "Yeseo's Room", ko: '예서 방',
        wallL: yeseoWallL, wallR: yeseoWallR, floor: yeseoFloor,
        standups: [
          { art: yeseoSofaArt, fx: 300, fy: 300, w: 360, h: 240, yaw: -11, cls: 'sofa' }
        ]
      },
      {
        en: 'Our Library', ko: '도서관',
        wallL: libraryWallL, wallR: libraryWallR, floor: libraryFloor,
        standups: [
          { art: tableArt, fx: 306, fy: 262, w: 404, h: 262, yaw: -9, cls: 'table' }
        ]
      }
    ],
    wingFan
  };
})();
