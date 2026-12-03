/**
 * Board: one player's map + score pad. The computer and the human each own one.
 * Everything drawn is derived from the board state, so a redraw is always safe.
 */
(() => {
  const SVGNS = 'http://www.w3.org/2000/svg';
  const SPACING = 60, OFFSET = 30, STATION_R = 16, MAP_SIZE = 10;
  const NAVY = '#1f1a4a';

  // The four lines. The pad always shows lines in the order the player drew them.
  const LINES = {
    pink:   { key: 'pink',   label: 'Pink',   color: '#e8174f', start: 35 },
    blue:   { key: 'blue',   label: 'Blue',   color: '#14a0e6', start: 13 },
    purple: { key: 'purple', label: 'Purple', color: '#3d1d6e', start: 22 },
    green:  { key: 'green',  label: 'Green',  color: '#0a8f4a',  start: 38 },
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
        <div class="map-wrap">${NSLScenery.banner(this.title)}<svg class="map" viewBox="0 0 600 600" role="img" aria-label="${this.title} map"></svg></div>
        <div class="pad" data-pad></div>`;
      this.svg = this.root.querySelector('.map');
      this.padEl = this.root.querySelector('[data-pad]');
      this.totalEl = this.root.querySelector('[data-total]');
      this.nameEl = this.root.querySelector('.sign-name');

      this.layers = {};
      ['ground', 'river', 'dashed', 'paths', 'nodes', 'hints'].forEach(n => {
        this.layers[n] = svgEl('g', { class: `layer-${n}` }, this.svg);
      });
      this.drawBoardBase();
    }

    drawBoardBase() {
      const L = this.layers;
      NSLScenery.ground(L.ground);
      NSLScenery.river(L.river);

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
      NODES.forEach(node => {
        const p = pos(node);
        const g = svgEl('g', { class: 'station', 'data-id': node.id }, L.nodes);
        const startColor = START_COLORS[node.id];
        if (node.type === 'tourist-site') svgEl('polygon', { points: NSLScenery.star(p.x, p.y, 23, 17.5), fill: NAVY }, g);
        svgEl('circle', { cx: p.x, cy: p.y, r: STATION_R, fill: startColor || '#fff', class: startColor ? 'station-bg start' : 'station-bg' }, g);
        const hit = svgEl('circle', { cx: p.x, cy: p.y, r: 28, class: 'station-hit' }, g);
        hit.addEventListener('click', (e) => { e.stopPropagation(); if (this.onStation) this.onStation(node.id); });
        const shape = this.nodeShape(node, p, startColor);
        if (shape) g.appendChild(shape);
      });
    }

    nodeShape(node, p, onColor) {
      // outlined shape: navy on white stations, white on the coloured start stations
      const common = { fill: 'none', stroke: onColor ? '#fff' : NAVY, 'stroke-width': 3, 'stroke-linejoin': 'round', class: 'shape' };
      const ring = (n, r, dy) => Array.from({ length: n }, (_, i) => { const a = (Math.PI * 2 * i) / n - Math.PI / 2; return `${p.x + r * Math.cos(a)},${p.y + dy + r * Math.sin(a)}`; }).join(' ');
      switch (node.shape) {
        case 'square': return svgEl('rect', { ...common, x: p.x - 6.5, y: p.y - 6.5, width: 13, height: 13 });
        case 'circle': return svgEl('circle', { ...common, cx: p.x, cy: p.y, r: 7.2 });
        case 'triangle': return svgEl('polygon', { ...common, points: ring(3, 9.4, 1.6) });
        case 'pentagon': return svgEl('polygon', { ...common, points: ring(5, 8.8, .8) });
        case 'wild': {
          const t = svgEl('text', { x: p.x, y: p.y + 1, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': 23, 'font-weight': 700, fill: NAVY, class: 'wild-mark' });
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
      const casings = svgEl('g', {}, paths), colours = svgEl('g', {}, paths);

      this.drawn.forEach(d => {
        const a = nodePos(d.from), b = nodePos(d.to);
        const ends = { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
        const casing = svgEl('line', { ...ends, class: 'track-casing' }, casings);
        const line = svgEl('line', { ...ends, stroke: d.color, class: 'track' }, colours);
        const both = [casing, line];
        if (d.id === animateId) {
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          const reveal = (offset) => both.forEach(el => el.setAttribute('stroke-dashoffset', offset));
          both.forEach(el => el.setAttribute('stroke-dasharray', len));
          reveal(len);
          pending = new Promise(res => {
            const t0 = performance.now();
            const step = (t) => {
              const k = Math.min((t - t0) / 420, 1);
              reveal(len * Math.pow(1 - k, 3));
              if (k < 1) requestAnimationFrame(step);
              else { both.forEach(el => { el.removeAttribute('stroke-dasharray'); el.removeAttribute('stroke-dashoffset'); }); res(); }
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
        svgEl('circle', { cx: t.x, cy: t.y, r: 23, class: 'end-mark', stroke: this.line.color }, layer);
      });
      if (from != null) {
        const t = nodePos(from);
        svgEl('circle', { cx: t.x, cy: t.y, r: 24, class: 'from-mark', stroke: this.line.color }, layer);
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
      this.padEl.innerHTML = NSLSheet.render(s, this.order.map(k => LINES[k].color), this.tourist, TOURIST_SCORES);
    }

    setWinner(on) {
      this.winner = on;
      this.root.classList.toggle('winner', on);
      this.nameEl.textContent = on ? `${this.title} 👑` : this.title;
    }
  }

  window.NSL = { Board, LINES, orderFrom, lineStats };
})();
