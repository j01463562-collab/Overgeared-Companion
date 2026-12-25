/** A coat of arms for a guild: two colours and a sign. */
export function crestSvg(c1, c2, sign, cut = 0) {
  const P = 'M8 8H92V58C92 84 74 100 50 112C26 100 8 84 8 58Z';
  const D = ['M50 8H92V58C92 84 74 100 50 112Z', 'M8 8H92L8 84C8 76 8 66 8 58Z', 'M8 44H92V72H8Z', 'M8 8L50 52L92 8V34L50 78L8 34Z', 'M34 8H66V104L50 112L34 104Z'][cut % 5];
  const id = `c${[c1, c2, cut].join('').replace(/\W/g, '')}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120" aria-hidden="true"><clipPath id="${id}"><path d="${P}"/></clipPath><g clip-path="url(#${id})"><path d="${P}" fill="${c1}"/><path d="${D}" fill="${c2}"/></g><path d="${P}" fill="none" stroke="#d9b45a" stroke-width="5"/><circle cx="50" cy="54" r="25" fill="#16110fd0"/><text x="50" y="64" font-size="29" text-anchor="middle">${sign}</text></svg>`;
}
