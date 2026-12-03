// The look of the paper score sheet, drawn in SVG: banner, map base, river and tourist stars. No game logic.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const NAVY = '#1f1a4a', YELLOW = '#ffe014', SKY = '#4cc3ea', RED = '#e8174f', GREEN = '#0a8f4a', PURPLE = '#3d1d6e';
  const add = (parent, tag, attrs) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return parent.appendChild(e);
  };

  // eight-pointed tourist star
  const star = (cx, cy, outer, inner) => Array.from({ length: 16 }, (_, i) => {
    const a = i * Math.PI / 8, r = i % 2 ? inner : outer;
    return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

  const roundel = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff" stroke="${RED}" stroke-width="${r * .42}"/><rect x="${x - r * 1.65}" y="${y - r * .27}" width="${r * 3.3}" height="${r * .54}" fill="${NAVY}"/>`;

  function banner(title) {
    const ink = `stroke="${NAVY}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"`;
    const phoneGlass = Array.from({ length: 18 }, (_, i) => `<rect x="${53 + (i % 3) * 7.5}" y="${43 + Math.floor(i / 3) * 9}" width="5.5" height="7" fill="#fff"/>`).join('');
    const busWindows = (y) => [0, 1, 2, 3].map(i => `<rect x="${540 + i * 15}" y="${y}" width="11" height="11" fill="#fff" ${ink}/>`).join('');
    return `<svg class="banner" viewBox="0 0 600 112" aria-hidden="true">
      <rect width="600" height="112" fill="${SKY}"/>
      <g fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round">
        <path d="M122 96V42h34v54M127 50h24M127 58h24M127 66h24M127 74h24M170 18l14 20M184 18l-14 20M186 18l14 20M200 18l-14 20M202 18l14 20M216 18l-14 20"/>
        <path d="M268 28V14h22v8h26v14M346 24q4-12 20-9q9-11 24-1q15-2 14 10z"/>
        <path d="M470 96V38l42-18l42 18v58M470 38h84M482 44v42M494 44v42M530 44v42M542 44v42M500 22q12-16 24 0"/><circle cx="512" cy="58" r="6"/>
      </g>
      <g ${ink} fill="${GREEN}"><circle cx="16" cy="30" r="24"/><circle cx="590" cy="24" r="26"/><circle cx="560" cy="40" r="15"/></g>
      <path d="M205 96l32-84h26l32 84z" fill="${PURPLE}"/><path d="M262 96q8-30 34-22q14-18 34 0q26-8 30 22z" fill="${GREEN}"/>
      <g ${ink}><path d="M40 96V32q0-6 6-6h32q6 0 6 6v64z" fill="${RED}"/><path d="M46 26q16-14 32 0" fill="${RED}"/></g>${phoneGlass}
      <g ${ink} fill="none"><path d="M141 28V96"/><path d="M122 28q19-26 38 0z" fill="${YELLOW}"/>
        <circle cx="113" cy="34" r="6.5" fill="${NAVY}"/><path d="M104 45h19l2 25h-23z" fill="#fff"/><path d="M114 46v18M107 70l-6 26M119 70l6 26M104 48l-12 20"/><rect x="84" y="68" width="16" height="12" fill="${SKY}"/>
        <circle cx="151" cy="65" r="5" fill="${NAVY}"/><rect x="145" y="72" width="13" height="16" rx="5" fill="${RED}"/><path d="M148 88l-4 9M155 88l4 9"/>
        <circle cx="474" cy="34" r="6" fill="${NAVY}"/><path d="M468 44h12l3 20h-16z" fill="#fff"/><path d="M468 64h15l5 14h-22z" fill="${GREEN}"/><path d="M473 78l-5 18M481 78l6 18M479 47l12-10l-8-7M486 58l12 12"/><rect x="494" y="70" width="12" height="22" rx="2" transform="rotate(-22 500 81)" fill="${YELLOW}"/>
      </g>
      <g ${ink}><rect x="531" y="46" width="72" height="42" rx="7" fill="${RED}"/>${busWindows(51)}${busWindows(69)}<circle cx="546" cy="90" r="7" fill="${NAVY}"/><circle cx="586" cy="90" r="7" fill="${NAVY}"/></g>
      <rect x="180" y="86" width="268" height="18" fill="${NAVY}"/>
      <g ${ink}><path d="M196 74v14M432 74v14" fill="none"/><rect x="168" y="33" width="292" height="43" fill="${YELLOW}"/><rect x="220" y="33" width="176" height="43" fill="#fff"/></g>
      ${roundel(194, 54.5, 12)}
      <text class="sign-name" x="308" y="56" text-anchor="middle" dominant-baseline="central">${title}</text>
      <text class="sign-score" data-total x="428" y="56" text-anchor="middle" dominant-baseline="central">0</text>
      <rect y="96" width="600" height="16" fill="${SKY}"/><path d="M0 97H600" stroke="${NAVY}" stroke-width="2.5"/><rect y="101" width="600" height="7" fill="#1597d1"/><rect y="108" width="600" height="4" fill="${NAVY}"/>
    </svg>`;
  }

  function ground(layer) {
    add(layer, 'rect', { width: 600, height: 600, fill: '#fdfcfd' });
    add(layer, 'path', { class: 'zone-line', d: 'M180 0V600M420 0V600M0 180H600M0 420H600M0 60H60V0M540 0V60H600M0 540H60V600M540 600V540H600' });
  }

  function river(layer) {
    const d = 'M-5 235H152Q163 235 171 243L222 294Q230 302 233 316Q238 350 266 350H330Q338 350 344 344L388 301Q396 293 408 293H605';
    ['water', 'stripe-outer', 'stripe-gap', 'stripe-mid'].forEach(k => add(layer, 'path', { d, class: `river ${k}` }));
  }

  window.NSLScenery = { banner, ground, river, star };
})();
