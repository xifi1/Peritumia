import { contextualRanker } from "../../shared/context-search";
import { rankText, searchTerms } from "../../shared/workspace-search";
import { allocate, type Batch, type Treatment } from "../../shared/prebilling";
import type { FeeEntry } from "../../shared/matter-fees";
import { matters } from "./data";

export const brumes = matters.find((m) => m.id === "brumes")!;
export const rivage = matters.find((m) => m.id === "rivage")!;
export const verriere = matters.find((m) => m.id === "verriere")!;
export const decision = verriere.questions[0].reasoning.find((r) =>
  r.source?.url.endsWith("JURITEXT000053430199"),
)!.source!;
export const quote =
  "les adresser au locataire qui lui en fait la demande sans pouvoir seulement les tenir à sa disposition";
export const publications = [
  {
    fund: "EUR-Lex",
    question:
      "Si le prestataire traite des données personnelles pour son client, comment organiser leur restitution en fin de contrat ?",
    search: "32016R0679",
    title: "Règlement (UE) 2016/679 du 27 avril 2016",
    reference: "CELEX 32016R0679 · Article 28, § 3, g)",
    text: "selon le choix du responsable du traitement, supprime toutes les données à caractère personnel ou les renvoie au responsable du traitement",
    context:
      "Si Zêta agit comme sous-traitante, l’acte écrit doit aussi prévoir la destruction des copies en fin de prestation, sauf conservation imposée par le droit de l’Union ou d’un État membre. Le format d’export reste à négocier.",
    url: "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679#art_28",
  },
  {
    fund: "CNIL",
    question:
      "Quelles précautions de sécurité prévoir si le prestataire agit comme sous-traitant ?",
    search: "sécurité sous-traitance",
    title: "Sécurité : Gérer la sous-traitance",
    reference: "Fiche pratique de la CNIL · 14 mars 2024",
    text: "",
    context:
      "Cette fiche pratique de la CNIL aide à évaluer les garanties du prestataire. Pour les obligations des parties, vérifiez les articles 28 et 32 du RGPD. Seule la référence de la fiche est reprise ici.",
    url: "https://www.cnil.fr/fr/securite-gerer-la-sous-traitance",
  },
  {
    fund: "BOFiP",
    question:
      "Où vérifier la règle de numérotation des factures du prestataire ?",
    search: "BOI-TVA-DECLA-30-20-20-10",
    title: "TVA · Mentions obligatoires générales des factures",
    reference: "BOI-TVA-DECLA-30-20-20-10 · 18 octobre 2013 · II-A, § 70",
    text: "la facture doit comporter un numéro unique basé sur une séquence chronologique et continue",
    context:
      "Cette doctrine fiscale précise les conditions d’emploi de séries distinctes. Vérifiez le texte applicable à la date de facturation et la justification de chaque série.",
    url: "https://bofip.impots.gouv.fr/bofip/140-PGP.html/identifiant=BOI-TVA-DECLA-30-20-20-10-20131018",
  },
  {
    fund: "AMF",
    question:
      "Le client relève-t-il du secteur financier ? Avant de mobiliser DORA pour son contrat informatique, vérifiez le champ du règlement.",
    search: "DORA prestataires de services",
    title:
      "DORA : l’AMF publie un dossier thématique dédié à la mise en œuvre du règlement",
    reference: "Actualité de l’AMF · 23 décembre 2024",
    text: "",
    context:
      "Cette actualité de l’AMF ne suffit pas à établir que DORA s’applique au projet Rivage. Vérifiez le statut des parties, les services fournis et les exclusions de l’article 2 du règlement (UE) 2022/2554.",
    url: "https://www.amf-france.org/fr/actualites-publications/actualites/dora-lamf-publie-un-dossier-thematique-dedie-la-mise-en-oeuvre-du-reglement",
  },
];

export const searches = [
  { id: rivage.id, query: "Comment résilier le contrat ?" },
  { id: brumes.id, query: "Le restaurant conteste la livraison" },
];

// Run the product's local topic and text rankers on the fictional exhibits only.
export function findExhibits(input: string, semantic: boolean, folder: string) {
  const query = input.trim();
  if (query.length < 2) return [];
  const context = semantic ? contextualRanker(query) : undefined;
  const terms = searchTerms(query, false);
  return matters
    .filter((m) => !folder || folder === m.id)
    .flatMap((matter) =>
      matter.pieces.flatMap(({ title, body }, index) => {
        const text = title + " · " + body;
        const topic = context?.(text);
        const exact = rankText(terms, text, false);
        const excerpt = topic?.excerpt || exact?.excerpt;
        if (!excerpt) return [];
        return [
          {
            matter,
            index,
            title,
            excerpt,
            signals: topic?.signals ?? ["Correspondance textuelle"],
            score:
              (exact?.score ?? 0) +
              (topic?.score ?? 0) +
              (rankText(terms, title, false) ? 6 : 0),
          },
        ];
      }),
    )
    .sort((a, b) => b.score - a.score);
}

const entries: FeeEntry[] = [
  {
    id: "deposit",
    kind: "advance",
    date: "2026-12-01",
    label: "Provision reçue",
    cents: 10000,
    approval: "",
  },
  {
    id: "reading",
    kind: "service",
    date: "2026-12-09",
    label: "Analyse des conclusions",
    cents: 24000,
    approval: "",
  },
  {
    id: "letter",
    kind: "service",
    date: "2026-12-12",
    label: "Projet de courrier",
    cents: 12000,
    approval: "",
  },
];

export function demoBill(
  decision: Treatment,
  advance: boolean,
  invoiced: boolean,
  paid: number | "full",
): Batch {
  const allocation = allocate(
    entries,
    {
      revision: 1,
      statementRevision: 1,
      batches: [],
      minutes: { reading: 60, letter: 30 },
      mayExport: true,
      exports: {},
    },
    { letter: decision },
    advance,
    {
      letter:
        decision === "gift"
          ? "Geste commercial"
          : "À revoir au prochain relevé",
    },
  );
  return {
    ...allocation,
    id: "demo-brumes-1",
    matterReference: brumes.reference,
    client: brumes.client,
    number: 1,
    date: "2026-12-12",
    note: "Simulation",
    invoice: invoiced
      ? { reference: "FAC-2026-014", due: "2027-01-11" }
      : undefined,
    payments: paid
      ? [
          {
            date: "2026-12-12",
            cents: paid === "full" ? allocation.total : paid,
            reference: "VIR-512",
          },
        ]
      : [],
    reminders: [],
  };
}

export const installment = 5000;
export const consultedAt = "12 décembre 2026 à 11 h 30, Paris";

export const instruments = [
  {
    title: "Contrat initial",
    page: "p. 4",
    period: "30 jours",
    context:
      "Le client peut s’opposer à la reconduction du contrat à son échéance annuelle.",
    effect: "Contrat signé le 5 janvier 2027",
    reason:
      "Pour les notifications antérieures au 1er juillet 2027, l’avenant ne modifie pas encore le préavis.",
  },
  {
    title: "Avenant n° 1",
    page: "p. 1",
    period: "45 jours",
    context:
      "Pour les notifications à compter du 1er juillet 2027, l’article 5 du contrat est modifié.",
    effect: "Avenant signé le 1er juin 2027",
    reason:
      "Pour les notifications à compter du 1er juillet 2027, l’avenant modifie expressément le délai de l’article 5.",
  },
];
