import type { ClauseText, NegotiationPosition } from "./clauses";

// Starting points for review. Only a workspace publication enters its catalogue.
type Example = [
  title: string,
  family: string,
  party: string,
  guidance: string,
  body: string,
  position?: NegotiationPosition,
];
const serviceExamples: Example[] = [
  [
    "Réversibilité · restitution simple",
    "Fin de contrat",
    "Client",
    "Pour une reprise autonome des données. Préciser le format exploitable attendu.",
    "À la fin de la prestation, le prestataire remet au client ses données au format {{Format de restitution}}, dans un délai de {{Délai de restitution}}.",
  ],
  [
    "Réversibilité · reprise accompagnée",
    "Fin de contrat",
    "Client",
    "Lorsque le client prévoit un transfert à une nouvelle équipe. Définir les travaux et leur prise en charge.",
    "Le prestataire accompagne le transfert vers l’équipe désignée par le client pendant {{Durée de transition}}. Cet accompagnement comprend {{Travaux de transfert}}, selon les conditions financières suivantes : {{Conditions financières}}.",
  ],
  [
    "Recette · validation expresse",
    "Livraison et recette",
    "Client",
    "Pour une livraison dont les critères de conformité sont convenus en amont.",
    "Le client examine le livrable au regard de {{Critères de recette}} dans un délai de {{Délai de vérification}} et communique par écrit son acceptation ou ses réserves.",
  ],
  [
    "Recette · livraisons par lots",
    "Livraison et recette",
    "Prestataire",
    "Pour un projet découpé en lots autonomes. Identifier la personne chargée de chaque validation.",
    "Chaque lot décrit dans {{Annexe des lots}} fait l’objet d’une recette distincte. Les observations sont adressées à {{Contact de recette}} selon le calendrier convenu dans cette annexe.",
  ],
  [
    "Gouvernance · suivi de projet",
    "Suivi de la prestation",
    "Les deux parties",
    "Pour un projet nécessitant des décisions communes régulières.",
    "Les représentants des parties se réunissent {{Fréquence}} pour examiner l’avancement des travaux. Les décisions et actions convenues sont consignées dans {{Support de suivi}}.",
  ],
  [
    "Périmètre · demande de modification",
    "Suivi de la prestation",
    "Prestataire",
    "Quand une demande additionnelle peut modifier le prix ou le calendrier.",
    "Toute demande de modification du périmètre est adressée à {{Interlocuteur}}. Le prestataire précise ses effets sur le prix et les délais. Les parties conviennent par écrit des modifications avant leur réalisation.",
  ],
  [
    "Assistance · signalement",
    "Assistance",
    "Client",
    "Pour organiser le point de contact et le suivi d’un incident.",
    "Les incidents sont signalés via {{Canal de signalement}} pendant {{Plages de service}}. Le prestataire communique une référence de suivi et indique les prochaines étapes.",
  ],
  [
    "Facturation · par jalon",
    "Prix",
    "Prestataire",
    "Lorsque chaque facture correspond à un jalon identifiable dans le projet.",
    "Le prestataire établit ses factures selon {{Échéancier}}. Chaque facture identifie le jalon concerné et comporte {{Justificatifs attendus}}.",
  ],
  [
    "Documentation · remise",
    "Livraison et recette",
    "Client",
    "Pour organiser la remise des documents nécessaires à la reprise de la prestation.",
    "Le prestataire remet {{Documents attendus}} au format {{Format documentaire}} à la date de {{Date de remise}}.",
  ],
  [
    "Confidentialité · accès au projet",
    "Confidentialité",
    "Les deux parties",
    "Pour préciser le cercle des destinataires au sein des équipes du projet.",
    "Chaque partie réserve l’accès aux informations désignées dans {{Périmètre confidentiel}} aux personnes dont la mission nécessite cet accès et leur communique les engagements de confidentialité applicables.",
  ],
  [
    "Facturation · après validation",
    "Prix",
    "Client",
    "Pour lier le paiement à une validation écrite. Vérifier les critères de recette et les conséquences d’une réserve.",
    "Le prestataire facture chaque jalon après réception de la validation écrite de {{Responsable de recette}}. La facture rappelle le livrable et la date de cette validation.",
    "client",
  ],
  [
    "Facturation · acompte et solde",
    "Prix",
    "Les deux parties",
    "Pour répartir le financement entre le lancement et la réception. Fixer la part facturée à chaque étape.",
    "Le prestataire facture {{Part au démarrage}} au lancement des travaux. Il facture le solde à la réception du livrable, constatée par {{Support de réception}}.",
    "balanced",
  ],
  [
    "Facturation · mobilisation de l’équipe",
    "Prix",
    "Prestataire",
    "Pour une prestation nécessitant la réservation d’une équipe. Préciser le montant de l’avance et sa déduction des factures suivantes.",
    "Le prestataire réserve l’équipe à réception de l’avance de {{Montant de mobilisation}}. Il déduit cette avance des factures suivantes selon {{Modalités d’imputation}}.",
    "provider",
  ],
];
const groups: { contract: string; examples: Example[] }[] = [
  { contract: "Prestation de services", examples: serviceExamples },
  {
    contract: "Accord de confidentialité",
    examples: [
      [
        "Périmètre · échanges du projet",
        "Confidentialité",
        "Les deux parties",
        "Pour un projet où plusieurs équipes échangent des documents. Décrire les supports couverts et identifier les destinataires.",
        "Les informations couvertes sont les suivantes.\n{{Informations couvertes}}\nLe destinataire réserve leur utilisation à la finalité convenue.\n{{Finalité autorisée}}\nIl limite leur communication aux destinataires suivants.\n{{Destinataires autorisés}}",
      ],
      [
        "Durée · fin des échanges et maintien de la protection",
        "Durée",
        "Les deux parties",
        "Préciser séparément le début des échanges protégés et le terme de l’obligation pour les informations déjà reçues.",
        "Les parties retiennent le calendrier suivant pour les échanges et pour la protection des informations déjà communiquées.\n{{Prise d’effet et durée}}\nElles consignent la date de clôture des échanges dans {{Support de clôture}}.",
      ],
      [
        "Restitution · inventaire des copies",
        "Restitution",
        "Partie communicante",
        "Pour une remise ou une suppression vérifiable. Adapter le traitement des archives et des copies de sauvegarde.",
        "À la clôture des échanges, le destinataire applique les modalités convenues ci-dessous.\n{{Sort des informations}}\nIl transmet à {{Contact de clôture}} le relevé des éléments rendus ou supprimés et y identifie les copies conservées, leur motif et leur durée de conservation.",
      ],
    ],
  },
  {
    contract: "Avenant au contrat",
    examples: [
      [
        "Avenant · repérage des clauses modifiées",
        "Modification du contrat",
        "Les deux parties",
        "Relever le numéro et l’intitulé de chaque clause dans la version signée du contrat.",
        "Le présent avenant se rapporte au document suivant.\n{{Contrat de référence}}\nLes parties consignent ci-dessous, clause par clause, le texte supprimé, ajouté ou remplacé.\n{{Modifications par clause}}",
      ],
      [
        "Avenant · commandes en cours",
        "Transition",
        "Les deux parties",
        "Pour un changement de tarif ou de périmètre en cours de commande. Identifier les commandes qui chevauchent la date retenue.",
        "Les modifications prennent effet selon les modalités suivantes.\n{{Prise d’effet des modifications}}\nLes parties appliquent aux opérations déjà engagées les dispositions ci-dessous.\n{{Traitement des opérations en cours}}",
      ],
    ],
  },
  {
    contract: "Procès-verbal de recette",
    examples: [
      [
        "Recette · relevé des essais",
        "Vérifications",
        "Client",
        "Pour une livraison comprenant plusieurs versions ou lots. Indiquer pour chaque essai la version examinée et le relevé disponible.",
        "La vérification a porté sur les livrables suivants.\n{{Livrables présentés à la recette}}\nLes participants consignent pour chacun le critère examiné, le résultat observé et la référence du relevé.\n{{Critères et résultats par livrable}}",
      ],
      [
        "Recette · suivi des réserves",
        "Réserves",
        "Les deux parties",
        "Pour une recette assortie de réserves. Reporter le même identifiant dans le relevé et dans le calendrier des corrections.",
        "Les participants recensent les réserves ci-dessous.\n{{Réserves et observations}}\nIls associent chaque correction et chaque nouvelle vérification à la réserve concernée.\n{{Corrections et vérifications à venir}}",
      ],
    ],
  },
  {
    contract: "Protocole d’accord transactionnel",
    examples: [
      [
        "Transaction · délimitation du différend",
        "Périmètre de l’accord",
        "Les deux parties",
        "Pour isoler les demandes discutées. Vérifier avec les parties les questions qui restent ouvertes.",
        "Les parties identifient ainsi le différend traité par le protocole.\n{{Objet précis du différend réglé}}\nElles réservent les questions suivantes.\n{{Questions expressément réservées}}",
      ],
      [
        "Transaction · suivi des engagements",
        "Exécution des engagements",
        "Les deux parties",
        "Pour des engagements exécutés en plusieurs étapes. Désigner le destinataire des justificatifs et le support commun.",
        "Les parties exécutent leurs engagements selon les modalités suivantes.\n{{Modalités d’exécution des engagements}}\nÀ chaque étape, la partie chargée de l’action adresse son justificatif à {{Destinataire des justificatifs}} et en inscrit la référence dans {{Relevé de suivi}}.",
      ],
    ],
  },
  {
    contract: "Lettre d’intention de négocier",
    examples: [
      [
        "Négociation · points ouverts",
        "Organisation des discussions",
        "Expéditeur",
        "Pour une première réunion. Distinguer les hypothèses de travail des validations déjà obtenues.",
        "Nous vous proposons de travailler sur les bases suivantes.\n{{Bases de discussion}}\nLa prochaine réunion portera en priorité sur les questions et validations suivantes.\n{{Points à négocier et validations}}",
      ],
      [
        "Négociation · réponse attendue",
        "Suite des échanges",
        "Expéditeur",
        "Pour préparer la suite des discussions. Choisir la personne chargée de centraliser les retours.",
        "Nous vous proposons l’organisation suivante pour nos échanges.\n{{Organisation des échanges}}\nNous vous invitons à adresser à {{Contact pour la réponse}} les éléments suivants.\n{{Suite attendue du destinataire}}",
      ],
    ],
  },
  {
    contract: "Contrat de sous-traitance de prestations",
    examples: [
      [
        "Sous-traitance · limites du lot",
        "Coordination",
        "Sous-traitant",
        "Pour un lot dont les limites dépendent du marché principal. Identifier le responsable des interfaces avec les autres intervenants.",
        "Le sous-traitant intervient sur le lot suivant.\n{{Lot confié et limites de prestation}}\nIl signale à {{Contact de coordination}} les demandes qui dépassent ce périmètre afin que les parties examinent leur incidence sur les travaux.",
      ],
      [
        "Sous-traitance · transmission des livrables",
        "Livraison et recette",
        "Entrepreneur principal",
        "Pour un lot livré en plusieurs étapes. Préciser le canal de remise et le destinataire des observations.",
        "Le sous-traitant dépose chaque livrable dans {{Espace de remise}} avec sa référence et sa version. L’entrepreneur principal consigne les observations selon le calendrier convenu.\n{{Calendrier et contrôle des livrables}}",
      ],
    ],
  },
  {
    contract: "Annexe de niveaux de service",
    examples: [
      [
        "Niveaux de service · calcul de l’indicateur",
        "Mesure du service",
        "Les deux parties",
        "Pour un indicateur partagé. Vérifier que les deux parties peuvent retrouver la source et reproduire le calcul.",
        "Les indicateurs et objectifs suivis sont les suivants.\n{{Indicateurs et objectifs convenus}}\nChaque relevé indique la période observée et la source utilisée selon la méthode convenue.\n{{Méthode et sources de mesure}}",
      ],
      [
        "Niveaux de service · écart entre relevés",
        "Revue des résultats",
        "Client",
        "Pour deux mesures divergentes. Identifier les données à rapprocher et la personne chargée du compte rendu.",
        "En cas d’écart entre leurs relevés, les parties rapprochent les périodes, les incidents et les exclusions consignés dans leurs sources. Elles examinent les résultats selon les modalités suivantes.\n{{Relevés et examen contradictoire}}\nElles consignent les suites retenues.\n{{Suites convenues en cas d’écart}}",
      ],
    ],
  },
  {
    contract: "Bon de commande",
    examples: [
      [
        "Commande · identification des références",
        "Détail de commande",
        "Acheteur",
        "Pour une commande rattachée à un devis. Vérifier les références, les quantités et les unités de chaque ligne.",
        "L’acheteur commande les biens ou prestations désignés ci-dessous.\n{{Lignes de commande}}\nLes références et versions des documents sur lesquels repose la commande sont les suivantes.\n{{Offre et documents de référence}}",
      ],
      [
        "Commande · remise et bon de livraison",
        "Livraison",
        "Acheteur",
        "Pour une remise sur site. Préciser le lieu, le contact et les références attendues sur le bon de livraison.",
        "Le fournisseur organise la remise selon les consignes suivantes.\n{{Consignes de livraison}}\nIl indique sur le bon de livraison la référence de la commande et les lignes effectivement remises.",
      ],
    ],
  },
  {
    contract: "Plan de réversibilité",
    examples: [
      [
        "Transfert · inventaire contradictoire",
        "Remise des éléments",
        "Repreneur",
        "Pour préparer la remise au repreneur. Identifier le format, la version et le responsable de chaque élément.",
        "L’équipe de transfert utilise l’inventaire suivant.\n{{Inventaire des éléments à transférer}}\nLe repreneur y consigne les éléments reçus et signale les écarts selon les modalités convenues.\n{{Modalités de remise et de transmission}}",
      ],
      [
        "Transfert · décision après essai",
        "Essais de reprise",
        "Les deux parties",
        "Pour une bascule précédée d’un essai. Fixer qui décide de la poursuite et où consigner le résultat.",
        "L’équipe de transfert vérifie la reprise selon les critères suivants.\n{{Essais de reprise et critères de validation}}\nElle consigne le résultat de chaque essai. Si un critère échoue, elle suit la procédure convenue.\n{{Conduite à tenir en cas d’échec}}",
      ],
    ],
  },
  {
    contract: "Notification de non-renouvellement d’un contrat",
    examples: [
      [
        "Notification · identification du périmètre",
        "Décision de non-renouvellement",
        "Expéditeur",
        "Relire la version signée du contrat, le périmètre et l’échéance visée avant envoi.",
        "Nous vous informons de notre décision de ne pas renouveler le contrat pour le périmètre suivant.\n{{Périmètre du non-renouvellement}}\nL’échéance contractuelle visée est la suivante.\n{{Échéance contractuelle visée}}",
      ],
      [
        "Notification · organisation de la sortie",
        "Fin de période",
        "Expéditeur",
        "Pour convenir des opérations pratiques qui suivent la notification. Identifier l’interlocuteur chargé de la remise.",
        "Pour préparer la fin de période, nous vous proposons l’organisation suivante.\n{{Organisation de la fin de période}}\nNous vous invitons à adresser vos observations à {{Contact de sortie}}.",
      ],
    ],
  },
  {
    contract: "Accord d’échelonnement de paiement",
    examples: [
      [
        "Échelonnement · rapprochement des versements",
        "Suivi des règlements",
        "Les deux parties",
        "Pour un règlement fractionné. Indiquer la référence à rappeler sur le versement et le support de suivi.",
        "Les versements suivent le calendrier convenu.\n{{Échéances et montants convenus}}\nChaque versement est rattaché à l’échéance concernée selon les modalités suivantes.\n{{Modalités de versement et d’imputation}}",
      ],
      [
        "Échelonnement · signalement d’une difficulté",
        "Difficulté de paiement",
        "Débiteur",
        "Pour organiser le contact en cas de difficulté. Adapter le destinataire et la manière de consigner une nouvelle proposition.",
        "En cas de difficulté sur une échéance, le débiteur identifie le versement concerné et contacte {{Interlocuteur de suivi}}. Les parties examinent la situation selon les modalités convenues.\n{{Traitement d’une difficulté de paiement}}",
      ],
    ],
  },
  {
    contract: "Contrat de licence de logiciel",
    examples: [
      [
        "Licence · identification des usages",
        "Droits d’utilisation",
        "Licencié",
        "Pour une licence délimitée par version, site ou utilisateur. Vérifier les usages convenus pour le logiciel identifié.",
        "La licence porte sur le logiciel et la version suivants.\n{{Logiciel et version concédée}}\nLes parties décrivent ci-dessous les usages autorisés et leur périmètre.\n{{Usages et actes autorisés}}\n{{Étendue de la licence}}",
      ],
      [
        "Licence · clôture des accès",
        "Fin de licence",
        "Les deux parties",
        "Pour préparer la désactivation des accès. Préciser qui effectue les opérations de sortie et comment en constater l’achèvement.",
        "Les parties appliquent les opérations de sortie convenues.\n{{Fin de licence et opérations de sortie}}\nElles consignent dans {{Relevé de clôture}} les accès désactivés et les opérations restant à effectuer.",
      ],
    ],
  },
];

export const clauseExampleGroups = groups.map(({ contract, examples }) => ({
  contract,
  examples: examples.map(
    ([title, family, party, guidance, body, position]): ClauseText => ({
      contract,
      title,
      family,
      party,
      guidance,
      body,
      ...(position && { position }),
    }),
  ),
}));
export const clauseExamples = clauseExampleGroups.flatMap(
  (group) => group.examples,
);
