/* Our Little Library — 3D accordion pop-up book */
(function () {
  const A = window.ART;
  const W = 620, H = 400, DIAG = Math.SQRT1_2;   // cos45
  const carousel = document.getElementById('carousel');
  const coverEl = document.getElementById('cover');
  const labelEl = document.getElementById('label');
  const dotsEl = document.getElementById('dots');
  const hintEl = document.getElementById('hint');
  const prevBtn = document.getElementById('prev');
  const nextBtn = document.getElementById('next');
  const body = document.body;

  const svgWrap = (body, w, h) => `<svg viewBox="0 0 ${w} ${h}" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">${body}</svg>`;
  const el = (tag, cls) => { const n = document.createElement(tag); if (cls) n.className = cls; return n; };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const easeInOut = (p) => p < .5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);

  /* ---------------- build the spreads ---------------- */
  const capped = { en: 'Our Little Library', ko: '우리 집 작은 도서관' };
  const spreads = [];
  const stands = [];
  const pivots = [];

  // folded pages peeking above the top edge of a wall (drawn inside the wall svg,
  // so they live in the same 3D plane and never drift)
  function fanMarkup(side) {
    const ox = side < 0 ? 452 : 168;
    let s = `<g transform="translate(${ox} 4)">`;
    for (let i = 0; i < 6; i++) {
      const a = (side < 0 ? 1 : -1) * (19 + i * 12);
      const x = side < 0 ? -200 : 12;
      s += `<g transform="rotate(${a})"><rect x="${x}" y="-11" width="194" height="22" rx="4" fill="#fdf8ea" fill-opacity="${(0.97 - i * 0.06).toFixed(2)}" stroke="#2b3a8f" stroke-width="1.7" stroke-opacity="${(0.45 - i * 0.045).toFixed(2)}"/></g>`;
    }
    return s + `</g>`;
  }

  A.rooms.forEach((room, i) => {
    const sp = el('section', 'spread');
    sp.dataset.i = i;
    sp.style.transform = `rotateY(${i * 90}deg)`;
    sp.setAttribute('aria-hidden', i === 0 ? 'false' : 'true');

    const floor = el('div', 'floor');
    floor.innerHTML = svgWrap(room.floor(), 620, 620);
    sp.appendChild(floor);

    for (const side of ['L', 'R']) {
      const pivot = el('div', 'pivot pivot' + side);
      const wall = el('div', 'wall wall' + side);
      wall.innerHTML = svgWrap((side === 'L' ? room.wallL() : room.wallR()) + fanMarkup(side === 'L' ? -1 : 1), 620, 400);
      pivot.appendChild(wall);
      sp.appendChild(pivot);
      pivots.push(pivot);
    }

    (room.standups || []).forEach((su) => {
      const node = el('div', 'standup');
      const px = (su.fx - su.fy) * DIAG;
      const pz = (su.fx + su.fy) * DIAG;
      node.dataset.px = px; node.dataset.pz = pz; node.dataset.yaw = su.yaw || 0;
      node.style.width = su.w + 'px';
      node.style.height = su.h + 'px';
      node.style.left = (-su.w / 2) + 'px';
      node.style.top = (-su.h) + 'px';
      node.innerHTML = su.art();
      sp.appendChild(node);
      stands.push(node);
    });

    if (room.glow) {
      const g = el('div', 'glowplane');
      const gx = (room.glow.fx - room.glow.fy) * DIAG;
      const gz = (room.glow.fx + room.glow.fy) * DIAG;
      const size = room.glow.size || 560;
      const cy = room.glow.cy == null ? -170 : room.glow.cy;
      g.style.width = size + 'px';
      g.style.height = size + 'px';
      g.style.left = (-size / 2) + 'px';
      g.style.top = (cy - size / 2) + 'px';
      g.style.transform = `translate3d(${gx.toFixed(1)}px,0,${(gz - 40).toFixed(1)}px)`;
      g.style.animationDelay = (i * -1.3) + 's';
      sp.appendChild(g);
    }

    carousel.appendChild(sp);
    spreads.push(sp);
  });

  /* ---------------- cover face ---------------- */
  coverEl.querySelector('.front').innerHTML = A.cover();

  /* ---------------- dots ---------------- */
  A.rooms.forEach((room, i) => {
    const b = el('button', 'dot');
    b.type = 'button';
    b.setAttribute('aria-label', room.ko + ' 보기');
    b.addEventListener('click', () => { if (coverP > .9) go(i); });
    dotsEl.appendChild(b);
  });
  dotsEl.hidden = true;

  /* ---------------- state ---------------- */
  let idx = 0, carAngle = 0, coverP = 0, busy = false;

  function applyPivots() {
    const sy = (0.05 + 0.95 * coverP).toFixed(3);
    for (const s of stands) {
      const px = s.dataset.px, pz = s.dataset.pz, yaw = s.dataset.yaw;
      s.style.transform = `translate3d(${px}px,0,${pz}px) rotateY(${yaw}deg) scaleY(${sy})`;
      s.style.opacity = (0.15 + 0.85 * coverP).toFixed(2);
    }
  }

  function applyVisibility(cur, also) {
    spreads.forEach((s, k) => {
      s.style.visibility = (k === cur || k === also) ? 'visible' : 'hidden';
    });
  }

  function applyCarousel() {
    const lift = (1 - coverP) * 46;
    carousel.style.transform = `translate3d(0,${lift.toFixed(1)}px,0) rotateY(${carAngle.toFixed(2)}deg)`;
  }

  const shadowEl = document.getElementById('groundshadow');
  function applyRoomAlpha() {
    const a = clamp((coverP - 0.06) * 4.2, 0, 1);
    carousel.style.opacity = a.toFixed(3);
    shadowEl.style.opacity = (a * 0.95).toFixed(3);
  }

  const coverFront = coverEl.querySelector('.front');
  function applyCover() {
    const e = easeOut(clamp(coverP, 0, 1));
    // once the cover has swung past edge-on, show only its back
    coverFront.style.opacity = e > 0.5 ? '0' : '1';
    coverEl.style.transform = `translate3d(0,0,470px) rotateY(${(-172 * e).toFixed(2)}deg)`;
    coverEl.style.opacity = coverP > 0.9 ? String(clamp((1 - coverP) / 0.1, 0, 1)) : '1';
    coverEl.style.pointerEvents = coverP > 0.5 ? 'none' : 'auto';
    hintEl.style.opacity = String(clamp(1 - coverP * 2.2, 0, 1));
    applyViewShift();
  }

  function applyAll() { applyCarousel(); applyPivots(); applyCover(); applyRoomAlpha(); }

  /* ---------------- label ---------------- */
  let labelTimer = null;
  function setLabel(i, animate) {
    const data = i < 0 ? capped : A.rooms[i];
    const put = () => {
      labelEl.querySelector('.label-en').textContent = data.en;
      labelEl.querySelector('.label-ko').textContent = data.ko;
      labelEl.classList.remove('swap');
    };
    if (animate) {
      labelEl.classList.add('swap');
      clearTimeout(labelTimer);
      labelTimer = setTimeout(put, 170);
    } else { put(); }
    // dots
    [...dotsEl.children].forEach((b, k) => {
      b.setAttribute('aria-current', k === i ? 'true' : 'false');
    });
    // arrows
    prevBtn.disabled = i <= 0;
    nextBtn.disabled = i >= A.rooms.length - 1;
  }

  /* ---------------- tweens ---------------- */
  function tween(dur, from, to, onUpdate, onDone) {
    const t0 = performance.now();
    function step(t) {
      const p = clamp((t - t0) / dur, 0, 1);
      onUpdate(from + (to - from) * easeInOut(p), p);
      if (p < 1) requestAnimationFrame(step);
      else if (onDone) onDone();
    }
    requestAnimationFrame(step);
  }

  function openBook() {
    if (busy || coverP > .99) return;
    busy = true;
    body.classList.add('open');
    dotsEl.hidden = false;
    tween(820, coverP, 1, (v) => { coverP = v; applyCover(); applyPivots(); applyRoomAlpha(); }, () => {
      coverP = 1; applyAll(); busy = false;
    });
    setLabel(idx, false);
  }

  function closeBook() {
    if (busy || coverP < .01) return;
    busy = true;
    body.classList.remove('open');
    dotsEl.hidden = true;
    tween(720, coverP, 0, (v) => { coverP = v; applyCover(); applyPivots(); applyRoomAlpha(); }, () => {
      coverP = 0; applyAll(); busy = false;
      setLabel(-1, false);
    });
    setTimeout(() => setLabel(-1, true), 200);
  }

  function go(i) {
    i = clamp(i, 0, A.rooms.length - 1);
    if (busy || i === idx || coverP < .9) return;
    busy = true;
    const from = carAngle, to = -i * 90;
    const fromIdx = idx;
    idx = i;
    setLabel(i, true);
    carousel.classList.remove('flut');
    void carousel.offsetWidth;
    carousel.classList.add('flut');
    applyVisibility(i, fromIdx);
    tween(900, from, to, (v) => { carAngle = v; applyCarousel(); }, () => {
      carAngle = to; applyCarousel(); busy = false;
      carousel.classList.remove('flut');
      applyVisibility(idx, -1);
      spreads.forEach((s, k) => s.setAttribute('aria-hidden', k === idx ? 'false' : 'true'));
    });
  }
  const next = () => go(idx + 1);
  const prev = () => go(idx - 1);

  /* ---------------- input ---------------- */
  prevBtn.addEventListener('click', prev);
  nextBtn.addEventListener('click', next);
  document.getElementById('toCover').addEventListener('click', closeBook);
  coverEl.addEventListener('click', (e) => { e.stopPropagation(); openBook(); });
  document.getElementById('stage').addEventListener('click', () => { if (coverP < .1) openBook(); });

  addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') { coverP < .5 ? openBook() : next(); }
    else if (e.key === 'ArrowLeft') { coverP < .5 ? openBook() : prev(); }
    else if (e.key === 'Escape') closeBook();
    else if (e.key === ' ' || e.key === 'Enter') { if (coverP < .5) { e.preventDefault(); openBook(); } }
  });

  let tStart = null;
  const stageEl = document.getElementById('stage');
  stageEl.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    tStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, { passive: true });
  stageEl.addEventListener('touchend', (e) => {
    if (!tStart) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - tStart.x, dy = t.clientY - tStart.y;
    tStart = null;
    if (coverP < .5) return;
    if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      dx < 0 ? next() : prev();
    }
  }, { passive: true });

  /* ---------------- fit ---------------- */
  const viewEl = document.getElementById('view');
  let viewBase = 0, fitScale = 1;
  function applyViewShift() {
    const shift = (1 - Math.min(1, coverP)) * 74 * fitScale;
    viewEl.style.transform = `translateY(${(viewBase + shift).toFixed(1)}px)`;
  }
  const dotsNode = document.getElementById('dots');
  const hintNode = document.getElementById('hint');
  function fit() {
    const vw = innerWidth, vh = innerHeight;
    const padX = vw < 520 ? 0.995 : 0.92;
    const reserve = vh < 600 ? 104 : 112;
    const s = Math.min(vw * padX / 974, (vh - reserve) / 851);
    document.documentElement.style.setProperty('--fit', s.toFixed(4));
    // keep the book, its name and the dots together, centred as one block
    const bh = 851 * s, block = 104;
    const top = Math.max(6, (vh - (bh + block)) / 2);
    fitScale = s;
    viewBase = top + bh / 2 - vh / 2;
    applyViewShift();
    const below = top + bh;
    labelEl.style.top = (below + 4) + 'px';
    const dotTop = Math.min(below + 96, vh - 32);
    dotsNode.style.top = dotTop + 'px';
    // the hint sits just under the closed cover (its bottom edge is 631px down the 877px frame)
    hintNode.style.top = Math.min(top + 74 * s + 611 * s + 14, vh - 24) + 'px';
  }
  addEventListener('resize', fit);
  addEventListener('orientationchange', () => setTimeout(fit, 120));
  fit();

  /* ---------------- boot ---------------- */
  setLabel(-1, false);
  applyAll();
  applyVisibility(idx, -1);

  /* deterministic control for screenshots & deep links */
  const params = new URLSearchParams(location.search);
  function setState(o) {
    busy = false;
    if (o.room != null) idx = clamp(o.room, 0, A.rooms.length - 1);
    if (o.mid != null) carAngle = -(idx + o.mid) * 90; else carAngle = -idx * 90;
    if (o.open != null) coverP = o.open;
    applyAll();
    applyVisibility(idx, o.also == null ? -1 : o.also);
    body.classList.toggle('open', coverP > .99);
    dotsEl.hidden = coverP < .99;
    setLabel(coverP < .5 ? -1 : idx, false);
  }
  window.book = { go, next, prev, open: openBook, close: closeBook, set: setState, state: () => ({ idx, carAngle, coverP }) };

  if (params.has('room') || params.has('open')) {
    const r = params.has('room') ? parseInt(params.get('room'), 10) : -1;
    setState({
      room: r < 0 ? 0 : r,
      mid: params.has('mid') ? parseFloat(params.get('mid')) : null,
      open: params.has('open') ? parseFloat(params.get('open')) : (r < 0 ? 0 : 1),
      also: params.has('also') ? parseInt(params.get('also'), 10) : null
    });
  }
})();
