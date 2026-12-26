/** Ilustrimet dhe ikonat si SVG, që web-i dhe telefoni të përdorin të njëjtat vizatime. */
const FILL: Record<string, string[]> = {
  classic: ['#B8672F', '#F4D06B', '#7FA545'],
  zidane: ['#8E3B2A', '#FFC72E', '#F0997F'],
  raclette: ['#C98A4B', '#FFF0B8', '#FFD96A'],
  golden: ['#D98A2B', '#F4D06B', '#E8B04A'],
  veggie: ['#6E9A3C', '#E2573B', '#F4D06B'],
  magnifique: ['#A8522B', '#F7B79F', '#FFC72E'],
};
let uid = 0;
function taco(kind: string) {
  const id = 't' + ++uid,
    f = FILL[kind] ?? FILL.classic!;
  let gr = '';
  for (let x = -30; x < 170; x += 21) gr += `<path d="M${x} 104L${x + 44} 10" stroke="#9A5524" stroke-width="7" opacity=".85"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 132"><defs><clipPath id="${id}"><path d="M20 20Q22 10 34 10H164Q152 26 152 58T164 106H30Q14 106 14 92Z"/></clipPath><clipPath id="${id}b"><path d="M178 17C193 17 200 36 200 58S193 99 178 99S156 82 156 58S163 17 178 17Z"/></clipPath></defs>
 <path d="M18 112H190L204 122H34Z" fill="#24130D" opacity=".16"/>
 <path d="M20 20Q22 10 34 10H176V106H30Q14 106 14 92Z" fill="#E7B062"/><g clip-path="url(#${id})"><path d="M0 88H180V110H0Z" fill="#CC8B42"/><path d="M0 8H180V20H0Z" fill="#F6D493"/>${gr}</g>
 <path d="M176 10C196 10 206 32 206 58S196 106 176 106S150 84 150 58S158 10 176 10Z" fill="#F6D493"/>
 <g clip-path="url(#${id}b)"><path d="M178 17C193 17 200 36 200 58S193 99 178 99S156 82 156 58S163 17 178 17Z" fill="${f[0]}"/>
 <path d="M156 66C166 58 176 74 186 64S200 62 204 66V104H150Z" fill="${f[1]}"/><path d="M158 30l26 9-3 8-26-9zM170 22l28 14-4 8-28-14z" fill="#FFE08A"/><path d="M158 84l34-7 2 8-34 7z" fill="#FFE08A"/>
 <circle cx="168" cy="54" r="7" fill="${f[2]}"/><circle cx="188" cy="55" r="6" fill="${f[2]}"/><circle cx="178" cy="92" r="6" fill="${f[2]}"/><path d="M160 70c6 5 10-3 16 2s10 0 18-1" stroke="#fff" stroke-width="3" fill="none" opacity=".75"/></g></svg>`;
}

export function foodSvg(k: string): string {
  const s = (v: [number, number], b: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${v[0]} ${v[1]}">${b}</svg>`;
  if (k === 'bowl')
    return s(
      [140, 96],
      `<path d="M30 86h84l10 7H40z" fill="#24130D" opacity=".16"/><path d="M12 36H128L112 86H28Z" fill="#24130D"/><path d="M12 36H128L125 46H15Z" fill="#43281C"/><ellipse cx="70" cy="34" rx="58" ry="17" fill="#FFC72E"/><path d="M28 30l26-9 3 7-26 9zM62 20l30 4-1 8-30-4zM88 34l24-10 3 7-24 10z" fill="#FFE9A8"/><path d="M36 38c6-9 18-9 24-1 4 6-20 12-24 1zM74 40c4-9 20-10 26-2 2 7-22 11-26 2zM54 27c6-7 16-6 20 0 0 6-18 7-20 0z" fill="#B8672F"/><path d="M34 36c18 6 24-8 40-2s22 2 32-4" stroke="#F7B79F" stroke-width="4" fill="none" stroke-linecap="round"/>`,
    );
  if (k === 'fries')
    return s(
      [100, 110],
      `<path d="M26 103h56l8 5H32z" fill="#24130D" opacity=".16"/>${(
        [
          [24, 16],
          [34, 6],
          [44, 12],
          [54, 3],
          [64, 10],
          [73, 18],
        ] as [number, number][]
      )
        .map(([x, y], i) => `<path d="M${x} ${y}h9v60h-9z" fill="${i % 2 ? '#FFD96A' : '#F4BE45'}" transform="rotate(${(i - 2.5) * 3} ${x} 90)"/>`)
        .join('')}<path d="M16 44Q50 60 84 44L76 104H24Z" fill="#E4392B"/><path d="M16 44Q50 60 84 44L83 52Q50 68 17 52Z" fill="#B7271C"/>`,
    );
  if (k === 'cup')
    return s(
      [80, 120],
      `<path d="M46 4l12-3 2 5-9 3v18h-5z" fill="#E4392B"/><path d="M12 28H68L60 114H20Z" fill="#E4392B"/><path d="M8 22H72V32H8Z" fill="#24130D"/><path d="M15 56H65L63 82H17.500Z" fill="#fff"/><path d="M60 32H68L60 114H54Z" fill="#B7271C"/>`,
    );
  if (k === 'sticks')
    return s(
      [140, 90],
      `<path d="M18 78h104l8 7H26z" fill="#24130D" opacity=".16"/>${(
        [
          [16, 48],
          [44, 34],
          [30, 62],
          [66, 54],
        ] as [number, number][]
      )
        .map(
          ([x, y]) =>
            `<g transform="rotate(-14 ${x} ${y})"><rect x="${x}" y="${y}" width="62" height="17" rx="8" fill="#DB9234"/><rect x="${x + 4}" y="${y + 2}" width="50" height="5" rx="2.500" fill="#F3BE68"/></g>`,
        )
        .join('')}`,
    );
  if (k === 'sauce')
    return s(
      [100, 80],
      `<path d="M14 70h72l8 6H22z" fill="#24130D" opacity=".16"/><path d="M12 28H88L78 70H22Z" fill="#fff"/><path d="M12 28H88L86 37H14Z" fill="#E0DBDC"/><ellipse cx="50" cy="28" rx="38" ry="12" fill="#24130D"/><ellipse cx="50" cy="28" rx="33" ry="9" fill="#FFC72E"/><path d="M30 28q10-6 20 0t20-1" stroke="#fff" stroke-width="3" fill="none" opacity=".7" stroke-linecap="round"/>`,
    );
  if (k === 'churros')
    return s(
      [140, 90],
      `<path d="M18 78h104l8 7H26z" fill="#24130D" opacity=".16"/>${(
        [
          [14, 44],
          [36, 58],
          [42, 30],
        ] as [number, number][]
      )
        .map(
          ([x, y]) =>
            `<g transform="rotate(-16 ${x} ${y})"><rect x="${x}" y="${y}" width="84" height="16" rx="8" fill="#B06A2C"/><path d="M${x + 6} ${y + 5}h70M${x + 6} ${y + 11}h70" stroke="#DB9A55" stroke-width="2"/><path d="M${x + 50} ${y - 1}q14 10 34 2v15h-34z" fill="#43281C"/></g>`,
        )
        .join('')}`,
    );
  if (k === 'rice')
    return foodSvg('bowl')
      .replace('#FFC72E', '#FFFDF5')
      .replace(/#FFE9A8/g, '#E7B062');
  return taco(k);
}

export const ART_KINDS = [
  'classic',
  'zidane',
  'magnifique',
  'golden',
  'raclette',
  'veggie',
  'bowl',
  'rice',
  'fries',
  'sticks',
  'churros',
  'sauce',
  'cup',
] as const;

const ICONS = {
  wa: '<path d="M4 20l1.3-4A8 8 0 1 1 8.2 18.8z"/><path d="M9 9.5c.3 3 2.5 5.2 5.5 5.5"/>',
  tel: '<path d="M5 4h4l1.5 5-2.5 1.5a11 11 0 0 0 5.5 5.5L15 13.5l5 1.5v4a1 1 0 0 1-1 1C10.5 20 4 13.5 4 5a1 1 0 0 1 1-1z"/>',
  moto: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 17h6l-3-8h4l2 5M3 11h6l2 3"/>',
  bag: '<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  ok: '<path d="M4 12.5l5.5 5.5L20 7"/>',
  back: '<path d="M14 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  warn: '<path d="M12 4l9 16H3zM12 10v4.5M12 17v.5"/>',
  net: '<path d="M3 9a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M10 17a3 3 0 0 1 4 0"/>',
  off: '<path d="M3 9a13 13 0 0 1 18 0M6.5 13a8 8 0 0 1 11 0M10 17a3 3 0 0 1 4 0M4 4l16 16"/>',
  snd: '<path d="M4 9.5h4l5-4v13l-5-4H4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
  lock: '<path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
  cash: '<path d="M3 7h18v10H3z"/><circle cx="12" cy="12" r="2.5"/>',
  card: '<path d="M3 6h18v12H3zM3 10h18"/>',
  print: '<path d="M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z"/>',
  find: '<circle cx="11" cy="11" r="6"/><path d="M15.5 15.5L20 20"/>',
  star: '<path d="M12 4l2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.6l-5.1 2.8L8 13.8 3.8 9.9l5.7-.7z"/>',
  pin: '<path d="M12 21c-4-5-6-8-6-11a6 6 0 0 1 12 0c0 3-2 6-6 11z"/><circle cx="12" cy="10" r="2"/>',
  user: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.5-4 3.5-6 7-6s6.5 2 7 6"/>',
  bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 1.5h-15zM10.5 21h3"/>',
  home: '<path d="M4 11l8-7 8 7v9H4zM10 20v-6h4v6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  chart: '<path d="M4 20h16M7 20v-7M12 20V6M17 20v-10"/>',
  doc: '<path d="M6 3h9l4 4v14H6zM9 11h7M9 15h7"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6L7 7M17 17l1.400 1.400M5.6 18.400L7 17M17 7l1.400-1.400"/>',
  moon: '<path d="M19 14.500A8 8 0 0 1 9.500 5a7.500 7.500 0 1 0 9.500 9.500z"/>',
  globe: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5 5 12 0 17M12 3.500c-5 5-5 12 0 17"/>',
  out: '<path d="M14 4H5v16h9M10 12h10M16 8l4 4-4 4"/>',
  edit: '<path d="M5 19l1-4L16 5l3 3L9 18z"/>',
  shop: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6zM10 20v-5h4v5"/>',
  clock: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
  gift: '<path d="M4 9h16v4H4zM6 13v7h12v-7M12 9v11M12 9C8 9 7 4 9.500 4S12 9 12 9s0-5 2.500-5S16 9 12 9z"/>',
  box: '<path d="M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100"/>',
} as const;
export type IconName = keyof typeof ICONS;

export function iconSvg(name: IconName, color = 'currentColor'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>`;
}
