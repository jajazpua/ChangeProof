// SPDX-License-Identifier: Apache-2.0
import { makeRanker } from './rank.mjs';
import { expandQuery, makeExperimentalRanker } from './previous-policy.mjs';

const field = /\b(?:fields?|inputs?|arguments?|parameters?|propert(?:y|ies))\b/i;
const obligation = /\b(?:mandatory|obligatory|compulsory|required|enforc(?:e|ed|es|ement)|no longer optional)\b/i;
const previous = /\b(?:older?|legacy|earlier|existing|previous\w*|optional|omittable|once)\b/i;
const omission = /\b(?:omits?|omitted|absen(?:t|ce)|missing|without|(?:has|have|had) no|left (?:it )?out|lack\w*)\b/i;
const inbound = /\b(?:request|input|arguments?|parameters?|callers?|payload)\b/i;
const outbound = /\b(?:output|result|reply|response|reader|consumer|returns?|returning)\b/i;
const validationFailure = /\b(?:validator|validation|reject\w*|invalid|fails?|errors?)\b/i;

const identifier = /\b(?:identifiers?|ids?|keys?|codes?|(?:digit|string)\s+strings?|strings? of digits)\b/i;
const zeroPadded = /\b(?:leading zeros?|(?:zero|digit)[ -]?padded|0\d{2,})\b/i;
const valueType = /\b(?:numbers?|numeric|integers?|strings?|digits?|wire|text)\b/i;
const conversion = /\b(?:pars(?:e|ed|es|ing)|cast\w*|coerc\w*|convert\w*|convers\w*|rewrit\w*|normaliz\w*|migrat\w*|chang\w*|collis\w*|collapses?)\b/i;

const positiveControl = /\b(?:(?:passing|successful|working|accepted|surviving|valid)\s+(?:calls?|requests?|samples?|examples?|checks?|cases?|controls?)|control\s+(?:requests?|calls?|cases?|samples?))\b/i;
const passes = /\b(?:pass(?:es|ed)?|validates?|accepted|successful)\b/i;
const checkScope = /\b(?:input[- ]only|input\s+(?:schema|validation)|business\s+equivalence|execution\s+success|separate\s+check|which\s+(?:layer|claims?))\b/i;
const failedBaseline = /\b(?:baseline|old|earlier|original|previous)\b.{0,80}\b(?:reject\w*|invalid|never allowed|forbids?)\b/i;

const delivery = /\b(?:shipments?|parcels?|deliver(?:y|ies)|packages?|orders?)\b/i;
const trackingRequest = /\b(?:track(?:ing)?|locat(?:e|ion)|status|where|when (?:will|does)|arriv(?:e|es|al|ing))\b/i;
const concreteLookup = /\b(?:my|our|mine|order|carrier|tracking\s+(?:id|number|code)|\d{3,}|public\s+url|right\s+now|live)\b/i;
const compatibility = /\b(?:schemas?|validat\w*|structuredcontent|outputschema|api reader|wire|identifier types?|coerc\w*|parse\w*|cast\w*|numeric conversion|contract\w*|compatib\w*|regress\w*|migrat\w*|releases?|versions?)\b/i;

const routes = {
  'required-input': { title: 'New required argument', query: 'required argument missing property' },
  'identifier-type': { title: 'Identifier type changed', query: 'leading zeros opaque identifier string number' },
  'passing-control': { title: 'Surviving call', query: 'passing request input-only execution success' }
};

function detectIntent(query) {
  if (delivery.test(query) && trackingRequest.test(query) && concreteLookup.test(query) &&
      !compatibility.test(query)) return 'live-tracking';

  const requiredInput = field.test(query) && !outbound.test(query) && (
    (obligation.test(query) && (previous.test(query) || inbound.test(query))) ||
    (omission.test(query) && inbound.test(query) && validationFailure.test(query))
  );
  const identifierType = identifier.test(query) && conversion.test(query) &&
    (zeroPadded.test(query) || valueType.test(query));
  const passingControl = positiveControl.test(query) && passes.test(query) && checkScope.test(query) &&
    !failedBaseline.test(query);
  const matches = [
    requiredInput && 'required-input',
    identifierType && 'identifier-type',
    passingControl && 'passing-control'
  ].filter(Boolean);
  return matches.length === 1 ? matches[0] : null;
}

export function makeLocalSearch(chapters) {
  const rank = makeRanker(chapters);
  const previousPolicy = makeExperimentalRanker(chapters, rank);
  const byTitle = new Map(chapters.map(({ key, text }) =>
    [text.split('\n', 1)[0].replace(/^## [a-z]+ • /, ''), key]));

  return async function localSearch(query, search) {
    const initial = await search(query);
    const hits = initial.raw.hits;
    const intent = detectIntent(query);
    if (intent === 'live-tracking') {
      return { top: null, hits, reason: intent, followUp: null, initial };
    }
    if (intent && byTitle.has(routes[intent].title)) {
      const route = routes[intent];
      const target = byTitle.get(route.title);
      const followUp = hits.includes(target) ? null : {
        query: route.query, ...await search(route.query)
      };
      const verified = hits.includes(target) || followUp?.raw.hits.includes(target);
      return { top: verified ? target : null,
        hits: [...new Set([...hits, ...(followUp?.raw.hits ?? [])])],
        reason: verified ? intent : 'unverified-intent', followUp, initial };
    }

    const expansion = expandQuery(query);
    const followUp = expansion ? { query: expansion, ...await search(expansion) } : null;
    const keys = [...new Set([...hits, ...(followUp?.raw.hits ?? [])])];
    const choice = previousPolicy(query, keys, hits);
    return { top: choice.top, hits: keys, reason: choice.rule, followUp, initial };
  };
}
