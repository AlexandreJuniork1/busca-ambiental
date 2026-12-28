// Aves brasileiras que voam sobre a mata da abertura. O desenho é próprio; o movimento fica no estilo.css.
const ASA = 'M158 78C154 44 124 14 76 4c7 9 5 13-4 14 10 6 11 11 4 15 11 4 13 9 7 14 15 5 25 17 33 37 14 6 30 4 42-6Z';
const PENAS = 'M148 72C138 48 116 28 88 18M140 78C130 60 114 46 92 38M128 82C120 70 110 62 98 56';
const TRONCO = 'M74 88C92 68 138 62 166 67c12-7 32-4 36 9 2 9-5 16-15 17-18 13-72 17-113 1Z';

const desenho = (asa, penas, asaLonge, corpo) => `<svg viewBox="0 0 240 160">
  <g class="asa longe"><path d="${ASA}" fill="${asaLonge}"/></g>${corpo}
  <g class="asa"><path d="${ASA}" fill="${asa}"/><path d="${PENAS}" fill="none" stroke="${penas}" stroke-width="2.5" stroke-linecap="round"/></g>
</svg>`;

const AVES = {
  arara: desenho('#3D70E8', '#1D3FA6', '#17328A', `
    <path d="M84 82 6 96c-4 1-4 4 0 4l30 0-22 8c-3 2-2 4 2 3l72-13Z" fill="#1D3FA6"/>
    <path d="${TRONCO}" fill="#2B57CF"/>
    <path d="M84 93c34 9 74 7 98-4-20 15-70 18-98 4Z" fill="#1D3FA6"/>
    <path d="M197 68c15-1 23 11 16 28-3-7-9-9-17-7-5-7-5-15 1-21Z" fill="#20262B"/>
    <path d="M195 90c-6-3-8-10-5-16" fill="none" stroke="#FFC91F" stroke-width="4" stroke-linecap="round"/>
    <circle cx="185" cy="74" r="4.6" fill="#FFC91F"/><circle cx="185" cy="74" r="2.3" fill="#12281E"/>`),
  tucano: desenho('#23292D', '#4A555B', '#0B0D0F', `
    <path d="M84 82 32 88c-6 1-6 9 0 10l56-2Z" fill="#15191C"/>
    <path d="${TRONCO}" fill="#1B2023"/>
    <path d="M168 68c14-6 30-3 33 8 1 10-9 17-22 17-11-5-16-15-11-25Z" fill="#fff"/>
    <path d="M196 65c22-6 40 3 43 23-12-8-26-6-42 2-5-8-5-17-1-25Z" fill="#F58A1F"/>
    <path d="M239 88c-1-8-4-14-9-18-3 5-2 10 0 14 3 1 6 2 9 4Z" fill="#15191C"/>
    <circle cx="187" cy="73" r="5" fill="#F58A1F"/><circle cx="187" cy="73" r="2.6" fill="#12281E"/>`),
  tuiuiu: desenho('#fff', '#C3CEC7', '#D5DDD8', `
    <path d="M78 86 6 95M78 90 10 102" stroke="#2A2F33" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M66 88C88 70 130 64 158 70c9 6 7 17-4 24-28 10-68 8-88-6Z" fill="#F7F8F4"/>
    <path d="M154 71c18-5 34-7 48-5 6 4 6 12 0 15-16 1-32 5-46 11Z" fill="#20262B"/>
    <path d="M152 71c5-2 10-3 14-4l3 19c-5 2-9 3-13 5Z" fill="#D8232A"/>
    <path d="M203 67c15 2 28 7 37 14-14 2-27 2-38 0Z" fill="#20262B"/>
    <circle cx="198" cy="71" r="1.8" fill="#fff"/>`),
};

export function soltarAves(ceu, criarBalao) {
  ['arara', 'tucano', 'arara', 'tuiuiu', 'arara'].forEach((ave, i) => {
    const voo = document.createElement('div');
    voo.className = `voo voo-${i + 1}`;
    voo.innerHTML = `<div class="ondula">${AVES[ave]}</div>`;
    voo.append(criarBalao(ave));
    ceu.append(voo);
  });
}
