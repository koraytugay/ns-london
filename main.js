/**
 * Game controller: one shared deck, two boards (you and the computer).
 * Each turn: reveal the card -> you pick a route -> the computer draws its own -> next card.
 * A line ends when the 5th pink Underground card has been played. Four lines per game.
 */
(() => {
  const { Board, LINES, orderFrom } = window.NSL;
  const $ = (id) => document.getElementById(id);
  const wait = (ms) => new Promise(r => setTimeout(r, ms));

  const human = new Board($('humanPanel'), { owner: 'human', title: 'You' });
  const cpu = new Board($('cpuPanel'), { owner: 'cpu', title: 'Computer' });

  const SHAPE_NAMES = { square: 'square', circle: 'circle', triangle: 'triangle', pentagon: 'pentagon', wild: 'any shape' };

  let deck = [], drawn = 0, pink = 0, round = 0;
  let history = [], shown = [], isBranch = false;
  let phase = 'idle';        // idle | pick | nomove | cpu | ready | roundEnd | gameEnd
  let legal = [], selected = null, fromNode = null, pendingTo = null, pendingSources = [], warnMsg = '';
  let statusHtml = '';
  let cpuTurn = Promise.resolve();

  function newDeck() {
    const cards = [];
    ['square', 'circle', 'triangle', 'pentagon', 'wild'].forEach(shape => {
      cards.push({ shape, bg: 'pink-bg' }, { shape, bg: 'lightblue-bg' });
    });
    cards.push({ shape: 'branch', bg: 'branch-bg' });
    for (let i = cards.length - 1; i > 0; i--) {   // Fisher-Yates
      const j = Math.floor(Math.random() * (i + 1));
      [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
  }

  const isPink = (c) => c.bg === 'pink-bg';
  const artCard = (c) => ({
    kind: c.bg === 'pink-bg' ? 'underground' : 'street',
    shape: c.shape === 'wild' ? 'joker' : c.shape === 'branch' ? 'switch' : c.shape,
  });
  const cardHtml = (c, cls = '') => `<div class="card ${artCard(c).kind} ${cls}">${NSLArt.artFor(artCard(c))}</div>`;

  function startRound() {
    deck = newDeck(); drawn = 0; pink = 0;
    history = []; shown = []; isBranch = false; selected = null; legal = [];
    phase = 'idle';
    statusHtml = '';
    render();
    setTimeout(() => { if (phase === 'idle') draw(); }, 700);
  }

  function newGame() {
    const seat = Math.floor(Math.random() * 4);   // your starting pencil; the computer sits one seat behind
    human.reset(orderFrom(seat)); cpu.reset(orderFrom(seat + 3));
    human.setWinner(false); cpu.setWinner(false);
    round = 0;
    startRound();
  }

  // ---------- turn flow ----------
  function draw() {
    if (shown.length) history.push(...shown);
    const first = deck[drawn++];
    if (isPink(first)) pink++;
    shown = [first];
    isBranch = false;
    if (first.shape === 'branch' && drawn < deck.length) {
      const second = deck[drawn++];
      if (isPink(second)) pink++;
      shown.push(second);
      isBranch = true;
    }
    const card = shown[shown.length - 1];
    selected = null;
    legal = human.legalMoves(card.shape, isBranch);
    if (legal.length === 0) {
      phase = 'nomove';
      setTimeout(() => { if (phase === 'nomove') confirm(); }, 1400);
    } else {
      phase = 'pick';
      fromNode = null; pendingTo = null; pendingSources = []; warnMsg = '';
      human.setMarks(pickEnds(), null);
    }
    render(true);
    cpuTurn = playComputer(cpu.aiInput(card.shape, isBranch, deck.slice(drawn), pink), isBranch);
  }

  // The computer draws as soon as the card is revealed, while you are still choosing.
  async function playComputer(input, branch) {
    const move = await think(input);
    if (move) await cpu.commit(move, branch);
  }

  // The search runs in a worker so the page stays responsive.
  // If the worker can't run, think briefly on the page instead.
  let worker = null, asked = 0;
  try { worker = new Worker('ai-worker.js'); } catch (e) { console.warn('AI worker unavailable', e); }

  function think(input) {
    const here = () => new Promise(r => setTimeout(() => r(window.NSLAI.choose(input, 150)), 40));
    if (!worker) return here();
    const id = ++asked;
    return new Promise(resolve => {
      worker.onmessage = (e) => { if (e.data.id === id) resolve(e.data.move); };
      worker.onerror = (e) => { console.warn('AI worker failed', e.message); worker = null; resolve(here()); };
      worker.postMessage({ id, input });
    });
  }

  function warn(msg) { warnMsg = msg || ''; render(); }

  const targetOf = (m) => human.cur.visitedNodesIds.includes(m.start) ? m.end : m.start;
  const sourceOf = (m) => human.cur.visitedNodesIds.includes(m.start) ? m.start : m.end;

  // The ends of your line get a ring. A Railroad Switch can start anywhere, so it shows none.
  const pickEnds = () => (isBranch ? [] : human.cur.edgeNodesIds);

  function clearPick() {
    fromNode = null; pendingTo = null; pendingSources = []; warnMsg = '';
    human.setMarks(pickEnds(), null);
  }
  function play(pathId) { selected = pathId; clearPick(); confirm(); }

  // Why can't the line reach this station? (only used for the warning)
  function whyNot(id, card) {
    if (human.cur.visitedNodesIds.includes(id)) return 'Your line already goes through that station.';
    const anchors = isBranch ? human.cur.visitedNodesIds : human.cur.edgeNodesIds;
    for (const a of anchors) {
      const r = human.checkMove(a, id, card.shape, isBranch);
      if (r.reason && !r.reason.startsWith('There is no route')) return r.reason;
    }
    return 'No route from your line reaches that station.';
  }

  // Tap where you want to GO. If only one line end can get there, that's it.
  // If more than one can, you're asked which one you start from.
  // You can also tap a start station first, then the destination.
  function onStation(id) {
    if (phase !== 'pick') return;
    const card = shown[shown.length - 1];
    const anchors = isBranch ? human.cur.visitedNodesIds : human.cur.edgeNodesIds;

    if (pendingTo != null) {
      if (pendingSources.includes(id)) {
        const m = legal.find(m => targetOf(m) === pendingTo && sourceOf(m) === id);
        return play(m.id);
      }
      const same = id === pendingTo;
      clearPick();
      if (same) return render();
    }
    if (fromNode != null) {
      if (id === fromNode) { clearPick(); return render(); }
      const r = human.checkMove(fromNode, id, card.shape, isBranch);
      if (!r.ok) return warn(r.reason);
      return play(r.pathId);
    }
    if (anchors.includes(id)) {                    // tapped a start station first
      fromNode = id; warnMsg = '';
      human.setMarks(pickEnds(), id);
      return render();
    }
    const cands = legal.filter(m => targetOf(m) === id);
    const sources = [...new Set(cands.map(sourceOf))];
    if (sources.length === 1) return play(cands[0].id);
    if (sources.length > 1) {
      pendingTo = id; pendingSources = sources; warnMsg = '';
      human.setMarks(sources, id);
      return render();
    }
    warn(whyNot(id, card));
  }

  function pass() {
    if (phase !== 'pick') return;
    selected = null; clearPick();
    confirm();
  }

  async function confirm() {
    const branch = isBranch;
    const mine = selected;
    phase = 'cpu'; selected = null;
    human.clearHints();
    render();
    if (mine) await human.commit(mine, branch);
    await cpuTurn;
    phase = 'ready';
    render();
    await wait(800);
    if (phase !== 'ready') return;
    pink >= 5 ? endRound() : draw();
  }

  function endRound() {
    human.finishLine(); cpu.finishLine();
    const h = human.results[round], c = cpu.results[round];
    const sum = `<span class="round-sum"><b style="color:${LINES[h.key].color}">${LINES[h.key].label}</b> ${h.score} <em>vs</em> <b style="color:${LINES[c.key].color}">${LINES[c.key].label}</b> ${c.score}</span>`;
    if (round < 3) {
      phase = 'roundEnd';
      statusHtml = `<strong>Line complete.</strong> ${sum}`;
    } else {
      phase = 'gameEnd';
      const a = human.scores().total, b = cpu.scores().total;
      human.setWinner(a > b); cpu.setWinner(b > a);
      const verdict = a > b ? 'You win!' : a < b ? 'The computer wins.' : "It's a tie!";
      statusHtml = `<strong class="verdict">${verdict}</strong> <span class="round-sum">${a} <em>vs</em> ${b}</span>`;
    }
    render();
  }

  function nextRound() {
    round++;
    human.nextLine(); cpu.nextLine();
    startRound();
  }

  function onMain() {
    switch (phase) {
      case 'pick': pass(); break;
      case 'roundEnd': nextRound(); break;
      case 'gameEnd': newGame(); break;
    }
  }

  // ---------- UI ----------
  function statusFor() {
    const card = shown[shown.length - 1];
    switch (phase) {
      case 'idle': return round === 0 && !history.length ? 'Get ready. You and the computer draw the same cards on your own maps.' : 'Next line starting…';
      case 'pick': {
        const target = card.shape === 'wild' ? '<strong>any station</strong>' : `a <strong>${SHAPE_NAMES[card.shape]}</strong> station`;
        const msg = pendingTo != null
          ? '<strong>Which end do you start from?</strong> Tap it.'
          : fromNode != null
            ? `Now tap ${target} to go to.`
            : `${isBranch ? 'Railroad Switch! ' : ''}Tap ${target}.`;
        return msg + (warnMsg ? `<span class="warn">${warnMsg}</span>` : '');
      }
      case 'nomove': return 'No legal route for you this turn. Skipping…';
      case 'cpu': return 'Computer is thinking…';
      case 'ready': return pink >= 5 ? 'That was the 5th Underground card. The line ends…' : 'Both lines drawn…';
      default: return statusHtml;
    }
  }

  function buttonFor() {
    switch (phase) {
      case 'idle': return ['Draw card', false];
      case 'pick': return ['Pass turn', false];
      case 'nomove': return ['Skip turn', false];
      case 'cpu': return ['…', true];
      case 'ready': return pink >= 5 ? ['Finish line', false] : ['Next card', false];
      case 'roundEnd': return [`Start ${LINES[human.order[round + 1]].label} line`, false];
      case 'gameEnd': return ['New game', false];
    }
  }

  // Revealed cards in the order they came, and which cards remain (never their order).
  function renderTrays() {
    const seen = [...history, ...shown];
    $('history').innerHTML = Array.from({ length: deck.length }, (_, i) =>
      seen[i] ? cardHtml(seen[i], i >= history.length ? 'small now' : 'small') : '<div class="slot"></div>').join('');

    const tile = (shape, bg) => {
      const gone = seen.some(c => c.shape === shape && c.bg === bg);
      const art = shape === 'wild' ? 'joker' : shape === 'branch' ? 'switch' : shape;
      const kind = shape === 'branch' ? 'switch' : bg === 'pink-bg' ? 'underground' : 'street';
      const name = `${kind} ${art}${gone ? ', already revealed' : ', still in the deck'}`;
      return `<span class="tile ${kind}${gone ? ' gone' : ''}" role="img" aria-label="${name}" title="${name}">${NSLArt.station(art)}</span>`;
    };
    const row = (label, bg) => `<b>${label}</b>${['square', 'circle', 'triangle', 'pentagon', 'wild'].map(s => tile(s, bg)).join('')}`;
    $('remaining').innerHTML = `${row('Underground', 'pink-bg')}${tile('branch', 'branch-bg')}${row('Street', 'lightblue-bg')}`;
  }

  function render(dealt = false) {
    $('roundLabel').textContent = `Line ${round + 1} of 4`;
    const h = LINES[human.order[Math.min(round, 3)]], c = LINES[cpu.order[Math.min(round, 3)]];
    $('matchup').innerHTML =
      `<span class="chip" style="--c:${h.color}"><i></i>You · ${h.label}</span><span class="chip" style="--c:${c.color}"><i></i>Computer · ${c.label}</span>`;
    $('pips').innerHTML = Array.from({ length: 5 }, (_, i) => `<span class="pip${i < pink ? ' on' : ''}"></span>`).join('');
    $('pipsLabel').textContent = `Underground ${Math.min(pink, 5)}/5`;
    $('cardsLeft').textContent = `· ${deck.length - drawn}`;

    const cardsEl = $('current');
    if (phase === 'roundEnd' || phase === 'gameEnd' || !shown.length) {
      cardsEl.innerHTML = `<div class="card back">${NSLArt.BACK}</div>`;
    } else {
      cardsEl.innerHTML = shown.map((c, i) => cardHtml(c, dealt ? `dealt d${i}` : '')).join('');
    }
    renderTrays();

    $('status').innerHTML = statusFor();
    $('status').classList.toggle('thinking', phase === 'cpu');
    const [label, disabled] = buttonFor();
    const btn = $('mainBtn');
    btn.textContent = label; btn.disabled = disabled;
    btn.classList.toggle('go', !disabled && phase !== 'pick');
    btn.classList.toggle('pass', phase === 'pick');
    document.body.dataset.phase = phase;
  }

  human.onStation = onStation;
  $('mainBtn').addEventListener('click', () => { $('mainBtn').blur(); onMain(); });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      if (phase !== 'roundEnd' && phase !== 'gameEnd') return;
      e.preventDefault();
      onMain();
    }
  });

  newGame();
})();
