import type { IntakeMatch } from "./intake";
export const questionnaireKinds = ["unpaid", "delivery", "contract"] as const;
export type Questionnaire = {
  kind: (typeof questionnaireKinds)[number];
  extra: string;
};
export const questionnaireTitles: Record<Questionnaire["kind"], string> = {
  unpaid: "Facture impayée",
  delivery: "Livraison contestée",
  contract: "Préparation d’un contrat",
};
export type Answers = Record<string, string>;
export type Question = {
  id: string;
  label: string;
  short: string;
  options?: string[];
  max?: number;
};
export function questions({ kind, extra }: Questionnaire, a: Answers) {
  const fields: Question[] = [
    {
      id: "counterparty",
      label: "Quel est le nom de l’autre partie ?",
      short: "Autre partie",
      max: 200,
    },
    {
      id: "reference",
      label:
        kind === "contract"
          ? "Quel est l’objet du contrat ?"
          : "Quelle est la référence de la commande ou de la facture ?",
      short: kind === "contract" ? "Objet du contrat" : "Référence",
      max: 200,
    },
  ];
  const pieces: string[] = [];
  if (kind === "unpaid") {
    fields.push(
      {
        id: "amount",
        label:
          "Quel montant reste impayé, dans quelle devise et depuis quelle date ?",
        short: "Impayé",
      },
      {
        id: "partial",
        label: "Un paiement partiel a-t-il été effectué ?",
        short: "Paiement partiel",
        options: ["Oui", "Non", "Je ne sais pas"],
      },
    );
    pieces.push("Facture et conditions de règlement");
    if (a.partial === "Oui") {
      fields.push({
        id: "payments",
        label: "Précisez le montant et la date de chaque règlement.",
        short: "Règlements intervenus",
      });
      pieces.push("Justificatifs des paiements partiels");
    }
    fields.push({
      id: "dispute",
      label: "La livraison est-elle contestée ?",
      short: "Livraison contestée",
      options: ["Oui", "Non", "Sans objet"],
    });
  }
  if (kind === "delivery" || (kind === "unpaid" && a.dispute === "Oui")) {
    fields.push(
      {
        id: "issue",
        label: "Quel est le motif de la contestation ?",
        short: "Motif de la contestation",
        options: ["Retard", "Non-conformité", "Livraison incomplète", "Autre"],
      },
      {
        id: "receipt",
        label: "Disposez-vous du bon de réception ?",
        short: "Bon de réception disponible",
        options: ["Oui", "Non"],
      },
    );
    if (a.receipt !== "Non") pieces.push("Bon de réception");
    if (a.receipt === "Oui") {
      fields.push({
        id: "reservations",
        label: "Quelles réserves figurent sur ce bon ?",
        short: "Réserves",
      });
    } else if (a.receipt === "Non") {
      fields.push({
        id: "substitute",
        label: "Comment la remise ou son absence peut-elle être documentée ?",
        short: "Autre preuve de livraison",
      });
      pieces.push("Autres preuves de livraison ou de son absence");
    }
    fields.push({
      id: "exchanges",
      label: "Quels échanges avez-vous eus et quand ?",
      short: "Échanges relatifs à la livraison",
    });
    pieces.push("Correspondance relative à la livraison");
  }
  if (kind === "contract") {
    fields.push(
      {
        id: "term",
        label: "Quelle durée envisagez-vous ?",
        short: "Durée envisagée",
      },
      {
        id: "draft",
        label: "Disposez-vous déjà d’un projet ?",
        short: "Projet existant",
        options: ["Oui", "Non"],
      },
    );
    if (a.draft === "Oui") {
      fields.push({
        id: "changes",
        label: "Quels points souhaitez-vous modifier ?",
        short: "Modifications envisagées",
      });
      pieces.push("Dernière version du projet de contrat");
    } else if (a.draft === "Non")
      fields.push({
        id: "terms",
        label: "Quelles conditions avez-vous déjà convenues ?",
        short: "Conditions évoquées",
      });
  }
  fields.push({
    id: "objective",
    label: "Quel résultat recherchez-vous ?",
    short: "Objectif",
  });
  if (extra) fields.push({ id: "extra", label: extra, short: extra });
  return {
    fields: fields.map((f) => ({
      ...f,
      label: f.label.replace(/ +\?$/u, "\u00a0?"),
    })),
    pieces,
  };
}
export function activeAnswers(q: Questionnaire, a: Answers) {
  return Object.fromEntries(
    questions(q, a).fields.map((f) => [f.id, a[f.id] ?? ""]),
  );
}
// A field omitted from the letter still drives its branch unless counsel
// explicitly corrects it. Never mutate the client's original answers.
export function reviewSelection(
  template: Questionnaire,
  original: Answers,
  values: Answers,
  pieces: string[],
) {
  const active = questions(template, { ...original, ...values });
  const fields = new Set(active.fields.map((f) => f.id));
  return {
    active,
    values: Object.fromEntries(
      Object.entries(values).filter(([id]) => fields.has(id)),
    ),
    pieces: pieces.filter((label) => active.pieces.includes(label)),
  };
}
export type FormProgress = {
  revision: number;
  sealed?: string;
  submittedAt?: string;
};
export type QuestionnaireReview = {
  values: Answers;
  pieces: string[];
  at: string;
  reviewer: string;
  fileRevision?: number;
  draftId?: string;
};
export type QuestionnaireRecord = {
  id: string;
  template: Questionnaire;
  expiresAt: string;
  revoked: boolean;
  answers?: Answers;
  submittedAt?: string;
  review?: QuestionnaireReview;
  outdated?: boolean;
  contactRevision?: number;
  openingCheck?: ConflictPreview;
};
export type ConflictPreview = { matches: IntakeMatch[]; stamp: string };
