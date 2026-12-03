/**
 * The computer player: honest Monte Carlo search.
 * For every legal move (and passing) it plays out the rest of the game many times
 * on shuffled decks and keeps the move with the best average final score.
 *
 * It never sees the order of the undrawn cards: the input lists them in a fixed,
 * sorted order and every playout shuffles them itself.
 * Needs NODES and ALLOWED_PATHS (data.js). Runs in a worker or on the page.
 */
(() => {
  const BUDGET_MS = 2800;   // the limit is 3 s per move; the rest covers messaging
  const TOURIST = [0, 1, 2, 4, 6, 8, 11, 14, 17, 21, 25];
  const HUB = [0, 0, 2, 5, 9];
  // playout policy weights: free routes at the new end, routes cut off, new district, randomness
  const W = { free: 0.35, cut: 0.15, zone: 1, noise: 2.5 };

  // one edge per segment (ALLOWED_PATHS lists both directions)
  const segKey = (id) => id.split('-').map(Number).sort((a, b) => a - b).join('-');
  const bySeg = new Map();
  ALLOWED_PATHS.forEach(p => {
    const k = segKey(p.id);
    if (!bySeg.has(k)) bySeg.set(k, []);
    bySeg.get(k).push(p);
  });
  const INDEX = new Map([...bySeg.keys()].map((k, i) => [k, i]));
  const EDGES = [...bySeg.values()].map(all => ({
    id: all[0].id, a: all[0].start, b: all[0].end, river: all[0].crossesRiver ? 2 : 0,
    crosses: [...new Set(all.flatMap(p => p.blocks || []).map(id => INDEX.get(segKey(id))))],
  }));
  const ADJ = NODES.map(() => []);
  EDGES.forEach((e, i) => { ADJ[e.a].push([i, e.b]); ADJ[e.b].push([i, e.a]); });

  function fullDeck() {
    const cards = [];
    ['square', 'circle', 'triangle', 'pentagon', 'wild'].forEach(s => cards.push({ s, pink: 1 }, { s, pink: 0 }));
    cards.push({ s: 'branch', pink: 0 });
    return cards;
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function block(s, i) {
    s.blocked[i] = 1;
    for (const j of EDGES[i].crosses) s.blocked[j] = 1;
  }

  function fromInput(input) {
    const s = {
      blocked: new Uint8Array(EDGES.length), visits: new Uint8Array(NODES.length), on: new Uint8Array(NODES.length),
      ends: [...new Set(input.ends)], line: [...input.line], zones: new Array(13).fill(0),
      river: 0, tourist: input.tourist, hubs: 0, done: input.done,
    };
    input.drawn.forEach(id => block(s, INDEX.get(segKey(id))));
    input.visited.forEach(id => s.visits[id]++);
    s.visits.forEach(n => { s.hubs += HUB[n]; });
    s.line.forEach(id => { s.on[id] = 1; s.zones[NODES[id].zone]++; });
    input.lineDrawn.forEach(id => { s.river += EDGES[INDEX.get(segKey(id))].river; });
    return s;
  }

  const copy = (s) => ({ ...s, blocked: s.blocked.slice(), visits: s.visits.slice(), on: s.on.slice(),
    ends: s.ends.slice(), line: s.line.slice(), zones: s.zones.slice() });

  // moves are [edge index, from, to]
  function moves(s, card, isBranch) {
    const out = [];
    for (const f of (isBranch ? s.line : s.ends)) {
      for (const [i, t] of ADJ[f]) {
        if (!s.blocked[i] && !s.on[t] && (card === 'wild' || NODES[t].shape === 'wild' || NODES[t].shape === card)) out.push([i, f, t]);
      }
    }
    return out;
  }

  function visit(s, id) {
    s.hubs += HUB[s.visits[id] + 1] - HUB[s.visits[id]];
    s.visits[id]++;
    s.on[id] = 1;
    s.line.push(id);
    s.zones[NODES[id].zone]++;
  }

  function apply(s, [i, f, t]) {
    const firstMove = s.line.length === 1;   // both ends are still the start station
    block(s, i);
    visit(s, t);
    s.river += EDGES[i].river;
    if (NODES[t].type === 'tourist-site' && s.tourist < TOURIST.length - 1) s.tourist++;
    const k = s.ends.indexOf(f);
    if (k >= 0 && !firstMove) s.ends[k] = t;
    else s.ends.push(t);
  }

  function lineScore(s) {
    let max = 0, count = 0;
    for (const z of s.zones) if (z) { count++; if (z > max) max = z; }
    return max * count + s.river;
  }

  const total = (s) => s.done + lineScore(s) + s.hubs + TOURIST[s.tourist];

  function startLine(s, start) {
    s.done += lineScore(s);
    s.line = []; s.ends = [start]; s.river = 0;
    s.on = new Uint8Array(NODES.length);
    s.zones = new Array(13).fill(0);
    visit(s, start);
  }

  // playout policy: a noisy greedy that also values open space around the new end
  function pick(s, options) {
    let max = 0, count = 0;
    for (const z of s.zones) if (z) { count++; if (z > max) max = z; }
    let best = null, bestValue = -Infinity;
    for (const move of options) {
      const [i, , t] = move, zone = NODES[t].zone, isNew = !s.zones[zone];
      let v = Math.max(max, s.zones[zone] + 1) * (count + (isNew ? 1 : 0)) - max * count
        + EDGES[i].river + HUB[s.visits[t] + 1] - HUB[s.visits[t]];
      if (NODES[t].type === 'tourist-site' && s.tourist < TOURIST.length - 1) v += TOURIST[s.tourist + 1] - TOURIST[s.tourist];
      let free = 0, cut = 0;
      for (const [j, u] of ADJ[t]) if (!s.blocked[j] && !s.on[u]) free++;
      for (const j of EDGES[i].crosses) if (!s.blocked[j]) cut++;
      v += W.free * free - W.cut * cut + (isNew ? W.zone : 0) + Math.random() * W.noise;
      if (v > bestValue) { bestValue = v; best = move; }
    }
    return best;
  }

  // play cards until the 5th Underground card ends the line
  function playRound(s, deck, pink) {
    let isBranch = false;
    for (let n = 0; pink < 5 && n < deck.length; n++) {
      const card = deck[n];
      pink += card.pink;
      if (card.s === 'branch') { isBranch = true; continue; }
      const options = moves(s, card.s, isBranch);
      if (options.length) apply(s, pick(s, options));
      isBranch = false;
    }
  }

  // Returns the path id to draw, or null to pass.
  function choose(input, budget = BUDGET_MS) {
    const deadline = performance.now() + budget;
    const root = fromInput(input);
    const options = moves(root, input.card, input.isBranch);
    if (!options.length) return null;
    let candidates = [...options, null].map(move => {
      const state = copy(root);
      if (move) apply(state, move);
      return { move, state, sum: 0, n: 0 };
    });
    const mean = (c) => c.sum / c.n;
    // Successive elimination: all candidates face the same decks, the weakest drop out
    // after each batch, and the batches double until the time is up.
    for (let samples = 8; performance.now() < deadline; samples *= 2) {
      for (let n = 0; n < samples && performance.now() < deadline; n++) {
        const decks = [shuffle(input.unseen.slice()), ...input.nextStarts.map(() => shuffle(fullDeck()))];
        for (const c of candidates) {
          const s = copy(c.state);
          playRound(s, decks[0], input.pink);
          input.nextStarts.forEach((start, i) => { startLine(s, start); playRound(s, decks[i + 1], 0); });
          c.sum += total(s);
          c.n++;
        }
      }
      candidates.sort((a, b) => mean(b) - mean(a));
      if (candidates.length > 2) candidates = candidates.slice(0, Math.ceil(candidates.length * 0.6));
    }
    const best = candidates[0].move;
    return best ? EDGES[best[0]].id : null;
  }

  self.NSLAI = { choose };
})();
