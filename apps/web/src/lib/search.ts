export interface SearchOption {
  value: string;
  label: string;
  /** Other words that find it; not shown. */
  keywords?: string;
}

/** Without accents and capitals. */
export function foldText(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

const LINKING_WORDS = new Set(["a", "as", "o", "os", "e", "de", "da", "do", "das", "dos", "em", "para", "com"]);

const wordsOf = (text: string) => foldText(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Options that have the most words of the query, each word matching from its
 * start ("import" finds "importação"). Those whose label starts with the query
 * come first; otherwise the given order is kept.
 */
export function searchOptions<O extends SearchOption>(options: readonly O[], query: string): O[] {
  const typed = wordsOf(query);
  if (typed.length === 0) return [...options];
  const meaningful = typed.filter((word) => !LINKING_WORDS.has(word));
  const wanted = meaningful.length > 0 ? meaningful : typed;

  const scored = options.map((option) => {
    const words = wordsOf(`${option.value} ${option.label} ${option.keywords ?? ""}`);
    return {
      option,
      hits: wanted.filter((word) => words.some((candidate) => candidate.startsWith(word))).length,
    };
  });
  const best = Math.max(0, ...scored.map(({ hits }) => hits));
  if (best === 0) return [];

  const found = scored.filter(({ hits }) => hits === best).map(({ option }) => option);
  const start = foldText(query.trim());
  const first = found.filter((option) => foldText(option.label).startsWith(start));
  return [...first, ...found.filter((option) => !first.includes(option))];
}
