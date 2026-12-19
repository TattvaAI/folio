// The comment matcher from the Jyoti Cloth House system (github.com/TattvaAI/auto),
// with one change: keywords must start a word, so "happy" no longer matches "pp"
// and "celebrate" no longer matches "rate".

const KEYWORDS = [
  'price', 'rate', 'cost', 'kitna', 'kitne', 'kitni', 'kimat', 'keemat', 'daam', 'damm', 'mrp',
  'how much', 'pruse', 'prise', 'prce', 'kya h', 'batao', 'btao', 'bataye', 'bataiye', 'detail', 'available',
];
const WHOLE_WORDS = ['p', 'pp', 'pr', 'prc', 'dm', 'inbox'];
const EMOJI = ['💰', '💵', '💸', '🏷️', '😍', '🔥', '❤️', '🥰', '👌', '👍', '👗', '🛍️', '✨'];

export function asksForPrice(comment: string): boolean {
  const text = ` ${comment
    .toLowerCase()
    .replace(/[.,/#!$%^&*;:{}=\-_`~()?'"\\|+<>@]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
  if (KEYWORDS.some((k) => text.includes(` ${k}`))) return true;
  if (WHOLE_WORDS.some((k) => text.includes(` ${k} `))) return true;
  return !/[\p{L}\p{N}]/u.test(comment) && EMOJI.some((e) => comment.includes(e));
}
