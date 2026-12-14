import { balance, type Treatment } from "../../shared/prebilling";
import type { Example } from "./example";
import {
  brumes,
  consultedAt,
  decision,
  demoBill,
  installment,
  instruments,
  publications,
  quote,
  rivage,
  searches,
  verriere,
} from "./journeyData";

const [regulation] = publications;
const [contract, amendment] = instruments;
const [query] = searches;
const notice = rivage.issues[4];
const message = brumes.pieces[7];

function invoicePreview(treatment: Treatment) {
  const batch = demoBill(treatment, true, true, installment);
  const action = {
    charge: "Le cabinet facture aussi les 30 minutes de rédaction.",
    gift: "Le cabinet offre les 30 minutes à titre commercial.",
    defer:
      "Le cabinet reporte les 30 minutes pour les revoir au prochain relevé.",
  }[treatment];
  return `${action}\nSur ${batch.charges / 100} € TTC d’honoraires, la provision de ${batch.advances / 100} € ramène le net à payer à ${batch.total / 100} €. Après un nouveau versement de ${installment / 100} €, il reste *${balance(batch) / 100} € à régler*.`;
}

const missing = brumes.requests.filter(({ received }) => !received);
const client = missing.filter(({ provider }) => provider === "Client");

export const cabinet = {
  questionnaire: {
    context:
      "Avant l’entretien avec la gérante de l’Atelier des Brumes, préparez un questionnaire sur la livraison contestée des tables.",
    panels: [
      {
        kind: "choice",
        label: "Côté cliente",
        title: "Livraison contestée · Commande MS-417",
        question: "Disposez-vous du bon de réception ?",
        options: [
          [
            "Oui",
            "Quelles réserves figurent sur ce bon ?\nLa gérante peut reprendre la mention sur les *deux plateaux endommagés*.",
          ],
          [
            "Non",
            "Comment la remise ou son absence peut-elle être documentée ?\nLa gérante peut indiquer les *photos ou les échanges disponibles*.",
          ],
        ],
        note: "Changer de réponse retire les champs devenus inutiles. Transmettez le lien et le code par deux canaux distincts. La cliente peut reprendre son brouillon chiffré avant transmission tant que l’accès reste valide.",
      },
      {
        kind: "fields",
        label: "Côté cabinet",
        title: "Exemple de sélection si la cliente dispose du bon",
        rows: [
          [
            "Réponse reçue",
            "Deux plateaux présentent un éclat sur le chant, emballages déchirés.",
          ],
          [
            "À reprendre",
            "La copie remise au restaurant mentionne *deux plateaux abîmés*.",
          ],
          [
            "À demander",
            "Les photographies d’origine et la correspondance avec le transporteur.",
          ],
        ],
        note: "Ne reprenez que les données nécessaires au courrier. La réponse d’origine reste consultable. Pour recevoir les fichiers, ouvrez un dépôt distinct.",
        source: {
          label: "RGPD, art. 5, § 1, c) · Minimisation",
          url: "https://eur-lex.europa.eu/legal-content/FR/TXT/?uri=CELEX:32016R0679#art_5",
        },
      },
    ],
    link: { label: "Voir le bon signé", href: "/demo#brumes/pieces/3" },
  },
  "jurisprudence-word": {
    context:
      "Le cabinet prépare dans Word une demande de justificatifs pour la librairie La Verrière. Quelle est la portée de l’arrêt sur les charges de chauffage ?",
    panels: [
      {
        kind: "compare",
        label: "Sélection",
        title: "Du courrier à la recherche Judilibre",
        left: [
          "Passage du projet",
          "En vue de l’échange du 17 décembre, nous vous prions de nous adresser les *factures de chauffage* […]",
        ],
        right: [
          "Requête publique à relire",
          "bail commercial justificatifs de charges",
        ],
        note: "Retirez de la requête tout détail confidentiel ou identifiant et vérifiez le filtre de juridiction. La sélection Word reste dans l’éditeur. Cette démo ne sollicite pas Judilibre.",
      },
      {
        kind: "choice",
        label: "Portée",
        title: decision.label + " · § 9",
        question: "Quel point du projet examinez-vous ?",
        options: [
          [
            "Envoi des justificatifs",
            "L’arrêt *appuie la demande d’envoi* si le bail commercial a été conclu ou renouvelé à compter du 5 novembre 2014 (art. R. 145-36). Vérifiez cette date et conservez la preuve de la demande au bailleur.",
          ],
          [
            "Clé de répartition",
            "Question *à distinguer*. L’arrêt ne tranche pas le passage de 12 % à 15 % dans ce bail. Examinez la clause de révision et la grille de calcul.",
          ],
        ],
        note:
          "Extrait des motifs à qualifier avant insertion en fin de document · « […] " +
          quote +
          " ».",
        source: decision,
      },
    ],
    link: {
      label: "Lire le projet de courrier",
      href: "/demo#verriere/travaux/1",
    },
  },
  declencheurs: {
    context:
      "La Verrière attend les factures de chauffage et les grilles de répartition. Essayez deux règles avec le même événement.",
    panels: [
      {
        kind: "choice",
        label: "Condition",
        title: "Le cabinet vient d’accepter les factures",
        question: "Quand ouvrir la procédure de contrôle des charges ?",
        options: [
          [
            "Factures reçues",
            "*Condition remplie.* Les factures ont été acceptées après activation de la règle. Au prochain contrôle, le rapport pourra proposer le lancement.",
          ],
          [
            "Toutes les pièces reçues",
            "*En attente.* L’annexe signée et les factures sont disponibles. La grille de répartition et sa date de prise d’effet manquent encore.",
          ],
        ],
        note: "Le premier contrôle prend les pièces déjà présentes comme point de départ. Un dossier inchangé ne fait pas repartir la procédure.",
      },
      {
        kind: "fields",
        label: "Procédure",
        title: "Contrôle des charges · Suite à donner",
        rows: [
          ["Responsable", verriere.deadlines[0].assignee],
          ["Par défaut", "Le rapport propose de lancer la procédure."],
          [
            "Avec démarrage automatique",
            "Au prochain contrôle, si la condition est remplie, la première étape s’ouvre pour *vérifier les périodes facturées*.",
          ],
        ],
        note: "Cette procédure est interne au cabinet. Le responsable relit les pièces et décide des suites. La règle ne saisit aucune juridiction et n’envoie aucun courrier au bailleur.",
      },
    ],
    link: {
      label: "Consulter les pièces attendues",
      href: "/demo#verriere/client",
    },
  },
  prefacturation: {
    context:
      "Dans cette simulation, la convention écrite avec l’Atelier des Brumes prévoit 240 € TTC par heure. Le cabinet a consacré une heure à l’analyse et 30 minutes au projet de courrier. Il a reçu 100 € de provision.",
    panels: [
      {
        kind: "choice",
        label: "Arbitrage",
        title: `Simulation avec provision et règlement de ${installment / 100} €`,
        question: "Comment traiter le projet de courrier ?",
        options: [
          ["Facturer", invoicePreview("charge")],
          ["Offrir", invoicePreview("gift")],
          ["Reporter", invoicePreview("defer")],
        ],
        note: "Le temps passé reste enregistré. Peritumia demande un motif pour offrir ou reporter une diligence. La préfacture est un relevé interne. La provision se déduit une seule fois.",
        source: {
          label: "Code de déontologie des avocats, art. 10",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000047776360",
        },
      },
      {
        kind: "timeline",
        label: "Rapprochement",
        title: "Du relevé interne au règlement",
        events: [
          [
            "Préparation",
            "Valider les lignes retenues",
            "Réserver le CSV aux personnes habilitées. Il contient l’identité du client et les motifs des arbitrages.",
          ],
          [
            "Facture",
            "Rattacher la référence externe",
            "Indiquer la référence de la facture émise et son échéance.",
          ],
          [
            "Paiement",
            "Contrôler le virement",
            `Rapprocher le versement de *${installment / 100} €* avec sa référence unique, puis vérifier le solde avant toute relance.`,
          ],
        ],
        note: "Le cabinet émet la facture dans son logiciel de facturation. Avant le règlement définitif, il remet au client un compte détaillé mentionnant les sommes déjà reçues.",
        source: {
          label: "Code de déontologie des avocats, art. 12",
          url: "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000047776364",
        },
      },
    ],
  },
  comparaison: {
    context:
      "Les projets Rivage sont en négociation. Imaginez la suite si Epsilon et Zêta signaient un contrat puis un avenant modifiant le préavis.",
    panels: [
      {
        kind: "compare",
        label: "Sources",
        title: "Préavis de non-renouvellement · Hypothèse de travail",
        left: [
          contract.effect + " · " + contract.page,
          contract.context + " Le préavis est de *" + contract.period + "*.",
        ],
        right: [
          amendment.effect + " · " + amendment.page,
          amendment.context + " Le préavis est de *" + amendment.period + "*.",
        ],
        note: "Ouvrez les passages dans les PDF signés et contrôlez leur transcription. La date de signature seule ne désigne pas le texte à retenir.",
      },
      {
        kind: "choice",
        label: "Motif",
        title: "Choix du passage à conserver",
        question: "Quand la notification est-elle prévue ?",
        options: [
          [
            "Le 15 juin 2027",
            contract.reason + " Je retiens *" + contract.period + "*.",
          ],
          [
            "Le 15 juillet 2027",
            amendment.reason + " Je retiens *" + amendment.period + "*.",
          ],
        ],
        note: "Les parties ont ici convenu du changement de préavis. Votre choix dans l’historique ne modifie pas le contrat. Vérifiez l’échéance annuelle et les modalités de notification avant de valider l’obligation.",
        source: {
          label: "Code civil, art. 1193",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000032041314",
        },
      },
    ],
    link: { label: "Voir les projets d’origine", href: "/demo#rivage/pieces" },
  },
  "recherche-locale": {
    context:
      "Epsilon veut savoir comment sortir du contrat de maintenance proposé par Zêta. Retrouvez les passages utiles sans connaître la formulation des projets.",
    panels: [
      {
        kind: "choice",
        label: "Recherche",
        title: "« " + query.query + " »",
        question: "Comment rechercher cette formulation dans les pièces ?",
        options: [
          [
            "Texte seul",
            "Aucune pièce ne reprend tous les termes. Essayez la recherche sémantique ou reformulez votre question.",
          ],
          [
            "Recherche sémantique",
            "Le thème *Rupture du contrat* fait ressortir les deux projets de maintenance et un courriel évoquant la fin du contrat. Vérifiez la clause 5 des deux projets.",
          ],
        ],
        note: "Le moteur rapproche les termes sur le serveur du cabinet, dans les documents que vous pouvez consulter. Un rapprochement demande une relecture.",
      },
      {
        kind: "compare",
        label: "Extraits",
        title: "Rivage · Clause 5 des deux projets",
        left: [
          "Pièce n° 1 · Version A",
          notice.left.quote.replace("trente jours", "*trente jours*"),
        ],
        right: [
          "Pièce n° 2 · Version B",
          notice.right.quote.replace(
            "quatre-vingt-dix jours",
            "*quatre-vingt-dix jours*",
          ),
        ],
        note: "Les clauses portent sur la sortie à l’échéance. Elles ne règlent pas à elles seules la question d’une rupture anticipée. Aucun des projets n’est signé.",
      },
    ],
    link: {
      label: "Consulter les deux clauses",
      href: "/demo#rivage/analyse/5",
    },
  },
  connecteurs: {
    context:
      "Rattachez le courriel de Transports Lysandre au dossier de l’Atelier des Brumes puis vérifiez la date du rendez-vous avec la gérante dans Outlook.",
    panels: [
      {
        kind: "fields",
        label: "Courriel",
        title: "Aperçu du message · Boîte IMAP ou Outlook",
        rows: [
          ["Objet", "Livraison MS-417, Angers – Nantes"],
          ["Extrait", message.body.split("\n\n")[2]],
          ["Dossier proposé", brumes.title],
        ],
        note: "Avant de classer le message, contrôlez son origine, les pièces jointes et les droits d’accès au dossier pour préserver le secret professionnel. Aucune boîte réelle n’est consultée ici.",
        source: {
          label: "Loi du 31 décembre 1971, art. 66-5 · Secret professionnel",
          url: "https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000023780802",
        },
      },
      {
        kind: "choice",
        label: "Agenda",
        title: "Note interne du cabinet · 15 décembre à 10 h",
        question: "Quel jour propose le calendrier Outlook ?",
        options: [
          [
            "15 décembre",
            "La note et le calendrier concordent. Vérifiez *l’échéance déjà inscrite* pour éviter un doublon.",
          ],
          [
            "16 décembre",
            "*Date à vérifier.* Confirmez le changement avec la cliente avant de modifier le rendez-vous du 15 décembre.",
          ],
        ],
        note: "Un changement côté Outlook revient à la relecture. Le rendez-vous interne reste distinct d’un délai de procédure.",
      },
    ],
    link: { label: "Lire la note interne", href: "/demo#brumes/pieces/6" },
  },
  "signature-simple": {
    context:
      "La Verrière envisage de signer un mandat pour demander les justificatifs au bailleur. Examinez le document et sa preuve dans cette simulation.",
    panels: [
      {
        kind: "document",
        label: "Mandat",
        title: "PDF à vérifier · Extrait fictif",
        paragraphs: [
          "Au nom de La Verrière, je mandate le Cabinet des Alizés pour demander au bailleur les justificatifs de chauffage du local 04, de juillet à novembre 2026.",
          "Le relevé du gestionnaire indique *1 200 €*. Ce mandat n’autorise ni à reconnaître une dette ni à transiger.",
        ],
        note: "Vérifiez les pouvoirs de la gérante et comparez le PDF simplifié au Word avant publication. Pour signer, elle télécharge le PDF, déclare son nom et confirme son consentement. Elle peut aussi refuser.",
        source: {
          label: "Code de déontologie des avocats, art. 8 · Mandat",
          url: "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000047776446",
        },
      },
      {
        kind: "choice",
        label: "Preuve",
        title: "Vérification locale du PDF avec sa preuve JSON",
        question: "Quel fichier accompagne la preuve détachée ?",
        options: [
          [
            "PDF d’origine",
            "Les empreintes concordent entre ces deux fichiers. Contrôlez aussi la référence et les empreintes dans *l’historique de l’espace client* et conservez les deux fichiers.",
          ],
          [
            "PDF modifié",
            "*Empreinte différente.* Cette preuve ne correspond pas au fichier modifié. Retrouvez le PDF d’origine ou soumettez une nouvelle version à signature.",
          ],
        ],
        note: "Ce procédé simple ne vérifie ni l’identité civile ni les pouvoirs et ne bénéficie pas de la présomption de fiabilité attachée à la signature qualifiée. Sa seule absence de qualification ne suffit pas à écarter une signature comme preuve. La démo ne produit aucune signature.",
        source: {
          label: "Décret n° 2017-1416 du 28 septembre 2017, art. 1",
          url: "https://www.legifrance.gouv.fr/loda/article_lc/LEGIARTI000035678046",
        },
      },
    ],
  },
  publications: {
    context:
      "Pour le projet Rivage, le cabinet examine la restitution des données en fin de prestation. Identifiez la source à citer dans sa note.",
    panels: [
      {
        kind: "choice",
        label: "Portail",
        title: "Sources juridiques · Requête publique",
        question: "Quel type de publication voulez-vous consulter ?",
        options: [
          [
            "EUR-Lex",
            "Recherchez le numéro CELEX *32016R0679*. Relisez l’article 28 dans la version applicable avant de retenir un extrait.",
          ],
          [
            "BOFiP",
            "Ce fonds concerne la doctrine fiscale. Recherchez un bulletin par son *identifiant BOI*. Pour le règlement européen, choisissez EUR-Lex.",
          ],
          [
            "CNIL ou AMF",
            "Recherchez des publications par mots-clés. La démo illustre la *notice* du moteur. Ouvrez la publication d’origine pour vérifier le contenu.",
          ],
        ],
        note: "N’envoyez que des termes publics, sans donnée du dossier. Les notices des régulateurs restent distinctes des extraits de texte. La démo ne contacte aucun portail.",
      },
      {
        kind: "fields",
        label: "Citation",
        title: regulation.title,
        rows: [
          ["Référence", regulation.reference],
          ["Extrait", "« " + regulation.text + " […] »"],
          ["Consultation fictive", "EUR-Lex · " + consultedAt],
          ["Destination", "Rivage · Note sur la réversibilité"],
        ],
        note: "Si Zêta est sous-traitante, l’écrit doit prévoir ce choix en fin de prestation et la destruction des copies, sauf conservation imposée par le droit de l’Union ou d’un État membre. Le format CSV et le délai d’export restent à négocier.",
        source: { label: "EUR-Lex · RGPD, article 28", url: regulation.url },
      },
    ],
  },
  agents: {
    context:
      "Camille prépare le rendez-vous avec la gérante de l’Atelier des Brumes. Elle souhaite suivre les justificatifs encore attendus.",
    panels: [
      {
        kind: "choice",
        label: "Contrôle",
        title: "Justificatifs manquants · Dossier " + brumes.reference,
        question: "À quel rythme examiner les justificatifs ?",
        options: [
          [
            "Chaque jour",
            "Un contrôle *toutes les 24 heures* permet de suivre le dossier avant l’entretien. Le serveur doit être en fonctionnement.",
          ],
          [
            "Chaque semaine",
            "Un contrôle *tous les sept jours* risque d’arriver après le rendez-vous. Lancez une analyse manuelle pour consulter l’état actuel.",
          ],
        ],
        note: "L’agent applique les critères programmés localement. Un contrôle périodique ne garantit pas une alerte à temps. Vérifiez les échéances séparément. Aucun courriel ne part.",
      },
      {
        kind: "fields",
        label: "Rapport",
        title: "Analyse manuelle · 12 décembre 2026",
        rows: [
          [
            "Consigne",
            "Vérifier les *" +
              missing.length +
              " justificatifs attendus* avant de préparer la relance.",
          ],
          ["Client", client.map(({ label }) => label).join("\n")],
          [
            "Transporteur",
            missing.find(({ provider }) => provider === "Transports Lysandre")!
              .label,
          ],
        ],
        note: "Séparez les demandes destinées à la cliente de celle adressée au transporteur. Gardez une copie du rapport dans les travaux en créant un projet de note.",
      },
    ],
    link: { label: "Consulter le suivi client", href: "/demo#brumes/client" },
  },
} satisfies Record<string, Example>;
