export const patterns = {
  time: /(?:\d{1,5}|un[e]?|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|douze|vingt-quatre)\s+(?:jours?(?:\s+(?:ouvrés|ouvrables|calendaires))?|semaines?|mois|ans?|années?)\b|indéterminée?|sans préavis/iu,
  money:
    /(?:\d{1,3}(?:[ .\u00a0\u202f]\d{3})+|\d{1,16})(?:[,.]\d{1,2})?\s*(?:€|euros?\b|EUR\b|USD\b|CHF\b)|illimitée?/iu,
  date: /\b(?:\d{1,2}[./-]\d{1,2}[./-]\d{4}|\d{4}-\d{2}-\d{2}|(?:\d{1,2}|1er)\s+(?:janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre)\s+\d{4})\b/iu,
};
