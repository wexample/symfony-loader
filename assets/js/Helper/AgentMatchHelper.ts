// Words an agent looks for, found as a reader finds them: whatever their case,
// their accents, the punctuation around them — and, unless it asks for the
// exact words (`strict`), a word written a letter off: « LPD » for « LDP »,
// two letters swapped counted as one slip (Damerau-Levenshtein, the optimal
// string alignment). A short word must be exact — « at » is no slip of « to »
// —, a longer one may be one letter off, a long one two. What is found that
// way says so (`near`: the words found), for the agent to tell the user which
// it took.

export type AgentMatch = { near?: string } | null;

// The text as it is compared: lowercase, accents gone, punctuation a space.
export function agentNormalize(text: unknown): string {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// How many slips a word of this length may hold and still be the one meant.
export function agentTolerance(length: number): number {
  return length < 3 ? 0 : length <= 5 ? 1 : 2;
}

// The slips from one word to the other: a letter added, removed, changed, or
// two neighbours swapped, each one.
export function agentDistance(a: string, b: string): number {
  const rows = a.length + 1;
  const columns = b.length + 1;
  const d: number[][] = Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));

  for (let i = 1; i < rows; i++) {
    for (let j = 1; j < columns; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;

      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);

      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }

  return d[a.length][b.length];
}

// Whether a text holds what is looked for: `{}` when it holds it as written,
// `{ near }` when each word looked for is a word of the text a slip or two
// off — the text's words named —, null when it does not hold it.
export function agentMatch(text: unknown, query: unknown, strict: boolean = false): AgentMatch {
  const haystack = agentNormalize(text);
  const needle = agentNormalize(query);

  if (!needle || !haystack) {
    return null;
  }

  if (haystack.includes(needle)) {
    return {};
  }

  if (strict) {
    return null;
  }

  const words = haystack.split(' ');
  const found: string[] = [];

  for (const wanted of needle.split(' ')) {
    const tolerance = agentTolerance(wanted.length);
    const close = tolerance > 0
      ? words.find((word) => Math.abs(word.length - wanted.length) <= tolerance && agentDistance(word, wanted) <= tolerance)
      : undefined;

    if (!close) {
      return null;
    }

    found.push(close);
  }

  return { near: found.join(' ') };
}

// The first of the queries a text holds: as written before a slip.
export function agentMatchAny(text: unknown, queries: unknown[], strict: boolean = false): AgentMatch {
  let near: AgentMatch = null;

  for (const query of queries) {
    const match = agentMatch(text, query, strict);

    if (match && !match.near) {
      return match;
    }

    near ??= match;
  }

  return near;
}
