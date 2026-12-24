// SPDX-License-Identifier: Apache-2.0
// Local, optional ranking of the returned Knolo hits. No expected labels enter this module.
const common = new Set(('and any are but can could did does for from get has have how into its may now ' +
  'one only our should still than that the their then this two was what when where which while why will ' +
  'with would you your after before both over out new old').split(' '));

function terms(text) {
  const words = text.toLowerCase().match(/[a-z0-9_]{3,}/g) ?? [];
  return new Set(words.filter(word => !common.has(word)).map(word =>
    word.length >= 5 && !word.endsWith('ss') && word.endsWith('s') ? word.slice(0, -1) : word));
}

// Compute the vocabulary once from the public chapters, including the introduction.
// Only chapter bodies and human-readable titles contribute. Skip internal chapter codes.
export function makeRanker(chapters) {
  const vocabulary = new Map(chapters.map(({ key, text }) =>
    [key, terms(text.replace(/^## [a-z]+ • /, ''))]));
  const weights = new Map();
  for (const words of vocabulary.values()) {
    for (const word of words) weights.set(word, (weights.get(word) ?? vocabulary.size + 1) - 1);
  }
  return function rank(query, hits) {
    const words = [...terms(query)];
    const ranked = hits.map(key => {
      const matched = words.filter(word => vocabulary.get(key).has(word));
      const score = matched.reduce((sum, word) => sum + weights.get(word), 0);
      return { key, matched, score };
    }).sort((a, b) => b.score - a.score);
    const [first, next] = ranked;
    const reason = !first ? 'no-hits' : first.matched.length < 2 ? 'weak'
      : next && next.score * 5 > first.score * 4 ? 'ambiguous' : 'selected';
    return {
      top: reason === 'selected' ? first.key : null,
      hits: ranked.map(r => r.key),
      reason, matched: first?.matched ?? [], score: first?.score ?? 0, second: next?.score ?? 0
    };
  };
}

export function summarize(rows, key) {
  let top1 = 0, abstained = 0, positive = 0;
  for (const row of rows) {
    if (row.expected === null) abstained += Number(row[key].top === null);
    else {
      positive++;
      top1 += Number(row[key].top === row.expected);
    }
  }
  return { total: rows.length, correct: top1 + abstained, positive, top1,
    negative: rows.length - positive, abstained };
}
