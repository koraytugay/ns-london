// The yellow scoring area under the map, laid out like the paper sheet and filled in from Board.scores(). No game logic.
(() => {
  const NAVY = '#1f1a4a', RED = '#e8174f', GREEN = '#0a8f4a', SKY = '#1597d1';
  const COLS = [100, 160, 220, 280], ROWS = [14, 66, 118], TOTAL_Y = 174;

  const text = (x, y, s, size = 22, fill = NAVY) => `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="${size}" font-weight="700" fill="${fill}">${s}</text>`;
  const box = (x, y, value = '', stroke = 'none', w = 46, h = 42) => `<rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" fill="#fff" stroke="${stroke}" stroke-width="3"/>${text(x, y + h / 2 + 1, value)}`;
  const chip = (x, y, s, fill) => `<rect x="${x - 7}" y="${y - 7}" width="14" height="14" fill="${fill}"/>${text(x, y + 1, s, 16, '#fff')}`;
  const badge = (x, y, n, fill) => `<circle cx="${x}" cy="${y}" r="11" fill="${fill}"/>${text(x, y + 1, n, 15, '#fff')}`;

  // one column per line, in the order you draw them: zones x busiest zone + river
  function lines(rows, colors) {
    const icons = `<g stroke="${NAVY}" stroke-width="4.5" fill="none"><path d="M26 16v40M42 16v40M14 28h40M14 44h40"/></g>
      <circle cx="32" cy="88" r="16" fill="#fff" stroke="${NAVY}" stroke-width="4.5"/>${text(55, 72, '+', 20)}
      <rect x="12" y="130" width="40" height="24" fill="#2bb3d6"/><path d="M12 136h40M12 142h40M12 148h40" stroke="#1583b0" stroke-width="1.4"/>${badge(52, 128, 2, RED)}`;
    const cols = rows.map((r, i) => {
      const x = COLS[i], done = r.status !== 'todo';
      return `<g class="col ${r.status}">
        <rect class="col-tab" x="${x - 23}" y="1" width="46" height="8" rx="4" fill="${colors[i]}"/>
        ${box(x, ROWS[0], done ? r.zones : '')}${text(x, 61, '×', 18)}
        ${box(x, ROWS[1], done ? r.max : '')}${text(x, 113, '+', 18)}
        ${box(x, ROWS[2], done ? r.river : '')}${text(x, 167, '=', 18)}
        ${box(x, TOTAL_Y, done ? r.score : '', colors[i])}
      </g>`;
    }).join('');
    const rules = [130, 190, 250, 312].map(x => `<path d="M${x} 14V206" stroke="${RED}" stroke-width="2"/>`).join('');
    const plus = [130, 190, 250].map(x => chip(x, TOTAL_Y + 21, '+', RED)).join('');
    return icons + rules + cols + plus;
  }

  function interchanges(s) {
    return [[2, 2], [3, 5], [4, 9]].map(([n, mult], i) => {
      const y = ROWS[i] + 21;
      return `<path d="M362 ${y}v-21M362 ${y}h23" stroke="${NAVY}" stroke-width="4"/>${n > 2 ? `<path d="M362 ${y}h-23" stroke="#9ec9d6" stroke-width="4"/>` : ''}${n > 3 ? `<path d="M362 ${y}v21" stroke="${SKY}" stroke-width="4"/>` : ''}
        <circle cx="362" cy="${y}" r="11" fill="#fff" stroke="${NAVY}" stroke-width="3.5"/>${badge(384, y - 15, mult, GREEN)}
        ${text(404, y, '×', 18)}${box(448, y - 21, s.hubs[n])}${text(490, y, '=', 18)}${box(540, y - 21, s.hubs[n] * mult, GREEN)}
        ${chip(540, y + 26, i < 2 ? '+' : '=', GREEN)}`;
    }).join('');
  }

  function totals(s) {
    return `${chip(312, TOTAL_Y + 21, '=', RED)}${box(358, TOTAL_Y, s.linePts, RED)}${chip(395, TOTAL_Y + 21, '+', NAVY)}
      <polygon points="${NSLScenery.star(448, TOTAL_Y + 21, 33, 25)}" fill="${NAVY}"/><circle cx="448" cy="${TOTAL_Y + 21}" r="20" fill="#fff"/>${text(448, TOTAL_Y + 22, s.tourist, 20)}
      ${chip(498, TOTAL_Y + 21, '+', NAVY)}${box(540, TOTAL_Y, s.hubPts, GREEN)}`;
  }

  function track(tourist, values) {
    const next = Math.min(tourist.length, values.length - 1);
    return `<path d="M8 232H470" stroke="${NAVY}" stroke-width="2.5"/>` + values.map((v, i) => {
      const x = 24 + i * 43.5, crossed = tourist[i];
      return `<g class="stop${i === next && tourist.length < values.length ? ' next' : ''}"><polygon points="${NSLScenery.star(x, 262, 23, 17)}" fill="${NAVY}"/><circle cx="${x}" cy="262" r="14.5" fill="${crossed || '#fff'}"/>${text(x, 263, v, 16, crossed ? '#fff' : NAVY)}</g>`;
    }).join('');
  }

  const render = (s, colors, tourist, values) => `<svg viewBox="0 0 600 296">${lines(s.rows, colors)}${interchanges(s)}${totals(s)}${track(tourist, values)}
    <rect x="490" y="236" width="102" height="52" fill="#fff" stroke="${NAVY}" stroke-width="4"/>${text(541, 263, s.total, 30)}</svg>`;

  window.NSLSheet = { render };
})();
