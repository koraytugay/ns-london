/**
 * Board: one player's map + score pad. The computer and the human each own one.
 * Everything drawn is derived from the board state, so a redraw is always safe.
 */
(() => {
  const SVGNS = 'http://www.w3.org/2000/svg';
  const SPACING = 60, OFFSET = 30, DOT_R = 3, SHAPE = 12, MAP_SIZE = 10;
  const NAVY = '#1b1750';

  // The four lines. The pad always shows lines in the order the player drew them.
  const LINES = {
    pink:   { key: 'pink',   label: 'Pink',   color: 'rgb(210, 50, 110)', start: 35 },
    blue:   { key: 'blue',   label: 'Blue',   color: 'rgb(40, 150, 210)', start: 13 },
    purple: { key: 'purple', label: 'Purple', color: 'rgb(110, 60, 140)', start: 22 },
    green:  { key: 'green',  label: 'Green',  color: 'rgb(70, 170, 70)',  start: 38 },
  };
  // Four coloured pencils passed around the table: everyone follows this cycle from their own seat.
  const CYCLE = ['pink', 'green', 'purple', 'blue'];
  const orderFrom = (seat) => CYCLE.map((_, i) => CYCLE[(seat + i) % CYCLE.length]);
  const TOURIST_SCORES = [0, 1, 2, 4, 6, 8, 11, 14, 17, 21, 25];
  const START_COLORS = Object.fromEntries(Object.values(LINES).map(l => [l.start, l.color]));

  const NODE_MAP = new Map(NODES.map(n => [n.id, n]));
  const PATH_MAP = new Map(ALLOWED_PATHS.map(p => [p.id, p]));

  const pos = (n) => ({ x: OFFSET + n.x * SPACING, y: OFFSET + (MAP_SIZE - 1 - n.y) * SPACING });
  const nodePos = (id) => pos(NODE_MAP.get(id));

  function svgEl(tag, attrs = {}, parent = null) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  function sunPolys(cx, cy, r, n = 16, size = 5) {
    let out = '';
    for (let i = 0; i < n; i++) {
      const a = (Math.PI * 2 * i) / n;
      const bx = cx + Math.cos(a) * r, by = cy + Math.sin(a) * r;
      const tip = `${bx + Math.cos(a) * size},${by + Math.sin(a) * size}`;
      const p1 = `${bx + Math.cos(a + Math.PI / 2) * size * 0.4},${by + Math.sin(a + Math.PI / 2) * size * 0.4}`;
      const p2 = `${bx + Math.cos(a - Math.PI / 2) * size * 0.4},${by + Math.sin(a - Math.PI / 2) * size * 0.4}`;
      out += `<polygon points="${tip} ${p1} ${p2}" fill="${NAVY}"/>`;
    }
    return out;
  }

  function lineStats(state) {
    const zoneCounts = {};
    state.visitedNodesIds.forEach(id => {
      const n = NODE_MAP.get(id);
      if (n) zoneCounts[n.zone] = (zoneCounts[n.zone] || 0) + 1;
    });
    const counts = Object.values(zoneCounts);
    const max = counts.length ? Math.max(...counts) : 0;
    const zones = counts.length;
    let river = 0;
    state.pathsTaken.forEach(id => { const p = PATH_MAP.get(id); if (p && p.crossesRiver) river += 2; });
    return { max, zones, river, score: max * zones + river };
  }

  class Board {
    constructor(root, { owner, title, subtitle }) {
      this.root = root;
      this.owner = owner;
      this.order = orderFrom(0);
      this.title = title;
      this.subtitle = subtitle;
      this.build();
      this.reset();
    }

    // ---------- state ----------
    reset(order = this.order) {
      this.order = order;
      this.lineIdx = 0;
      this.lineDone = false;
      this.globalPaths = [];     // every path drawn on this board (all lines)
      this.globalVisited = [];   // one entry per line that visited a station
      this.drawn = [];           // [{ id, color, from, to }]
      this.results = [];         // finished lines
      this.tourist = [];         // colours crossed off on the tourist track
      this.preview = null;
      this.winner = false;
      this.startLine();
      this.clearHints();
      this.redraw();
      this.renderPad();
    }

    get lineKey() { return this.order[this.lineIdx]; }
    get line() { return LINES[this.lineKey]; }

    startLine() {
      const s = this.line.start;
      this.cur = { edgeNodesIds: [s, s], pathsTaken: [], visitedNodesIds: [s] };
      this.globalVisited.push(s);
      this.lineDone = false;
    }

    futureStarts() {
      return this.order.slice(this.lineIdx + 1).map(k => LINES[k].start);
    }

    blockedSet() {
      const out = new Set();
      this.globalPaths.forEach(id => {
        out.add(id);
        const [a, b] = id.split('-');
        out.add(`${b}-${a}`);
        const p = PATH_MAP.get(id);
        if (p && p.blocks) p.blocks.forEach(bid => {
          out.add(bid);
          const [x, y] = bid.split('-');
          out.add(`${y}-${x}`);
        });
      });
      return out;
    }

    legalMoves(card, isBranch) {
      const anchors = isBranch ? this.cur.visitedNodesIds : this.cur.edgeNodesIds;
      return getLegalMoves(anchors, this.cur.visitedNodesIds, this.cur.pathsTaken, this.blockedSet(), card, ALLOWED_PATHS, NODE_MAP);
    }

    // What the search in ai.js is allowed to know. "unseen" is sorted, so the deck order cannot leak.
    aiInput(card, isBranch, undrawn, pink) {
      return {
        card, isBranch, pink,
        unseen: undrawn.map(c => ({ s: c.shape, pink: c.bg === 'pink-bg' ? 1 : 0 }))
          .sort((a, b) => a.s.localeCompare(b.s) || a.pink - b.pink),
        drawn: [...this.globalPaths],
        visited: [...this.globalVisited],
        line: [...this.cur.visitedNodesIds],
        ends: [...this.cur.edgeNodesIds],
        lineDrawn: [...this.cur.pathsTaken],
        tourist: Math.min(this.tourist.length, TOURIST_SCORES.length - 1),
        done: this.results.reduce((sum, r) => sum + r.score, 0),
        nextStarts: this.futureStarts(),
      };
    }

    // Draw a route on this board. Resolves when the animation has finished.
    commit(pathId, isBranch) {
      const p = PATH_MAP.get(pathId);
      const next = applyMove(this.cur, p, isBranch);
      // paths are stored in either direction: draw outwards from the end already on the line
      const [from, to] = this.cur.visitedNodesIds.includes(p.start) ? [p.start, p.end] : [p.end, p.start];
      next.visitedNodesIds.filter(id => !this.cur.visitedNodesIds.includes(id)).forEach(id => {
        this.globalVisited.push(id);
        if (NODE_MAP.get(id).type === 'tourist-site' && this.tourist.length < TOURIST_SCORES.length) {
          this.tourist.push(this.line.color);
        }
      });
      this.globalPaths.push(pathId);
      this.drawn.push({ id: pathId, color: this.line.color, from, to });
      this.cur = next;
      this.preview = null;
      this.clearHints();
      this.renderPad();
      return this.redraw(pathId);
    }

    finishLine() {
      if (this.lineDone) return;
      this.results.push({ key: this.lineKey, ...lineStats(this.cur), visited: [...this.cur.visitedNodesIds] });
      this.lineDone = true;
      this.clearHints();
      this.redraw();
      this.renderPad();
    }

    nextLine() {
      this.lineIdx++;
      this.startLine();
      this.redraw();
      this.renderPad();
    }

    // ---------- scoring ----------
    // Rows in the order lines are drawn. The line in progress is shown live.
    rows() {
      return this.order.map((key, i) => {
        if (i < this.results.length) return { key, ...this.results[i], status: 'done', visited: this.results[i].visited };
        if (i === this.lineIdx && !this.lineDone) return { key, ...lineStats(this.cur), status: 'live', visited: this.cur.visitedNodesIds };
        return { key, status: 'todo' };
      });
    }

    scores() {
      const rows = this.rows();
      const visits = {};
      rows.forEach(r => (r.visited || []).forEach(id => { visits[id] = (visits[id] || 0) + 1; }));
      const hubs = { 2: 0, 3: 0, 4: 0 };
      Object.values(visits).forEach(c => { if (c >= 2) hubs[Math.min(c, 4)]++; });
      const hubPts = hubs[2] * 2 + hubs[3] * 5 + hubs[4] * 9;
      const k = this.tourist.length;
      const tourist = k >= TOURIST_SCORES.length ? TOURIST_SCORES[TOURIST_SCORES.length - 1] : TOURIST_SCORES[k];
      const linePts = rows.reduce((s, r) => s + (r.score || 0), 0);
      return { rows, hubs, hubPts, tourist, linePts, total: linePts + hubPts + tourist };
    }

    // ---------- DOM ----------
    build() {
      this.root.innerHTML = `
        <header class="panel-head">
          <div class="who"><h2>${this.title}</h2><p class="sub"></p></div>
          <div class="total"><span class="total-label">Score</span><span class="total-num" data-total>0</span></div>
        </header>
        <div class="map-wrap"><svg class="map" viewBox="0 0 600 600" role="img" aria-label="${this.title} map"></svg></div>
        <div class="pad" data-pad></div>`;
      this.svg = this.root.querySelector('svg');
      this.padEl = this.root.querySelector('[data-pad]');
      this.totalEl = this.root.querySelector('[data-total]');

      this.layers = {};
      ['river', 'grid', 'guides', 'dashed', 'paths', 'nodes', 'hints'].forEach(n => {
        this.layers[n] = svgEl('g', { class: `layer-${n}` }, this.svg);
      });
      this.drawBoardBase();
    }

    drawBoardBase() {
      const L = this.layers;
      for (let x = 0; x < MAP_SIZE; x++) for (let y = 0; y < MAP_SIZE; y++) {
        const p = pos({ x, y });
        svgEl('circle', { cx: p.x, cy: p.y, r: DOT_R, class: 'grid-dot' }, L.grid);
      }
      // yellow guide lines (the zone borders)
      const yl = (x1, y1, x2, y2, dx, dy) => {
        const a = pos({ x: x1, y: y1 }), b = pos({ x: x2, y: y2 });
        svgEl('line', { x1: a.x + dx, y1: a.y + dy, x2: b.x + dx, y2: b.y + dy, class: 'zone-line' }, L.guides);
      };
      yl(3, 0, 3, 9, -30, 0); yl(7, 0, 7, 9, -30, 0);
      yl(0, 3, 9, 3, 0, 30); yl(0, 6, 9, 6, 0, -30);
      [[0, 0, 30, -30], [9, 0, -30, -30], [0, 9, 30, 30], [9, 9, -30, 30]].forEach(([x, y, dx, dy]) => {
        const p = pos({ x, y });
        svgEl('line', { x1: p.x, y1: p.y + dy, x2: p.x + dx, y2: p.y + dy, class: 'zone-line' }, L.guides);
        svgEl('line', { x1: p.x + dx, y1: p.y, x2: p.x + dx, y2: p.y + dy, class: 'zone-line' }, L.guides);
      });
      // the Thames
      const s4 = pos({ x: 0, y: 6 });
      const wy = s4.y - 30 + 60 + 2;
      const n23 = nodePos(23);
      const right = pos({ x: 9, y: 0 });
      const pts = [
        [s4.x, wy], [s4.x + 125, wy], [n23.x, n23.y + 30], [n23.x + 80, n23.y + 30],
        [n23.x + 140, n23.y - 30], [right.x, n23.y - 30],
      ].map(p => p.join(',')).join(' ');
      svgEl('polyline', { points: pts, class: 'river' }, L.river);

      // possible routes
      const seen = new Set();
      ALLOWED_PATHS.forEach(p => {
        const key = [Math.min(p.start, p.end), Math.max(p.start, p.end)].join('-');
        if (seen.has(key)) return;
        seen.add(key);
        const a = nodePos(p.start), b = nodePos(p.end);
        svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'route' }, L.dashed);
      });

      // stations
      const r = SHAPE * 1.3;
      NODES.forEach(node => {
        const p = pos(node);
        const g = svgEl('g', { class: 'station', 'data-id': node.id }, L.nodes);
        const startColor = START_COLORS[node.id];
        svgEl('circle', { cx: p.x, cy: p.y, r, fill: startColor || '#fff', class: 'station-bg' }, g);
        const hit = svgEl('circle', { cx: p.x, cy: p.y, r: 28, class: 'station-hit' }, g);
        hit.addEventListener('click', (e) => { e.stopPropagation(); if (this.onStation) this.onStation(node.id); });
        if (node.type === 'tourist-site') {
          const sun = svgEl('g', {}, g);
          sun.innerHTML = sunPolys(p.x, p.y, r);
        }
        const shape = this.nodeShape(node, p, startColor);
        if (shape) g.appendChild(shape);
      });
    }

    nodeShape(node, p, onColor) {
      // start stations: coloured shape with a white outline, on a coloured disc
      const fill = onColor ? onColor : 'none';
      const stroke = onColor ? '#fff' : NAVY;
      const common = { fill, stroke, 'stroke-width': onColor ? 3 : 2, 'stroke-linejoin': 'round', class: 'shape' };
      const S = SHAPE;
      switch (node.shape) {
        case 'square': { const h = S * 0.7; return svgEl('rect', { ...common, x: p.x - h, y: p.y - h, width: h * 2, height: h * 2 }); }
        case 'circle': return svgEl('circle', { ...common, cx: p.x, cy: p.y, r: S * 0.8 });
        case 'triangle': return svgEl('polygon', { ...common, points: `${p.x},${p.y - S} ${p.x - S * 0.866},${p.y + S * 0.5} ${p.x + S * 0.866},${p.y + S * 0.5}` });
        case 'pentagon': {
          const pts = [];
          for (let i = 0; i < 5; i++) { const a = (Math.PI * 2 * i) / 5 - Math.PI / 2; pts.push(`${p.x + S * Math.cos(a)},${p.y + S * Math.sin(a)}`); }
          return svgEl('polygon', { ...common, points: pts.join(' ') });
        }
        case 'wild': {
          const t = svgEl('text', { x: p.x, y: p.y + 1, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 22, 'font-weight': 700, fill: onColor ? '#fff' : NAVY, class: 'wild-mark' });
          t.textContent = '?';
          return t;
        }
      }
      return null;
    }

    // Redraw everything that depends on state. Returns a promise that resolves when animation ends.
    redraw(animateId = null) {
      const { paths } = this.layers;
      paths.innerHTML = '';
      let pending = Promise.resolve();

      this.drawn.forEach(d => {
        const a = nodePos(d.from), b = nodePos(d.to);
        const line = svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: d.color, class: 'track' }, paths);
        if (d.id === animateId) {
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          line.setAttribute('stroke-dasharray', len);
          line.setAttribute('stroke-dashoffset', len);
          pending = new Promise(res => {
            const t0 = performance.now();
            const step = (t) => {
              const k = Math.min((t - t0) / 420, 1);
              line.setAttribute('stroke-dashoffset', len * Math.pow(1 - k, 3));
              if (k < 1) requestAnimationFrame(step);
              else { line.removeAttribute('stroke-dasharray'); line.removeAttribute('stroke-dashoffset'); res(); }
            };
            requestAnimationFrame(step);
          });
        }
      });

      if (this.preview) {
        const p = PATH_MAP.get(this.preview);
        const a = nodePos(p.start), b = nodePos(p.end);
        svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke: this.line.color, class: 'track preview' }, paths);
      }

      return pending;
    }

    // ---------- the human's move picker ----------
    // Marks the stations where the line currently ends, plus the station picked as FROM.
    setMarks(ends, from) {
      const layer = this.layers.hints;
      layer.innerHTML = '';
      (ends || []).forEach(id => {
        const t = nodePos(id);
        svgEl('circle', { cx: t.x, cy: t.y, r: 20, class: 'end-mark', stroke: this.line.color }, layer);
      });
      if (from != null) {
        const t = nodePos(from);
        svgEl('circle', { cx: t.x, cy: t.y, r: 21, class: 'from-mark', stroke: this.line.color }, layer);
      }
    }

    clearHints() { this.layers.hints.innerHTML = ''; }

    // Is FROM -> TO a legal move for this card? Explains why not.
    checkMove(from, to, card, isBranch) {
      const anchors = isBranch ? this.cur.visitedNodesIds : this.cur.edgeNodesIds;
      if (!anchors.includes(from)) {
        return { ok: false, reason: isBranch ? 'Start from a station that is already on your line.' : 'Start from an end of your line.' };
      }
      const pair = ALLOWED_PATHS.filter(p => (p.start === from && p.end === to) || (p.start === to && p.end === from));
      if (!pair.length) return { ok: false, reason: 'There is no route between those two stations.' };
      const blocked = this.blockedSet();
      const free = pair.filter(p => !blocked.has(p.id) && !this.cur.pathsTaken.includes(p.id));
      if (!free.length) return { ok: false, reason: 'That route is already drawn, or it crosses one you drew.' };
      if (this.cur.visitedNodesIds.includes(to)) return { ok: false, reason: 'Your line already goes through that station.' };
      const node = NODE_MAP.get(to);
      if (!(card === 'wild' || node.shape === 'wild' || node.shape === card)) {
        return { ok: false, reason: `This card needs a ${card} station (or a ? station), not a ${node.shape}.` };
      }
      return { ok: true, pathId: free[0].id };
    }

    // ---------- score pad ----------
    renderPad() {
      const s = this.scores();
      this.totalEl.textContent = s.total;
      this.root.querySelector('.sub').innerHTML = this.order.map((k, i) =>
        `<span class="pencil ${i === this.lineIdx ? 'now' : i < this.lineIdx ? 'past' : ''}" style="--c:${LINES[k].color}" title="${LINES[k].label} line"></span>`).join('');

      const rows = s.rows.map(r => {
        const l = LINES[r.key];
        const body = r.status === 'todo'
          ? `<span class="eq muted">–</span>`
          : `<span class="eq"><b>${r.max}</b><i>×</i><b>${r.zones}</b><i>+</i><b>${r.river}</b><i>=</i><b class="res">${r.score}</b></span>`;
        return `<div class="pad-row ${r.status}" style="--c:${l.color}"><span class="dot"></span><span class="lname">${l.label}</span>${body}</div>`;
      }).join('');

      const hubPill = (n, mult) => `<span class="pill"><i>${n}-line</i><b>${s.hubs[n]}</b><i>×${mult}</i></span>`;
      const k = this.tourist.length;
      const track = TOURIST_SCORES.map((v, i) => {
        const c = this.tourist[i];
        const active = i === Math.min(k, TOURIST_SCORES.length - 1) && k < TOURIST_SCORES.length;
        return `<svg viewBox="-25 -25 50 50" class="sun${c ? ' crossed' : ''}${active ? ' active' : ''}">${sunPolys(0, 0, 15.6)}<circle r="15.6" fill="${c || '#fff'}" stroke="${NAVY}" stroke-width="1.5"/><text y="1" text-anchor="middle" dominant-baseline="central" font-size="${v > 9 ? 14 : 16}" font-weight="700" fill="${c ? '#fff' : NAVY}">${v}</text></svg>`;
      }).join('');

      this.padEl.innerHTML = `
        <div class="pad-legend"><span></span><span></span><span class="eq"><em>best zone</em><i></i><em>zones</em><i></i><em>river</em><i></i><em>line</em></span></div>
        ${rows}
        <div class="pad-row hubs"><span class="dot hub-dot"></span><span class="lname">Interchanges</span><span class="eq">${hubPill(2, 2)}${hubPill(3, 5)}${hubPill(4, 9)}<i>=</i><b class="res">${s.hubPts}</b></span></div>
        <div class="pad-row tourist"><span class="dot sun-dot"></span><span class="lname">Tourist sites</span><span class="eq"><b class="res">${s.tourist}</b></span></div>
        <div class="track-row">${track}</div>`;
    }

    setWinner(on) {
      this.winner = on;
      this.root.classList.toggle('winner', on);
    }
  }

  window.NSL = { Board, LINES, orderFrom, lineStats };
})();
