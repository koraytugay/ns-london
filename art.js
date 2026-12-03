// Card artwork (inline SVG strings), in the same flat, outlined style as the score sheet. No game logic.
(() => {
  const NAVY = '#1f1a4a', RED = '#e8174f', YELLOW = '#ffe014', SKY = '#4cc3ea', GREEN = '#0a8f4a', PURPLE = '#3d1d6e';
  const INK = `stroke="${NAVY}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
  const poly = (n, cx, cy, r) => Array.from({ length: n }, (_, i) => { const a = (Math.PI * 2 * i) / n - Math.PI / 2; return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`; }).join(' ');

  // the shape drawn exactly like the stations on the map, centred on 0,0 in a radius-50 disc
  function symbol(shape) {
    const s = `fill="none" stroke="${NAVY}" stroke-width="8" stroke-linejoin="round"`;
    switch (shape) {
      case 'circle': return `<circle r="22" ${s}/>`;
      case 'square': return `<rect x="-20" y="-20" width="40" height="40" ${s}/>`;
      case 'triangle': return `<polygon points="${poly(3, 0, 5, 29)}" ${s}/>`;
      case 'pentagon': return `<polygon points="${poly(5, 0, 2, 27)}" ${s}/>`;
      case 'joker': return `<text y="3" text-anchor="middle" dominant-baseline="central" font-size="72" font-weight="700" fill="${NAVY}">?</text>`;
      case 'switch': return `<g fill="none" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><path d="M0 28V8L-21 -13V-24" stroke="${RED}"/><path d="M0 28V8L21 -13V-24" stroke="#14a0e6"/></g><circle cy="28" r="7" fill="#fff" stroke="${NAVY}" stroke-width="4"/>`;
    }
    return '';
  }

  // a station disc with the symbol, for cards and the deck tracker
  const station = (shape) => `<svg aria-hidden="true" viewBox="-56 -56 112 112"><circle r="50" fill="#fff" stroke="${NAVY}" stroke-width="8"/>${symbol(shape)}</svg>`;

  const roundel = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${RED}" stroke-width="${r * .42}"/><rect x="${x - r * 1.6}" y="${y - r * .27}" width="${r * 3.2}" height="${r * .54}" fill="${NAVY}"/>`;
  const person = (x, y, body) => `<g ${INK}><circle cx="${x}" cy="${y}" r="6" fill="${NAVY}"/><path d="M${x - 8} ${y + 9}h16l2 22h-20z" fill="${body}"/><path d="M${x - 5} ${y + 31}l-3 17M${x + 5} ${y + 31}l3 17" fill="none"/></g>`;

  const skyline = `<g fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><path d="M10 190V96h30v94M16 108h18M16 120h18M16 132h18M150 190V84l22-14l22 14v106M150 84h44M160 90v40M172 90v40M184 90v40M50 150h30v-20h22v20M24 34q6-14 22-9q10-12 25-1q16-1 14 12zM140 52q5-10 17-7q8-9 19-1q12-1 11 10z"/></g>`;
  const street = `<g ${INK}><circle cx="26" cy="176" r="18" fill="${GREEN}"/><path d="M26 190v24"/>
      <path d="M48 214v-56q0-5 5-5h24q5 0 5 5v56z" fill="${RED}"/><path d="M52 153q13-12 26 0" fill="${RED}"/></g>
    <g fill="#fff">${[0, 1, 2, 3].flatMap(r => [0, 1, 2].map(c => `<rect x="${55 + c * 7}" y="${163 + r * 11}" width="5" height="8"/>`)).join('')}</g>
    <g ${INK}><rect x="100" y="150" width="90" height="56" rx="9" fill="${RED}"/>${[0, 1, 2, 3].map(i => `<rect x="${107 + i * 20}" y="157" width="14" height="14" fill="#fff"/><rect x="${107 + i * 20}" y="180" width="14" height="14" fill="#fff"/>`).join('')}<circle cx="120" cy="208" r="9" fill="${NAVY}"/><circle cx="170" cy="208" r="9" fill="${NAVY}"/></g>`;
  const train = `<g ${INK}><rect x="-14" y="150" width="152" height="58" rx="18" fill="#fff"/><path d="M-14 187h152" stroke="${RED}" stroke-width="9"/>${[8, 48, 88].map(x => `<rect x="${x}" y="161" width="28" height="17" rx="4" fill="${SKY}"/>`).join('')}<circle cx="30" cy="211" r="8" fill="${NAVY}"/><circle cx="100" cy="211" r="8" fill="${NAVY}"/></g>
    ${person(158, 160, PURPLE)}${person(184, 165, GREEN)}`;

  const face = (c) => {
    const under = c.kind === 'underground', swap = c.shape === 'switch';
    const sky = under ? RED : swap ? PURPLE : SKY;
    const label = swap ? 'SWITCH' : under ? 'UNDERGROUND' : 'STREET';
    return `<rect width="200" height="280" fill="${sky}"/>
      ${under ? `<rect y="132" width="200" height="90" fill="${YELLOW}"/><path d="M0 132H200" ${INK}/>` : skyline}
      ${under ? train : street}
      <rect y="216" width="200" height="8" fill="${under ? NAVY : '#1597d1'}"/>
      <rect y="222" width="200" height="58" fill="${YELLOW}"/><path d="M0 222H200" ${INK}/>
      ${under ? roundel(27, 251, 10) : ''}
      <text x="${under ? 120 : 100}" y="252" text-anchor="middle" dominant-baseline="central" font-size="${under ? 16 : 25}" font-weight="700" letter-spacing="1" fill="${NAVY}">${label}</text>
      <g transform="translate(100 82) scale(1.28)"><circle r="50" fill="#fff" stroke="${NAVY}" stroke-width="7"/>${symbol(c.shape)}</g>`;
  };

  const artCache = new Map();
  const artFor = (c) => {
    const key = `${c.kind}:${c.shape}`;
    if (!artCache.has(key)) artCache.set(key, `<svg aria-hidden="true" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice">${face(c)}</svg>`);
    return artCache.get(key);
  };
  const BACK = `<svg aria-hidden="true" viewBox="0 0 200 280" preserveAspectRatio="xMidYMid slice"><rect width="200" height="280" fill="${SKY}"/>${skyline}<rect y="190" width="200" height="90" fill="${YELLOW}"/><path d="M0 190H200" ${INK}/>${roundel(100, 120, 42)}<text x="100" y="236" text-anchor="middle" font-size="24" font-weight="700" fill="${NAVY}">NEXT STATION</text></svg>`;

  window.NSLArt = { artFor, station, BACK };
})();
