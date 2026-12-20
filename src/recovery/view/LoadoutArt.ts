/**
 * Expedition kit plates. One transparent 240-unit square per illustration.
 * The small icons and the inspection view share the same drawing.
 */
const ink = '#101821', black = '#060d15', edge = '#f8ffff', signal = '#ffdf27';
const satin = 'x2="24%" y2="100%"';
const diagonal = 'x2="75%" y2="100%"';
const cylinder = 'x2="100%" y2="0"';

// A few abrupt changes in value give folded metal its light-catching bevels.
const finishes = {
  shell: [diagonal, 'ffffff e5edf0 cdd7d8 a2b3bf'],
  alloy: [diagonal, '8097a5 f8ffff bcd0da 758995 536274'],
  chrome: [cylinder, '344455 92a8b6 f6fffe c5d0d6 7a8e9b 33424e 98a9af'],
  bevel: [satin, 'ffffff d5e4e8 8b9ea5 506074 233142 192230 91a6b0'],
  graphite: [diagonal, '667989 394a5b 2a3642 141c26'],
  carbon: [satin, '344453 17212b 10151f 050911'],
  barrel: [cylinder, '0a101a 3e5262 647789 293747 171e28 101722 233444'],
  hazard: [diagonal, 'fff293 ffdb19 f9bd02 e58905'],
  brass: [cylinder, '99551b ffcc53 fff09c ffb919 b76911 613719'],
  tangerine: [diagonal, 'ffca67 ff8537 f15a23 bd331a'],
  coral: [satin, 'ff8357 f84229 c52218 901420'],
  mint: [diagonal, 'daffcf 78f9bb 1fd491 13877a'],
  tank: [cylinder, '096970 2ac7c6 7ff9e0 2dd7cc 0bb0b9 087993 0b5569'],
  leaf: [diagonal, 'ffffad c3ff4e 63de41 15974f'],
  sample: [cylinder, '116d74 199c83 1c745a 0c484a 114051 12343a 258b87'],
  optic: [diagonal, '91faff 0b6d8e 083052 0b1327 143c60 2bfaff'],
  blue: [cylinder, '095481 159cca 71f0ff 24c8fb 0f89ce 0b4b95 0b396a'],
  cedar: [satin, 'efb26b bc6b37 7a361f 452526'],
  straw: [diagonal, 'fff7bc ffd86a eea629 bb5c14'],
  clay: [diagonal, 'ffbe80 f07d4a c7492e 972e20'],
} as const;
type Paint = keyof typeof finishes | 'none' | `#${string}`;
function paint(color: Paint) {
  return color in finishes ? `url(#~${color})` : color;
}
function gradient(id: keyof typeof finishes) {
  const [direction, colors] = finishes[id];
  const stops = colors.split(' ').map((value, i, all) =>
    `<stop offset="${Math.round(100 * i / (all.length - 1))}%" stop-color="#${value}"/>`);
  return `<linearGradient id="~${id}" ${direction}>${stops.join('')}</linearGradient>`;
}
function p(d: string, fill: Paint, stroke: Paint = 'none', width = 1) {
  return `<path d="${d}" fill="${paint(fill)}" stroke="${paint(stroke)}" stroke-width="${width}"/>`;
}
function l(d: string, stroke: Paint, width = 1.5) {
  return p(d, 'none', stroke, width);
}
function oval(x: number, y: number, w: number, h: number, fill: Paint, stroke: Paint = 'none', width = 1) {
  return `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${h}" fill="${paint(fill)}" stroke="${paint(stroke)}" stroke-width="${width}"/>`;
}
function box(x: number, y: number, w: number, h: number, fill: Paint, r = 0) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${paint(fill)}"/>`;
}
function g(transform: string, ...parts: string[]) {
  return `<g transform="${transform}">${parts.join('')}</g>`;
}
function parts(...shapes: string[]) {
  return shapes.join('');
}
function repeat(n: number, draw: (i: number) => string) {
  return Array.from({ length: n }, (_, i) => draw(i)).join('');
}
function bolt(x: number, y: number, r = 3) {
  return oval(x, y, r, r, 'bevel', ink) + oval(x, y, r * .46, r * .46, black);
}
function caution(x: number, y: number, w: number, h: number) {
  return g(`translate(${x} ${y}) scale(${w / 36} ${h / 7})`,
    box(0, 0, 36, 7, signal), p('M2 7l5-7h5L7 7zm10 0 5-7h5l-5 7zm10 0 5-7h5l-5 7z', ink));
}
function vents(x: number, y: number, w: number, n: number, step = 6) {
  return repeat(n, i => box(x, y + i * step + 1, w, 3.8, '#63717a', 1.8)
    + box(x, y + i * step, w, 3.8, black, 1.8));
}
function dial(x: number, y: number, r: number) {
  return g(`translate(${x} ${y}) scale(${r / 16})`,
    oval(0, 0, 17, 6.5, black), box(-16, -12, 32, 12, 'barrel'),
    repeat(8, i => l(`M${i * 4 - 14} -9v11`, ink, 1.7)),
    oval(0, -11, 16, 6.5, 'graphite', '#92a2b2'), oval(0, -11, 11, 4, ink),
    l('M-9-9l-6 2', signal, 3));
}

function surveyor() {
  // Levelling ring and the trunnion between the feet and the instrument.
  const mount = g('translate(118 184)',
    oval(0, 13, 65, 22, ink), box(-65, 2, 130, 10, 'barrel'),
    repeat(21, i => {
      const x = i * 6 - 60;
      const y = Math.round(21 * Math.sqrt(1 - (x / 65) ** 2));
      return l(`M${x} ${y}v10`, '#60707d', 2.2);
    }),
    oval(0, 2, 65, 22, 'graphite', black, 2), oval(0, -2, 65, 22, 'bevel', edge),
    oval(0, -3, 58, 18, 'graphite'), oval(0, -5, 46, 15, black),
    oval(0, -10, 43, 16, 'brass'), box(-43, -19, 86, 10, 'brass'),
    oval(0, -18, 43, 15, '#6b471b'), box(-31, -37, 62, 17, 'barrel'),
    oval(0, -20, 31, 10, 'barrel'), l('M-48 12q12 5 23 5', signal, 4),
    dial(47, 7, 11), dial(-44, 8, 11));

  const housing = g('translate(0 -2)',
    p('M22 66L132 31L216 61V139L204 151L107 185L31 155L22 142Z', 'carbon', ink, 3),
    p('M22 66L131 30L216 61L107 99Z', 'shell', edge, 1.5),
    p('M22 66L107 99V185L31 155L22 142Z', 'hazard'),
    p('M107 99L216 61V136L203 148L107 182Z', '#ab6e12'),
    p('M111 103L213 67V134L203 144L111 176Z', 'hazard'),
    p('M27 76L96 103V172L33 147L27 137Z', 'graphite', '#ffe968', 2),
    p('M31 154L107 181L205 146V153L108 189L30 159Z', 'carbon', ink),
    l('M31 154L107 182L205 147', '#9aabac'),
    l('M24 67L106 99L214 62', edge, 2),
    l('M108 100V178', '#ffeb67', 2),
    p('M149 36L190 52L83 87L42 74Z', '#617589'),
    p('M142 35L183 50L78 85L36 70Z', 'alloy'),
    p('M29 64L63 53L139 81L108 92Z', 'hazard'),
    p('M140 35L166 45L89 71L61 60Z', black),
    // Open carry handle over the optical bridge.
    p('M55 67V43L66 33L135 11L161 21L168 29V54L152 60V37L83 59V75Z', 'carbon', ink, 2),
    p('M55 42L66 32L134 10L157 18L83 44L77 51Z', 'shell', edge),
    p('M55 42L77 51V79L55 69Z', 'alloy'),
    p('M77 51L83 43L157 18L168 25V54L155 59V36L91 58V74L77 79Z', 'hazard'),
    l('M78 51L84 45L157 20', '#fffaa1', 2),
    g('matrix(1 -.34 0 1 95 42)', caution(0, 0, 43, 6)),
    bolt(64, 58), bolt(84, 64), bolt(161, 30));

  const control = g('matrix(1 .38 0 1 29 80)',
    box(5, 4, 56, 34, ink, 3), box(8, 7, 50, 27, '#183e4c', 2),
    l('M12 29V12H53M12 21H15M22 12v3M31 12v3M40 12v3', '#6de4ea', 1),
    l('M19 28l8-9 6 4 7-5 8 5', '#91ffff', 2.6),
    oval(49, 24, 2.5, 2.5, signal), vents(7, 44, 30, 3), dial(51, 54, 10),
    bolt(1, 1, 2.5), bolt(63, 65, 2.5));
  // Knurled focus barrel and dichroic front element.
  const scope = g('matrix(1 -.305 0 1 152 127)',
    oval(0, 1, 36, 36, '#745011'), oval(0, -2, 34, 36, 'barrel', ink, 2),
    p('M-10-36L18-31L28 40L-12 30Q-53-8-10-36Z', 'carbon'),
    oval(3, 0, 33, 36, 'alloy'), oval(6, 2, 33, 36, ink),
    oval(11, 5, 33, 36, 'barrel', '#a6b6bd'),
    repeat(11, i => g(`rotate(${i * 14 - 60} 11 5)`, l('M-21 4L-14 10', '#899398', 1.6))),
    oval(19, 10, 33, 36, 'bevel', ink, 1.8),
    oval(19, 10, 29.5, 32.5, '#192331', '#fbcf13', 2),
    oval(19, 10, 24.5, 27, 'optic', black, 2.8),
    oval(19, 10, 16.5, 18.5, '#071326', '#56a1be'),
    oval(19, 10, 10, 11, 'optic'), oval(19, 10, 6, 6, '#051325'),
    p('M-2 10Q-2-14 22-15L12 1Z', '#c7ffff'), oval(7, -3, 3, 3.3, edge),
    l('M25 32Q36 28 39 17', '#83ffff', 2.7), oval(32, 20, 2, 2, edge));
  return g('translate(1 5)', mount, housing, control, scope,
    g('matrix(1 -.34 0 1 204 90)', oval(0, 0, 12, 13, 'barrel', ink),
      oval(4, 2, 10, 11, 'bevel'), oval(4, 2, 8, 9, black),
      oval(5, 1, 5, 5, '#ff3e21'), oval(4, 0, 2.6, 2.6, '#fff6cc')),
    bolt(203, 128), bolt(119, 164));
}

function botany() {
  const cradle = parts(
    l('M71 64H50Q38 64 38 77V122Q38 144 66 148', black, 13),
    l('M71 62H50Q38 62 38 77V122Q38 142 66 146', '#6b7a83', 8),
    l('M60 61H50Q36 61 36 77V114', '#dae6e8', 1.6),
    box(29, 83, 18, 30, 'barrel', 4), box(29, 86, 18, 5, 'brass'),
    p('M136 29L163 23L197 35L206 50V140L183 167H146Z', 'carbon', ink, 3),
    p('M138 30L163 23L197 35L176 44Z', 'shell', edge),
    p('M176 44L197 35L205 50V128L176 138Z', 'mint'),
    l('M176 45L196 36L204 49', edge),
    g('matrix(1 -.36 0 1 180 58)', vents(0, 0, 20, 6), box(2, 43, 16, 22, ink, 3),
      repeat(3, i => box(5, 46 + 6 * i, 10, 3, i === 0 ? signal : '#69ffdd'))),
    bolt(187, 50), bolt(192, 127),
    p('M154 70L168 65V130L154 145Z', 'chrome'));

  const jar = g('translate(106 0)',
    box(-49, 36, 98, 103, 'sample'),
    oval(0, 135, 49, 15, '#21786a'), oval(0, 138, 36, 10, '#0b393c'),
    l('M-48 72V127Q-48 146 0 146T48 125V74', '#7ce5d1'),
    p('M-35 75Q-18 69 3 71T45 71V129Q28 141-1 139T-44 128Z', '#18ae7c30'),
    p('M-11 133C-43 95-4 85 21 58C38 95 30 122-11 133Z', 'leaf', '#dfff9b', 1.3),
    p('M-11 133Q-8 105 21 58C20 96 33 111-11 133Z', '#1e9f5d'),
    l('M-14 140Q-10 107 20 62M-5 113L-11 97M-5 113L15 100M5 93L14 88M0 102L-2 90', '#deff9a', 2.2),
    p('M-12 133Q-35 132-36 106Q-18 112-12 133', '#7ddd69'),
    l('M-12 133L-31 113', '#ebffb1'),
    oval(-29, 83, 2, 2, '#d6ffed'), oval(1, 127, 1.6, 1.6, edge),
    oval(-18, 69, 3.2, 3.2, 'none', '#9afdda'),
    p('M-45 42L-29 50L-33 121L-44 110Z', '#c1fffe40'),
    p('M-42 46L-35 49L-36 92L-42 84Z', '#dcffffb8'),
    l('M40 56V125', '#a0ffde', 1),
    repeat(7, i => l(`M40 ${71 + i * 8}h${i % 3 === 0 ? -9 : -5}`, '#e9fff9', 1.4)),
    oval(0, 39, 54, 17, black), box(-54, 29, 108, 12, 'barrel'),
    oval(0, 29, 54, 17, 'graphite', '#99b8bb'),
    l('M-48 41Q-23 56 27 49', '#65ecc5', 3),
    oval(0, 28, 52, 15, 'tank'), box(-52, 22, 104, 8, 'tank'),
    oval(0, 22, 52, 15, 'shell', edge), oval(0, 21, 34, 10, 'bevel', '#809b9a'),
    oval(0, 20, 28, 8, 'carbon'), oval(0, 19, 21, 5, '#42eaba'),
    repeat(8, i => l(`M${-28 + 6 * i} 37v5`, '#0a544d', 1.8)),
    p('M-51 131Q-40 145 0 145T51 131L53 147Q33 162-23 155L-53 144Z', 'barrel', ink),
    l('M-49 139Q-7 160 48 139', '#89fae9', 2.5));

  const base = parts(
    p('M45 133L57 130Q89 157 161 135L193 120L205 131V180L186 200L130 221L51 204L36 187V148Z', 'carbon', ink, 3),
    p('M37 149L45 133Q81 162 154 143L195 122L203 132L133 167Z', 'shell', edge),
    p('M37 150L132 167V211L52 198L37 184Z', 'mint'),
    p('M132 167L204 132V175L187 192L132 212Z', '#12716b'),
    l('M133 168V210M37 151L131 167L204 132', '#afffee', 2),
    g('matrix(1 .18 0 1 42 155)', box(4, 2, 72, 28, 'graphite', 5),
      box(7, 5, 66, 21, black, 3),
      repeat(8, i => box(12 + i * 5, 9 + (i * 5) % 11, 3.5, 14 - (i * 5) % 11, '#78ebbf')),
      oval(62, 15, 6, 6, 'hazard'), bolt(84, 7), bolt(84, 30)),
    g('matrix(1 -.46 0 1 140 167)', vents(0, 0, 40, 3), caution(0, 22, 33, 6),
      bolt(52, 7), bolt(46, 27)),
    l('M51 201L132 215L185 195', '#647681', 2));
  return g('translate(-1 6) rotate(9 120 124)', cradle, jar, base);
}

function relay() {
  const aerial = g('translate(144 79)',
    box(-5, -73, 10, 69, 'barrel', 5), box(-5, -69, 10, 6, 'brass'),
    box(-8, -36, 16, 32, 'barrel', 4),
    repeat(5, i => box(-9, -33 + i * 5, 18, 3, 'chrome', 1.5)));
  const casework = parts(
    p('M48 76L83 58L189 75L193 87V186L159 215L137 220L47 203L39 187V88Z', 'carbon', ink, 4),
    p('M43 81L78 58L189 75L151 101Z', 'shell', edge, 1.5),
    p('M44 84L150 103V214L52 197L42 188Z', 'tangerine'),
    p('M152 101L190 76V185L152 213Z', '#8c301b'),
    l('M44 83L150 102L189 76M150 103V212', '#ffdb81', 2),
    p('M39 81L52 70L69 74L62 84V98L39 95Z', 'graphite', ink, 1.5),
    p('M133 93L164 73L192 75V92L170 107L158 102V120L136 114Z', 'graphite', ink),
    l('M137 94L158 98L190 76', '#b5c5cb'),
    p('M40 182L61 186L66 196L129 207L137 197L155 201L191 177V191L151 221L48 204L40 196Z', 'carbon', ink),
    l('M42 184L60 187L66 197L129 208L138 198L154 202L188 178', '#8195a1'),
    g('matrix(1 -.68 0 1 158 112)',
      box(0, 0, 29, 75, 'graphite', 5), box(4, 5, 21, 14, 'hazard', 4),
      box(4, 24, 21, 45, ink, 4), box(6, 25, 19, 40, 'tangerine', 4), vents(9, 33, 13, 4)),
    g('matrix(1 .18 0 1 47 89)',
      box(0, 10, 93, 37, '#783322', 5), box(1, 9, 92, 36, 'carbon', 5),
      box(8, 14, 76, 25, '#134152', 3),
      l('M14 32H66M14 19H66M26 19V32M38 19V32M50 19V32', '#387584', .9),
      l('M14 27H22L26 23L30 30L36 16L40 35L45 23L49 27H63', '#89fff4', 1.9),
      repeat(3, i => box(71, 19 + i * 6, 8, 3, i ? '#92fff5' : signal)),
      box(4, 51, 57, 43, '#912715', 5), box(4, 50, 57, 42, 'graphite', 5),
      vents(8, 54, 48, 6),
      repeat(4, i => box(68, 49 + i * 12, 19, 10, black, 2.5)
        + box(69, 49 + i * 12, 17, 8, i === 0 ? 'hazard' : 'bevel', 2.5)),
      caution(18, 97, 33, 5), bolt(5, 3), bolt(84, 4), bolt(61, 98)),
    bolt(148, 108), bolt(51, 194), bolt(144, 209));
  const controls = parts(
    dial(75, 77, 17), dial(112, 84, 14),
    oval(146, 86, 17, 7, 'carbon'), box(130, 76, 32, 10, 'barrel'), oval(146, 76, 16, 6, 'bevel'),
    l('M80 72V43Q80 33 90 34L131 40V62', ink, 8),
    l('M77 70V43Q77 31 90 31L133 38V55', '#8facca', 2),
    p('M89 27L128 33V44L89 38Z', 'graphite'), l('M91 29L126 34', edge),
    aerial, bolt(145, 85, 2));
  return g('translate(5 0) rotate(12 120 133)', casework, controls);
}

function boots() {
  const outsole = parts(
    p('M3 138L144 110L158 121L160 143L153 151L148 150L139 154L139 159L124 164L115 160L97 167L95 173L79 178L73 175L65 182L47 181L43 177L27 178L20 173L12 171L4 161Z', 'carbon', black, 2),
    p('M3 141L32 146L76 147L156 118V139L85 166L61 170L27 167L5 158Z', 'alloy', ink, 1.5),
    p('M71 156L110 141L119 142L154 128V133L126 145L99 150L72 162Z', 'hazard'),
    p('M4 147Q33 166 73 156V163Q44 171 5 155Z', ink),
    l('M11 162L12 168M25 167L26 172M43 170V177M64 170L65 177M78 166V172M94 161V166M119 151L122 158M138 144V153M150 140V146', '#536170', 3));

  const upper = parts(
    p('M7 137Q5 114 30 105L60 92L76 67L76 23L119 12L144 26L145 81L156 114L155 126L122 139L105 140L74 154Q29 167 5 147Z', 'graphite', ink, 2.6),
    p('M36 106L64 89L75 57L104 63L116 103L62 138Z', 'alloy'),
    p('M63 100L80 64L111 44L137 39L146 94L138 113L100 130L81 122L91 100Z', 'carbon'),
    p('M118 58L142 47L146 82L134 89L128 104L147 96L152 110L122 127L103 123L112 83Z', 'graphite', '#647380'),
    l('M125 65L138 59M124 73L139 67M122 80L140 72', '#728393', 2.7),
    p('M104 126L133 100L148 94L149 102L133 111L117 129Z', 'hazard', ink),
    p('M141 86L150 81L157 112L154 118L146 113Z', 'alloy', ink),
    p('M97 114L106 103L125 94L113 106L104 124L88 127Z', '#e8efed', ink),
    bolt(119, 82), bolt(139, 120),
    p('M79 62L63 46L66 25L91 19L105 39L103 66Z', 'graphite', ink, 2),
    p('M69 22Q66 3 104 5L140 9L146 22L146 45L99 62L83 49L69 49Z', 'graphite', ink, 2),
    oval(106, 21, 40, 16, 'bevel', '#dddeda', 1.2),
    oval(106, 20, 32, 11, black), oval(105, 16, 24, 6, '#182431'),
    p('M123 32L121 12L132 2L143 5L144 27L134 42L125 43Z', 'hazard', ink),
    p('M126 15L137 8L137 26L129 35Z', ink),
    p('M110 33L143 23V42L110 55Z', '#435463', ink),
    l('M112 36L139 28M112 46L139 36', '#82919d', 2.8),
    p('M64 19L83 21L104 39L110 74L100 99L65 122L29 111L44 85L55 73L62 58L58 41Z', 'carbon', ink, 2.5),
    p('M64 21L86 23L101 39L74 35Z', 'alloy'), p('M71 28L90 31L95 50L73 47Z', '#586979'),
    p('M77 28L85 29L90 49L81 48Z', 'hazard'));

  const laces = parts(
    ...[[69, 51, 104, 60], [66, 64, 103, 74], [59, 77, 98, 88], [50, 90, 90, 101], [39, 102, 77, 114]]
      .map(([x, y, u, v], i, eyelets) => {
        const [a, b, c, d] = eyelets[i + 1] ?? [x, y, u, v];
        const cord = `M${x} ${y}L${c} ${d}M${u} ${v}L${a} ${b}`;
        return bolt(x, y, 4.5) + bolt(u, v, 4.5) + l(cord, ink, 5.7) + l(cord, '#f5d35d', 2.9);
      }),
    p('M6 122Q19 102 46 107Q72 111 82 136L75 150Q31 166 4 146Z', 'graphite', ink, 2),
    p('M8 118Q26 100 54 112L73 127Q39 110 13 129L5 141Z', 'shell'),
    p('M12 127Q47 108 73 127L80 135L76 141Q56 128 14 135Z', 'alloy'),
    l('M10 144Q29 154 59 149L72 144', '#83959b', 2),
    p('M70 132L82 123L100 125L137 122L154 113L155 124L120 139L103 138L73 151Z', 'carbon', ink),
    l('M78 138L86 132L102 133L128 128', '#526578', 2.5), bolt(87, 131));
  const boot = outsole + upper + laces;
  return g('translate(8 15) scale(.92)', boot)
    + g('translate(70 41)', boot);
}

function irrigator() {
  // A curved stainless lance, with a flared brass shower rose at the tip.
  const lance = g('translate(8 0) scale(.95 1)',
    l('M103 171Q73 171 67 149L35 84', ink, 22),
    l('M103 169Q74 169 67 149L35 84', '#718998', 15),
    l('M102 166Q75 168 64 150L31 84', '#e2f4fa', 6),
    g('rotate(-29 37 86)',
      box(24, 70, 26, 33, 'barrel', 5), box(24, 91, 26, 8, 'brass'),
      p('M11 61L63 61L48 84H26Z', 'brass', ink, 2),
      oval(37, 61, 28, 10, 'barrel', ink, 2), oval(37, 58, 28, 10, 'alloy', edge),
      oval(37, 58, 23, 7.5, 'graphite'),
      repeat(5, i => oval(20 + 8 * i, 57, 2, 1.5, black)),
      repeat(4, i => oval(24 + 8 * i, 61, 2, 1.5, black))));
  const handle = parts(
    l('M175 77H203Q223 77 221 103L216 141Q214 154 182 164', ink, 18),
    l('M175 74H204Q224 74 221 102L216 141Q214 154 182 164', '#536c79', 11),
    l('M182 69H203Q226 69 225 97', edge, 2.3),
    g('rotate(7 220 115)', box(209, 92, 24, 51, 'barrel', 6),
      repeat(4, i => box(210, 99 + 10 * i, 21, 4, ink, 2)), box(209, 89, 23, 6, 'brass', 2)));
  const vessel = g('translate(132 0)',
    oval(0, 192, 62, 24, 'carbon', ink, 2), box(-62, 176, 124, 17, 'barrel'),
    oval(0, 182, 62, 24, 'tank', ink, 1.5), box(-62, 94, 124, 90, 'tank'),
    p('M-62 99Q-63 56 0 56Q62 56 62 99Z', 'tank'),
    l('M-62 182V98Q-63 62 0 57', '#c2ffff', 1.6),
    l('M-48 92Q-44 77-23 72', '#c3fff8', 5),
    l('M-55 108V160', '#7dffee', 2.6),
    p('M-62 155C-61 189 61 189 62 155V173C61 206-61 206-62 173Z', 'barrel', ink),
    l('M-62 156C-61 189 61 189 62 156', '#bac9d3', 2),
    p('M-62 90C-61 122 61 122 62 90V98C61 130-61 130-62 98Z', 'chrome', ink),
    box(12, 115, 22, 59, 'carbon', 10), box(16, 120, 14, 49, '#174353', 7),
    box(17, 132, 12, 36, 'blue', 5), l('M18 133H29', '#d7ffff', 2),
    repeat(6, i => l(`M39 ${119 + i * 8}h${i % 2 ? 6 : 10}`, edge, 2)),
    g('matrix(1 .13 0 1 -24 177)', caution(0, 6, 38, 7)),
    bolt(-44, 180), bolt(42, 182),
    oval(0, 64, 35, 12, ink), box(-35, 55, 70, 9, 'barrel'),
    oval(0, 55, 35, 12, 'bevel', edge),
    oval(0, 51, 30, 10, 'brass'), box(-30, 44, 60, 7, 'brass'),
    oval(0, 44, 30, 10, 'graphite', ink), oval(0, 43, 20, 6, black),
    box(-8, 19, 16, 24, 'chrome'), oval(0, 43, 8, 3, 'chrome'),
    g('rotate(-7 0 20)', box(-42, 14, 84, 18, 'carbon', 7),
      box(-39, 10, 78, 13, 'alloy', 6), box(-41, 13, 21, 14, 'graphite', 5),
      box(20, 13, 21, 14, 'graphite', 5), l('M-20 13H20', edge, 2)));
  const gauge = g('matrix(.97 .23 0 1 101 134)',
    oval(5, -3, 27, 27, 'barrel', black, 2), oval(0, 0, 27, 27, 'bevel', ink, 1.5),
    oval(0, 0, 22, 22, 'shell', ink, 2.5),
    l('M7-16Q17-12 18 0', '#ff5735', 3.4),
    repeat(10, i => g(`rotate(${i * 27 - 125})`, l('M0-18V-14', ink, 1.8))),
    p('M-5 9L-3-2L10-13L3 1Z', '#de391a'), bolt(0, 0, 4),
    l('M-5 13H4', ink, 2));
  return g('translate(4 10) scale(.97)', lance, handle, vessel, gauge);
}

function shears() {
  // The hook sits behind the cutting edge. Two crossing arms share a single pivot.
  const hook = parts(
    p('M129 116C108 97 103 74 83 63Q62 53 26 61Q67 68 88 111L100 128L142 148L157 126Z', 'graphite', black, 2.5),
    p('M129 110C110 87 108 65 83 57Q61 48 25 58Q70 65 90 108L101 123L133 138L149 120Z', 'alloy', '#ddf2ff'),
    p('M28 58Q84 47 110 102L100 106Q67 62 28 58', 'shell'),
    l('M67 57Q90 61 100 78', '#526271', 2.5),
    p('M117 123L137 95L186 99Q206 102 223 120L206 144L172 133L144 139Z', 'carbon', ink, 2.5),
    p('M133 111L151 97Q201 88 227 118L220 132L205 140Q179 124 161 130L150 136L142 124Z', 'coral', ink, 2),
    p('M145 111L158 100Q197 90 226 118Q194 103 158 117L155 125Z', 'tangerine'),
    l('M156 101Q193 90 222 115', '#ffe1b4', 2),
    l('M165 119Q188 112 210 130', ink, 4),
    repeat(5, i => g(`rotate(${i * 8 - 18} 183 150)`, l('M183 105V114', '#87241e', 2.3))),
    bolt(156, 111), bolt(216, 121, 4));

  const spring = g('translate(-10 -1) rotate(40 149 154)',
    box(141, 119, 16, 74, 'barrel', 3),
    repeat(7, i => g(`translate(149 ${133 + i * 7}) rotate(-12)`,
      box(-12, -3, 24, 8, ink, 3), box(-11, -3, 22, 6, 'chrome', 3),
      l('M-9-2H5', edge, 1))));
  const blade = parts(
    p('M20 14Q112 15 137 96L133 121L109 140L86 135L94 102Q81 52 20 14Z', 'carbon', black, 3),
    p('M18 10C80 10 126 42 139 94L128 111L103 121Q104 67 18 10Z', 'bevel', edge, 1.3),
    p('M18 10Q88 19 120 91L104 94Q90 54 18 10Z', 'shell'),
    p('M21 12C66 27 107 68 111 99L96 108Q91 66 21 12Z', '#ffffff'),
    p('M30 15Q86 24 113 61L88 51Z', 'alloy'),
    l('M89 53L76 38Q110 55 125 84', '#405669', 2),
    l('M88 50L80 42L95 51', edge, 1.2),
    p('M94 105L123 81L143 86L151 110L135 132L131 154L108 167L85 149L97 123Z', 'graphite', ink, 2.5),
    p('M85 144L111 151L133 139L137 163L118 201L91 225L64 211L68 191Z', 'carbon', black, 2),
    p('M91 131L108 146L133 144L130 163L108 203L82 221L61 209L61 197L77 172Z', 'coral', ink, 2),
    p('M88 135L99 142L90 171L64 206L62 197Z', '#ff9253'),
    l('M64 198L80 172L90 142', '#ffe2b2', 2),
    p('M107 148L125 148Q105 198 82 211L72 206Z', 'carbon'),
    p('M99 149L110 152L83 201L74 201Z', 'hazard'),
    repeat(5, i => l(`M${90 - i * 5} ${159 + i * 9}l16 8`, '#781e13', 2.4)),
    bolt(117, 155, 3.5), bolt(77, 209, 5),
    p('M83 122L95 124L95 138L84 145L75 136Z', 'hazard', ink, 2),
    l('M81 135L88 139M84 130L91 134', '#885519', 2));
  const pivot = g('matrix(1 .1 -.08 .92 119 109)',
    oval(0, 0, 28, 28, 'carbon', ink, 2), oval(0, -3, 25, 25, 'bevel', edge),
    oval(0, -3, 21, 21, 'barrel', black, 1.8),
    repeat(9, i => g(`rotate(${40 * i} 0 -3)`, l('M0-20V-22', '#a7b9cd', 1.8))),
    p('M-14-11L0-19L14-11V6L0 14L-14 6Z', 'hazard', black),
    p('M-13-10L0-16L13-10L8-7L-8-6Z', '#fffbd3'),
    p('M-11 1L0 6L12 1L13 5L0 12L-13 5Z', '#af5918'),
    oval(0, -4, 7, 7, 'carbon'), l('M-4 0L4-8', '#a2afad', 2.6));
  return g('translate(-6 7) rotate(4 120 120)', hook, spring, blade, pivot);
}

function wood() {
  const log = (x: number, y: number, angle: number) => g(`translate(${x} ${y})`,
    p('M-12-32L63-73C97-90 130-32 89-10L13 32Z', 'cedar', '#48251b', 2),
    l('M-6-30L61-67M16-29L36-39L53-45L85-63M28-18L54-31M42-12L93-39M25 14L66-7L79-17', '#60321f', 3),
    l('M5-31L68-65M21-21L56-39L62-40L84-53M32-5L95-36', '#ffbf77', 2.7),
    p('M28-52C60-58 87-22 70 0L84-7C103-35 70-72 43-60Z', 'hazard', '#874a16', 1.5),
    p('M62-49L78-57L89-43L73-35Z', 'graphite', ink), l('M68-48L76-51L82-44L74-40Z', edge),
    g(`rotate(${angle})`, oval(0, 0, 32, 36, 'cedar', '#522717', 2),
      oval(-2, -1, 27, 31, 'straw', '#ffe4a8', 2),
      p('M-19-4Q-17-26 2-23Q20-16 16 4Q10 24-13 14Q-21 9-19-4', '#e6984b', '#bf662d', 2),
      oval(-3, -2, 10, 13, '#ffce7c', '#b75e27', 2.5), oval(-4, -2, 4, 5, '#d58338'),
      p('M-21 25L-8 4L-15 22ZM10-30L6-12L15-29ZM23-1L9 2L25 5Z', '#96501f')));
  return g('translate(0 15) scale(.95 1)', log(44, 127, 14), log(98, 164, -18), log(132, 111, -12), log(86, 86, 19));
}

function grain() {
  const ear = (rotation: number, size: number) => g(`translate(120 164) rotate(${rotation}) scale(${size})`,
    l('M0 47V-131', '#9e5620', 7), l('M-1 47V-140', '#ffce67', 4),
    p('M0-103Q-16-122 0-150Q15-122 0-103', 'straw', '#ac651d'),
    repeat(4, i => g(`translate(0 ${-91 + 18 * i})`,
      l('M-16-14L-24-48M16-16L25-52', '#edb353', 1.8),
      p('M0 7Q-23 4-20-26Q3-15 0 7ZM1 2Q24-1 20-31Q-2-18 1 2Z', 'straw', '#a9601c', 1.5),
      l('M-16-19L-6 0M15-23L6-6', '#fff6a5', 2.4))));
  return g('translate(1 5)',
    ear(-37, .94), ear(38, .94), ear(1, 1.04),
    p('M110 174Q38 149 15 99Q63 111 110 174Z', 'straw', '#9b5220', 2),
    p('M130 173Q197 150 222 91Q166 109 130 173Z', 'straw', '#9b5220', 2),
    l('M42 117L99 162M142 161L203 111M105 162L83 202M134 162L161 203M113 168L106 216M126 169L138 218', '#ffe47b', 3),
    box(95, 156, 51, 25, 'cedar', 6), box(93, 158, 54, 9, 'brass', 3),
    box(93, 169, 54, 9, 'brass', 3), box(110, 154, 21, 26, 'bevel', 3), bolt(120, 166, 6));
}

function metal() {
  const billet = (x: number, y: number) => g(`translate(${x} ${y})`,
    p('M0 39L9 8L112-31L172-10L180 21L73 65Z', 'graphite', ink, 2.5),
    p('M0 38L10 8L68 30L73 65Z', 'alloy'),
    p('M68 30L171-10L180 21L73 65Z', 'graphite'),
    p('M10 8L112-31L172-10L68 30Z', 'shell', edge, 2),
    l('M3 37L72 62L177 20M68 31L73 62', '#c4d0d8', 1.8),
    p('M48 2L112-21L133-14L70 9Z', '#8d9aa8'),
    p('M53 3L111-17L128-12L70 9Z', 'alloy'),
    g('matrix(1 .36 0 1 16 18)', caution(0, 0, 39, 11)),
    g('matrix(1 -.39 0 1 87 30)', repeat(4, i => box(5 * i, 0, 2.5, 14, '#acb7bc'))),
    l('M126 14L158 2M127 19L159 7', '#647283', 2));
  return billet(34, 145) + billet(14, 107) + billet(46, 66);
}

function brick() {
  const block = (x: number, y: number) => g(`translate(${x} ${y})`,
    p('M-78 0L9-37L78-11V32L-11 70L-78 43Z', '#742919', '#491a14', 2),
    p('M-78 0L-11 25V68L-78 42Z', 'clay'),
    p('M-11 25L78-11V31L63 37L58 36L48 44L-11 68Z', '#b9482b'),
    p('M-78 0L-68-4L-64-3L-59-8L9-37L78-11L-11 26Z', '#fc9b64'),
    l('M-75 0L-11 26L74-10M-11 28V64', '#ffd093', 1.6),
    p('M-69 18L-46 27L-37 37L-21 43V54L-69 35Z', '#c04b29'),
    l('M-68 19L-45 28M18 40L41 31M32 37L57 27', '#ff9867', 2),
    repeat(3, i => g(`translate(${i * 26 - 28} ${i * -11 + 6})`,
      p('M-29-7L-14-14L30 3L14 10Z', '#743323', '#ffca93', 1.2),
      p('M-29-7L-14-14V-2Z', '#a9492c'))));
  return block(94, 125) + block(146, 142) + block(120, 70);
}

function seed() {
  // Heat-sealed seed envelope with the green sprouting mark.
  const pouch = g('rotate(-12 118 117)',
    p('M46 29L180 21L173 82L187 191L44 209L48 155L53 76Z', 'straw', '#835223', 2),
    p('M46 28L61 39L70 99L52 188L176 176L187 193L44 209L52 84Z', '#b96b31'),
    p('M46 29L181 20L180 49L49 57Z', 'shell', edge),
    repeat(3, i => l(`M50 ${34 + i * 4}l126-8`, '#90a19b', 1.8)),
    p('M50 59L179 50L175 76L55 85Z', 'graphite'),
    g('rotate(-4 110 66)', caution(72, 64, 43, 11), box(139, 64, 28, 11, 'mint')),
    p('M63 88L164 81L174 170L56 180Z', 'shell', '#efefc8'),
    oval(114, 126, 37, 37, '#24574e'),
    p('M112 133Q63 128 89 102Q116 109 112 133ZM120 118Q111 87 145 100Q148 122 120 118Z', 'leaf'),
    l('M111 150Q111 125 135 105M118 133L96 114', '#ceff7b', 4),
    p('M56 179L176 170L183 187L49 194Z', '#e5ae56'));
  const kernel = (x: number, y: number, angle: number) => g(`translate(${x} ${y}) rotate(${angle})`,
    p('M0-22Q25 18 0 18Q-24 18 0-22Z', 'cedar', '#613622', 2),
    l('M0-16Q-11 6-4 10', '#ffca80', 3.8));
  return g('translate(-8 3)', pouch, kernel(168, 186, -20), kernel(193, 180, 31), kernel(206, 207, 68), kernel(149, 208, -65));
}

function ore() {
  const crystal = (x: number, y: number, angle: number, scale: number) =>
    g(`translate(${x} ${y}) rotate(${angle}) scale(${scale})`,
      p('M-27 0L-27-94L4-142L32-116L33-20L14 9Z', '#98302a', '#542a29', 2),
      p('M-27-94L-8-105L12-85L8 0L-27-9Z', 'clay'),
      p('M-27-94L4-142L32-116L12-85Z', '#ff9c64'),
      p('M4-142L12-85L32-116Z', '#d54225'),
      p('M12-85L32-116L31-70L10-38Z', '#7f2428'),
      l('M-26-91L4-139M-22-90L10-84L10-68M-18-71V-42', '#ffd59c', 2),
      p('M-22-58L8-35L-22-44Z', '#fd8654'));
  return g('translate(0 3)',
    p('M21 171L40 100L101 81L184 104L223 164L175 203L65 210Z', 'graphite', ink, 2),
    crystal(125, 150, 38, .92), crystal(102, 154, -8, 1), crystal(80, 174, -32, .8),
    crystal(132, 192, 18, .72), crystal(174, 185, 49, .45),
    p('M15 171L48 148L85 166L102 146L135 175L171 159L224 170L194 201L102 220L39 205Z', 'graphite', ink, 2),
    p('M15 171L48 148L85 166L54 179ZM97 148L134 175L104 179L75 168ZM171 159L224 170L177 181L134 175Z', 'alloy'),
    p('M54 179L85 166L70 213L37 201ZM105 180L134 175L144 210L96 219ZM176 181L224 170L192 199Z', 'carbon'),
    p('M45 173L79 183L91 177L108 197L151 182L184 189L199 182L184 196L150 189L103 204L87 184L77 188Z', 'clay'),
    l('M77 186L89 180L104 201L146 186', '#ffab5d', 2));
}

function water() {
  const bottle = parts(
    l('M130 57Q184 2 204 60Q219 103 175 116', ink, 16),
    l('M130 54Q184-1 204 57Q218 97 175 113', '#97adbc', 8),
    l('M171 32Q191 28 201 49', edge, 2.5),
    oval(117, 189, 72, 29, 'carbon', ink, 2), box(45, 171, 144, 18, 'barrel'),
    oval(117, 180, 72, 29, 'blue', '#69bfe9', 1.6), box(45, 106, 144, 75, 'blue'),
    p('M45 111Q44 76 84 63L86 46L148 44L150 63Q189 78 189 111Z', 'blue'),
    oval(117, 112, 72, 25, '#55deff', '#b3fbff', 2),
    p('M46 108Q76 84 119 106T187 105Q192 132 144 135T69 131Q45 123 46 108Z', '#137dc3'),
    p('M50 113Q75 100 120 117T185 111Q164 138 123 132T50 113Z', '#4ad9ff'),
    l('M60 113Q83 104 115 118M136 128Q161 132 172 126', '#bcffff', 3),
    p('M61 98Q67 80 92 77L75 95L70 178L58 163Z', '#ddffff86'),
    l('M61 110L63 95L77 84', edge, 3),
    repeat(6, i => l(`M166 ${130 + i * 10}h${i % 2 ? 6 : 12}`, '#aefaff', 2)),
    oval(88, 145, 3, 3, '#aefaff'), oval(142, 186, 5, 5, 'none', '#aefaff'),
    p('M117 127C112 139 95 156 95 168C95 198 139 198 139 168C139 156 123 140 117 127Z', 'shell', edge, 2),
    l('M103 168Q103 180 115 181', '#2c96c7', 3),
    oval(117, 60, 44, 16, 'brass', '#783f12'), box(73, 48, 88, 13, 'brass'),
    oval(117, 49, 44, 15, ink), g('translate(117 47) scale(2.65)', dial(0, 0, 16)));
  return g('translate(-7 10) rotate(-7 120 120)', bottle);
}

const inventory = new Map<string, () => string>([
  ['surveyor', surveyor], ['botany', botany], ['relay', relay],
  ['boots', boots], ['irrigator', irrigator], ['shears', shears],
  ['wood', wood], ['grain', grain], ['metal', metal], ['brick', brick],
  ['seed', seed], ['ore', ore], ['water', water],
]);

// Cache the paths, but give every mounted copy its own paint server IDs.
// In particular, the card and the large preview can coexist or be removed independently.
const plates = new Map<string, string>();
let serial = 0;
export function loadoutArt(id: string): string {
  const draw = inventory.get(id);
  if (!draw) return '';
  let plate = plates.get(id);
  if (!plate) {
    const drawing = draw();
    const used = (Object.keys(finishes) as Array<keyof typeof finishes>)
      .filter(name => drawing.includes(`url(#~${name})`));
    plate = `<svg xmlns="http://www.w3.org/2000/svg" class="wa-loadout-art" viewBox="0 0 240 240" width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>${used.map(gradient).join('')}<radialGradient id="~shadow"><stop stop-color="#01060d" stop-opacity=".7"/><stop offset="1" stop-color="#01060d" stop-opacity="0"/></radialGradient></defs>
      <g stroke="none" stroke-linejoin="round" stroke-linecap="round">
        <ellipse cx="120" cy="207" rx="113" ry="27" fill="url(#~shadow)"/>
        ${drawing}
      </g>
    </svg>`;
    plates.set(id, plate);
  }
  return plate.replaceAll('~', `wa-gear-${++serial}-`);
}
