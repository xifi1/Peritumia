import { fold } from "./office-intake";

// Each axis describes a situation, with both ordinary language and legal
// formulations. Matches are signals for retrieval, never legal qualifications.
const situations: [string, RegExp][] = [
  [
    "Recouvrement de créance",
    /impay\w*|recouvrement|creances? exigibles?|injonction de payer|factures? (?:restees? )?(?:echues?|en souffrance|non reglees?)|defaut de (?:reglement|paiement)|retard de paiement|(?:pas|jamais|plus) (?:ete )?(?:paye\w*|regle\w*)|(?:refus\w*|oublie\w*) de (?:me )?(?:payer|regler)|(?:ne|n ) ?(?:paie|paye|regle) (?:pas|plus)|doit (?:encore )?de l argent/,
  ],
  [
    "Mise en demeure",
    /mise?s? en demeure|sommation de payer|relances? (?:restees? )?(?:infructueuses?|sans (?:effet|reponse))|malgre (?:les |nos |mes |plusieurs )?relances?/,
  ],
  [
    "Rupture du contrat",
    /(?:rupture|resiliation|resolution|fin) (?:anticip\w+ )?(?:unilaterale )?(?:du |de |d un )?(?:contrat|bail|convention)|(?:mettre fin a|rompre|resilier|arreter) (?:notre|le|mon|un|son) (?:contrat|bail|abonnement)|clause resolutoire/,
  ],
  [
    "Rupture brutale des relations commerciales",
    /rupture brutale|relation\w* commerciale\w* etablie\w*|(?:fournisseur|client|distributeur).{0,55}(?:du jour au lendemain|sans preavis|cesse les commandes)/,
  ],
  [
    "Responsabilité contractuelle",
    /responsabilite contractuelle|obligation de (?:moyens|resultat)|(?:inexecution|manquement|faute) contractuel\w*|(?:pas|jamais) respect\w* (?:son |ses |le |les )?(?:engagements?|contrat)|non respect du contrat/,
  ],
  [
    "Retard de livraison",
    /(?:retard|defaut) (?:de |dans la )?(?:livraison|delivrance)|(?:jamais|pas|tardivement) livr\w*|delai de livraison|(?:livre\w*|commande) (?:avec du |en )?retard/,
  ],
  [
    "Vices cachés",
    /vices? (?:caches?|redhibitoires?)|garantie des defauts|defaut\w* (?:non |in)apparent\w*|(?:panne|defaut|probleme).{0,45}apres l achat/,
  ],
  [
    "Limitation de responsabilité",
    /clause\w* (?:limitative\w*|exoneratoire\w*)|plafond (?:de responsabilite|d indemnisation)|(?:exclure|limiter|limite|plafonner) (?:la |sa |notre )?responsabilite/,
  ],
  [
    "Clause pénale",
    /clause penale|penalites? contractuelles?|penalite\w* (?:excessive\w*|disproportionnee\w*)/,
  ],
  [
    "Non-concurrence",
    /non concurrence|interdiction de concurrencer|(?:travailler|partir) chez (?:un |le )?concurrent/,
  ],
  [
    "Droit de rétractation",
    /retractation|se retracter|changer d avis.{0,30}(?:achat|commande)|annuler (?:mon |la )?commande/,
  ],
  [
    "Licenciement",
    /licenciement\w*|cause reelle et serieuse|(?:ete |me |va me )?(?:licencie\w*|renvoye\w*|vire\w*) (?:du |de mon |sans |pour |par )|perdu mon emploi|rupture du contrat de travail/,
  ],
  [
    "Rappel de salaire",
    /rappels? de (?:salaire|remuneration)|(?:salaire|paie|paye|remuneration) (?:manquant\w*|impaye\w*|non verse\w*|en retard)|(?:pas|jamais|plus) (?:recu|touche|verse|paye) (?:mon |son |le |de )?(?:salaire|paie|remuneration)|creances? salariales?/,
  ],
  [
    "Heures supplémentaires",
    /heures? (?:sup\w*|non payees?|en plus)|duree (?:legale |effective )?du travail|travaille\w* (?:plus de|au dela)/,
  ],
  [
    "Harcèlement moral",
    /harcelement moral|agissements repetes|degradation des conditions de travail|humiliation\w* (?:au travail|repetees?)/,
  ],
  [
    "Bail d’habitation",
    /baux d habitation|bail (?:d habitation|locatif)|locataire\w*|bailleur\w*|loyers?|location (?:d un |de )?(?:appartement|logement)/,
  ],
  [
    "Décence du logement",
    /(?:logement|habitation) (?:in)?decent\w*|insalubrite|(?:appartement|logement|maison|bailleur|proprietaire).{0,60}(?:fuite|humidite|moisissure|insalubre|sans chauffage)|(?:obligation de delivrance|travaux) du bailleur/,
  ],
  [
    "Dépôt de garantie",
    /depot de garantie|restitution de (?:la |ma )?caution|(?:rendre|garde|rendu|recuperer) (?:la |ma )?caution/,
  ],
  [
    "Expulsion locative",
    /expulsion\w*|commandement de quitter|(?:mettre|mis) (?:a la porte|dehors)|quitter les lieux/,
  ],
  [
    "Responsabilité décennale",
    /(?:responsabilite|garantie) decennale|impropre a sa destination|(?:fissures?|malfacons?).{0,45}(?:maison|immeuble|construction|travaux|chantier)/,
  ],
  [
    "Réparation du préjudice",
    /dommages (?:et )?interets|reparation (?:integrale |du prejudice)|indemnisation\w*|(?:faire |etre )?indemnise\w*|prejudice (?:moral|corporel|materiel)|compenser (?:ma |la )?perte/,
  ],
  [
    "Prescription extinctive",
    /prescription (?:extinctive|biennale|quinquennale|acquise)|delai\w* de prescription|action prescrite|(?:trop tard|combien de temps) pour (?:agir|saisir|reclamer)|interruption de la prescription/,
  ],
  [
    "Charge de la preuve",
    /charge de la preuve|(?:qui|dois je|doit) (?:doit )?(?:le )?(?:prouver|demontrer)|incombe de prouver|preuve des obligations/,
  ],
  [
    "Pension alimentaire",
    /pension\w* alimentaire\w*|contribution a l entretien|(?:payer|partager) les frais des enfants/,
  ],
  [
    "Résidence de l’enfant",
    /garde alternee|residence (?:alternee|habituelle de l enfant)|droit de visite|garde des enfants/,
  ],
  [
    "Données personnelles",
    /donnees? (?:a caractere personnel|personnelles?)|rgpd|(?:responsable|sous traitant) du traitement|droit a l effacement|supprimer mes donnees/,
  ],
  [
    "Contrefaçon",
    /contrefacon|atteinte (?:a la marque|aux droits d auteur)|(?:utilise|copie|reproduit) (?:mon |ma |notre )?(?:logo|marque|photo|oeuvre) sans/,
  ],
  [
    "Rupture conventionnelle",
    /rupture conventionnelle|separation a l amiable.{0,30}(?:employeur|entreprise)|homologation de la rupture/,
  ],
  [
    "Cautionnement",
    /cautionnement|engagement de caution|caution solidaire|(?:me |se )?porter garant/,
  ],
  [
    "Redressement fiscal",
    /redressement fiscal|proposition de rectification|controle fiscal|verification de comptabilite/,
  ],
].map(([label, pattern]) => [
  String(label),
  new RegExp("\\b(?:" + (pattern as RegExp).source + ")\\b"),
]);

function normalize(input: string) {
  return fold(input).replace(/[^a-z0-9]+/g, " ");
}
function themes(text: string) {
  return situations.filter(([, pattern]) => pattern.test(text));
}

// Only catalogue labels can leave this function, never free words, names,
// numbers or passages from a Word selection.
export function suggestedTerms(selection: string) {
  return themes(normalize(selection.slice(0, 4000)))
    .slice(0, 3)
    .map(([label]) => label)
    .join(" ");
}

const filler = new Set(
  "alors apres avant avec avoir cette comme dans devons doit dossier elle encore etre faire faut leurs meme notre nous pour quand quel quelle quelles quels question recherche sont toujours trouver vous".split(
    " ",
  ),
);

// Sparse topic vectors augmented with stems. Each window is projected onto
// the query's axes. A topic match weighs as much as three lexical matches.
// The overlap keeps a phrase spanning a boundary in at least one window.
export function contextualRanker(query: string) {
  const q = normalize(query);
  const topics = themes(q);
  const roots = [
    ...new Set(
      q
        .split(" ")
        .filter((word) => word.length >= 4 && !filler.has(word))
        .map(stem),
    ),
  ];
  const norm = Math.sqrt(topics.length * 9 + roots.length);
  return (input: string) => {
    if (!norm) return;
    let best: { score: number; excerpt: string; signals: string[] } | undefined;
    for (let start = 0; start < input.length; start += 480) {
      const raw = input.slice(start, start + 600);
      const text = normalize(raw);
      const signals: string[] = [];
      let at = Infinity;
      for (const [label, pattern] of topics) {
        const pos = text.search(pattern);
        if (pos < 0) continue;
        signals.push(label);
        at = Math.min(at, pos);
      }
      const words = new Set(text.split(" ").map(stem));
      const overlap = roots.filter((root) => words.has(root));
      if (
        !signals.length &&
        overlap.length < Math.max(2, Math.ceil(roots.length * 0.6))
      )
        continue;
      const cosine = Math.sqrt(9 * signals.length + overlap.length) / norm;
      const score = Math.round(100 * cosine);
      if (best && best.score >= score) continue;
      if (!signals.length) {
        at = text.indexOf(overlap[0]);
        signals.push("Vocabulaire commun");
      }
      // Map the normalized offset back to the original passage, including line breaks.
      const offset = (text.slice(0, at).match(/[a-z0-9]+/g) ?? []).length;
      const anchor = [...fold(raw).matchAll(/[a-z0-9]+/g)][offset]?.index ?? 0;
      const from = Math.max(0, start + anchor - 76);
      const to = from + 275;
      best = {
        score,
        signals,
        excerpt:
          (from ? "…" : "") +
          input.slice(from, to).replace(/\s+/g, " ").trim() +
          (input.length > to ? "…" : ""),
      };
      if (score === 100) break;
    }
    return best;
  };
}
function stem(word: string) {
  return word.length > 5
    ? word.replace(/(?:ements?|ations?|ees?|es?|s)$/, "")
    : word;
}
