/**
 * Two copies are the same game only when their names match, apart from capitals, accents, trademark signs and punctuation.
 * "Standard Edition", "(PC)" and "(Windows)" are left off, because only some stores write them. Other editions are different things to buy.
 */
export function sameName(name: string): string {
  return name
    .replace(/[™®©]/g, '')
    .replace(/\s*\((PC|Windows)\)\s*$/i, '')
    .replace(/(\S)[\s:–—-]+Standard Edition\s*$/i, '$1')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}+]+/gu, ' ')
    .trim();
}
