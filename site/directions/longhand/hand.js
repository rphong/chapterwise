// A small connected italic. Coordinates before slant, with hairlines meeting at y = 65.
// The name used to set the letters always comes from the dated view.
const letters = {
  S: [61,
    'M46 30 C71 11 46 0 23 13 C9 21 14 34 35 44 C67 60 54 84 22 82 C-9 80 -13 51 8 47 C19 45 25 51 24 56 C17 49 10 49 5 53 C-8 65 7 80 24 79 C46 79 53 63 27 50 C-6 33 5 14 24 9 C55 -1 70 15 49 32 Z',
    'M22 55 C9 34 -28 55 -14 71 C-1 87 43 90 61 65 M46 30 C71 9 48 1 27 10 C5 19 -11 25 -26 19 C-38 14 -33 5 -25 6'],
  h: [39,
    'M4 78 L4 31 Q5 9 16 10 Q12 12 13 37 L12 66 Q21 35 35 45 C44 52 26 84 39 65 C34 78 28 84 24 80 C19 75 35 39 24 49 Q14 56 12 79 L3 81 Z',
    'M0 65 Q35 8 17 10 Q7 10 5 33 M11 69 Q20 38 32 44'],
  a: [38,
    'M26 49 C23 38 2 42 1 65 C0 91 20 82 25 64 Q22 96 38 65 Q31 76 32 67 L34 43 L25 45 C24 63 18 79 13 77 C5 74 12 34 25 51 Z',
    'M0 65 Q9 32 26 50 M25 58 Q18 83 10 79'],
  r: [28,
    'M3 80 L5 47 L13 43 L12 61 Q18 35 27 45 C32 52 23 57 20 51 Q16 45 12 66 L11 78 Z',
    'M0 65 L6 47 M11 67 Q16 42 24 44 M22 52 Q19 79 28 65'],
  o: [36,
    'M20 43 C-4 43 -8 86 15 81 C3 78 10 41 21 45 C31 48 25 82 13 79 C34 87 41 41 20 43 Z',
    'M0 65 Q5 44 19 44 M13 80 Q31 82 31 55 C30 35 11 50 24 60 Q28 64 38 55'],
  n: [42,
    'M3 80 L5 46 L14 43 L12 66 Q20 38 33 44 C46 50 26 88 42 65 C38 76 30 84 26 79 C21 73 36 43 26 48 Q17 54 12 79 Z',
    'M0 65 L6 46 M11 71 Q19 41 30 44'],
  K: [66,
    'M7 82 Q17 77 17 45 Q17 12 29 9 Q22 14 26 50 Q27 82 7 82 Z M24 49 C42 44 44 5 66 8 C51 11 56 39 24 49 Z M25 49 C57 40 46 102 78 86 C40 109 43 50 25 49 Z',
    'M10 33 C-6 52 -18 14 15 10 C42 6 46 24 22 25 C5 26 -18 11 -24 20 M22 43 C22 97 -16 88 -3 73 Q2 68 8 71 M24 49 C52 40 51 2 72 10 M48 68 Q58 77 66 65'],
  l: [21,
    'M21 65 C13 86 2 88 2 67 L4 29 C5 16 9 10 16 10 C10 12 13 39 11 65 Q10 84 21 65 Z',
    'M0 65 Q36 9 16 10 Q5 10 5 35'],
  e: [31,
    'M30 65 C23 83 0 91 1 66 C1 43 28 35 26 51 C25 61 12 64 7 64 C30 59 22 32 13 52 C5 73 14 90 30 65 Z',
    'M0 65 Q4 43 21 44 M11 79 Q19 85 31 65'],
  i: [20,
    'M4 46 L13 43 L11 69 Q10 83 20 65 C16 78 -1 93 2 66 Z M7 29 C3 21 16 18 15 26 C15 31 9 34 7 29 Z',
    'M0 65 L5 46'],
  ' ': [28, '', ''],
  M: [82,
    'M-1 82 C18 77 9 7 25 9 Q24 19 41 68 L37 82 Q34 83 33 79 L16 19 C13 40 21 79 -1 82 Z M37 76 L64 9 L74 7 Q67 12 69 55 Q69 98 82 65 C72 96 54 86 61 19 L37 81 Z',
    'M16 19 C17 1 -8 9 -12 22 C-16 40 19 30 10 20 M13 55 Q10 82 -4 81 Q-20 78 -7 73 M36 78 L63 10 M64 10 Q73 5 84 9'],
  t: [23,
    'M4 25 L14 20 L11 68 Q11 83 23 65 C17 81 1 90 2 67 Z',
    'M0 65 L5 46 M-6 44 L23 42'],
};

export function lettering(name) {
  let width = 0, d = '';
  for (const c of name) {
    if (!Object.hasOwn(letters, c)) return null;
    const [advance, heavy, light] = letters[c];
    d += `<g transform="translate(${width} 0)"><path d="${heavy}"/><path fill="none" stroke-width="2.1" d="${light}"/></g>`;
    width += advance;
  }
  return {
    width,
    svg: `<svg aria-hidden="true" viewBox="0 0 ${width} 90" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round" stroke-linecap="round">
      <g transform="matrix(1 0 -.42 1 33.6 0)">${d}
        <path fill="none" stroke-width="2" d="M${width} 65 q18 -23 32 -19"/>
      </g>
    </svg>`
  };
}
