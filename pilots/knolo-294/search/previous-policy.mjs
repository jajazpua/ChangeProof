// SPDX-License-Identifier: Apache-2.0
// Optional local experiment for an API compatibility playbook.
// Only the query, retrieved chapter keys and public playbook enter the policy.

const field = /\b(?:arguments?|fields?|inputs?|parameters?|propert(?:y|ies))\b/i;
const obligation = /\b(?:mandatory|obligatory|compulsory|now requires?|now required|bec(?:ame|omes?) required|no longer optional)\b/i;
const commercial = /\b(?:how much|prices?|costs?|quotes?|rates?|postage)\b/i;
const fulfillment = /\b(?:deliver(?:y|ies)|shipping|shipments?|suppliers?|sellers?|printers?|freight|couriers?|parcels?)\b/i;
const diagnostics = /\b(?:api|schemas?|validat\w*|requests?|responses?|callers?|clients?|contracts?|compatib\w*|fields?|arguments?|inputs?|parameters?|propert(?:y|ies)|mandatory|required|omits?|omitted|defaults?|null|old|legacy|previous\w*|releases?|versions?|regress\w*|tests?)\b/i;
const keep = /\b(?:keep|retain|include|pair|preserve|use|leave|run|retest)\b/i;
const positiveExample = /\b(?:passing|valid|successful|working)\s+(?:(?:control|baseline|test)\s+)?(?:example|control|sample|case|request|call|check|test|one)\b/i;
const failure = /\b(?:failing|failed|fails|broken|rejected|invalid|failure)\b/i;
const passingHeading = /\b(?:passing|surviving|positive control|successful)\b/i;
const requiredHeading = /\brequired\b/i;
const aliases = new Map([
  ['command', 'tool'], ['commands', 'tool'], ['tools', 'tool'],
  ['vanish', 'remove'], ['vanished', 'remove'], ['disappear', 'remove'],
  ['disappeared', 'remove'], ['removed', 'remove'], ['removal', 'remove'],
  ['retired', 'remove'], ['deleted', 'remove']
]);

const words = value => value.toLowerCase().match(/[a-z0-9_]{3,}/g) ?? [];
const normalized = value => new Set(words(value).map(word => aliases.get(word) ?? word));
const intersection = (terms, reference) => [...terms].filter(term => reference.has(term));

export function expandQuery(query) {
  return field.test(query) && obligation.test(query) ? 'required argument missing property' : null;
}

export function makeExperimentalRanker(chapters, rank) {
  const metadata = new Map(chapters.map(({ key, text }) => {
    const title = text.split('\n', 1)[0].replace(/^## [a-z]+ • /, '');
    return [key, { title, titleWords: new Set(words(title)), normalizedTitle: normalized(title), text,
      normalizedText: normalized(text) }];
  }));

  return function experiment(query, hits, originalHits = hits) {
    const original = rank(query, originalHits);
    const select = (top, rule, evidence) => ({
      top, hits: top === null ? hits.slice() : [top, ...hits.filter(key => key !== top)],
      reason: top === null ? 'refused' : 'selected',
      matched: [], score: null, second: null, rule, evidence
    });

    if (commercial.test(query) && fulfillment.test(query) && !diagnostics.test(query)) {
      return select(null, 'commercial-intent', ['pricing', 'physical fulfillment']);
    }

    if (keep.test(query) && positiveExample.test(query) && failure.test(query)) {
      const matching = hits.filter(key => {
        const { title, text } = metadata.get(key);
        return passingHeading.test(title) && positiveExample.test(text) && failure.test(text);
      });
      if (matching.length === 1) {
        return select(matching[0], 'positive-control', [metadata.get(matching[0]).title]);
      }
    }

    const expansion = expandQuery(query);
    if (expansion && original.top === null) {
      const focused = rank(expansion, hits);
      if (focused.top !== null) {
        const { title } = metadata.get(focused.top);
        if (requiredHeading.test(title) && field.test(title)) {
          return select(focused.top, 'required-field-expansion', focused.matched);
        }
      }
    }

    if (original.reason === 'ambiguous') {
      const leader = original.hits[0];
      const titleMatches = original.matched.filter(word => metadata.get(leader).titleWords.has(word));
      const distinctive = titleMatches.filter(word =>
        [...metadata.values()].filter(chapter => chapter.titleWords.has(word)).length === 1);
      if (distinctive.length > 0) return select(leader, 'distinctive-title', distinctive);
    }

    if (original.reason === 'weak' && originalHits.length === 1 && original.matched.length === 1) {
      const key = originalHits[0];
      const { normalizedTitle, normalizedText } = metadata.get(key);
      const queryTerms = normalized(query);
      const titleMatches = intersection(queryTerms, normalizedTitle);
      const bodyMatches = intersection(queryTerms, normalizedText);
      if (titleMatches.length >= 2 && bodyMatches.length >= 3) {
        return select(key, 'singleton-terminology', bodyMatches);
      }
    }

    return { ...original, rule: 'original-ranking' };
  };
}
