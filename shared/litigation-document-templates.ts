import type { WorkflowTemplate } from "./workflows";

export const litigationDocumentTemplates: WorkflowTemplate[] = [
  {
    id: "compte-rendu-audience",
    title: "Compte rendu d’audience",
    category: "Contentieux",
    taskId: "procedure",
    kind: "draft",
    wordLayout: "document",
    description:
      "Consignez les échanges à l’audience, ce que la juridiction a indiqué et les suites à donner au dossier.",
    output: "Compte rendu d’audience à relire",
    minDocuments: 0,
    fields: [
      {
        id: "matter",
        label: "Affaire et référence",
        placeholder:
          "Noms des parties, référence du cabinet et numéro de rôle s’il est connu.",
        required: true,
      },
      {
        id: "court",
        label: "Juridiction et formation",
        placeholder:
          "Nom de la juridiction, chambre ou formation si elle est connue.",
        required: true,
      },
      {
        id: "hearing",
        label: "Date et objet de l’audience",
        placeholder: "Date de l’audience et question examinée ce jour-là.",
        required: true,
      },
      {
        id: "attendees",
        label: "Personnes présentes ou représentées",
        placeholder:
          "Parties, conseils et autres intervenants. Précisez pour qui chaque avocat s’est présenté.",
        multiline: true,
      },
      {
        id: "discussion",
        label: "Demandes et échanges à l’audience",
        placeholder:
          "Attribuez à chaque intervenant ses demandes, ses réponses et les questions soulevées.",
        multiline: true,
        required: true,
      },
      {
        id: "outcome",
        label: "Indications données à l’audience",
        placeholder:
          "Ce que la juridiction a annoncé. Indiquez explicitement si l’issue reste à confirmer.",
        multiline: true,
        required: true,
      },
      {
        id: "actions",
        label: "Démarches à effectuer",
        placeholder:
          "Pour chaque action retenue, indiquez qui s’en charge et ce qu’il faut préparer ou obtenir.",
        multiline: true,
      },
      {
        id: "dates",
        label: "Dates annoncées et sources",
        placeholder:
          "Audience de renvoi, délibéré ou autre date, avec l’origine de l’information et les vérifications restant à faire.",
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Audience et participants",
        instruction:
          "Vérifier la référence du dossier et la qualité des participants dans les notes d’audience.",
        body: "{{Affaire et référence}}\n{{Juridiction et formation}}\nAudience du {{Date et objet de l’audience}}\nPrésences et représentations\n{{Personnes présentes ou représentées}}",
      },
      {
        title: "Déroulement de l’audience",
        instruction:
          "Restituer les positions de chacun. Réserver les guillemets aux propos relevés avec exactitude.",
        body: "{{Demandes et échanges à l’audience}}",
      },
      {
        title: "Issue de l’audience",
        instruction:
          "Préciser l’origine de chaque indication. Distinguer une annonce orale du contenu d’une décision écrite reçue.",
        body: "{{Indications données à l’audience}}",
      },
      {
        title: "Suites du dossier",
        instruction:
          "Avant communication, confirmer les dates dans les documents disponibles et attribuer les démarches retenues.",
        body: "Actions à mener\n{{Démarches à effectuer}}\nCalendrier et éléments à confirmer\n{{Dates annoncées et sources}}",
      },
    ],
  },
  {
    id: "dire-expert",
    title: "Dire à expert",
    category: "Contentieux",
    taskId: "procedure",
    kind: "draft",
    wordLayout: "document",
    description:
      "Présentez à l’expert les observations de la partie représentée sur un point de sa mission et les vérifications techniques sollicitées.",
    output: "Projet de dire et liste des pièces citées",
    minDocuments: 0,
    fields: [
      {
        id: "expert",
        label: "Expert destinataire",
        placeholder: "Nom, qualité et coordonnées utiles de l’expert.",
        required: true,
      },
      {
        id: "matter",
        label: "Affaire et référence de l’expertise",
        placeholder:
          "Parties, référence de l’expertise et juridiction si elle figure au dossier.",
        required: true,
      },
      {
        id: "author",
        label: "Avocat et partie représentée",
        placeholder:
          "Nom de l’avocat signataire et identité de la partie pour laquelle il intervient.",
        required: true,
      },
      {
        id: "date",
        label: "Date du dire",
        placeholder: "Date portée sur ce projet.",
        required: true,
      },
      {
        id: "subject",
        label: "Objet du dire",
        placeholder:
          "Par exemple, méthode de chiffrage des travaux de reprise.",
        required: true,
      },
      {
        id: "mission",
        label: "Point de mission concerné",
        placeholder: "Citez le point de mission et indiquez sa source.",
        multiline: true,
        required: true,
      },
      {
        id: "source",
        label: "Constat ou document discuté",
        placeholder:
          "Réunion, note ou prérapport concerné, avec sa date et la référence du passage lorsqu’elles sont connues.",
        multiline: true,
      },
      {
        id: "priorObservations",
        label: "Rappel des observations antérieures",
        placeholder:
          "Si ce dire présente les dernières observations écrites de la partie, résumez les observations antérieures avec leurs dates et leurs références.",
        multiline: true,
      },
      {
        id: "observations",
        label: "Observations techniques de la partie",
        placeholder:
          "Présentez les observations point par point avec les constatations et les pièces qui les étayent.",
        multiline: true,
        required: true,
      },
      {
        id: "questions",
        label: "Questions et vérifications sollicitées",
        placeholder:
          "Indiquez précisément, pour chaque observation, la question à laquelle la partie souhaite une réponse ou la vérification qu’elle sollicite.",
        multiline: true,
        required: true,
      },
      {
        id: "exhibits",
        label: "Pièces citées et annexes",
        placeholder:
          "Numéro, intitulé et page de chaque pièce. Précisez celles jointes au dire.",
        multiline: true,
      },
      {
        id: "copies",
        label: "Destinataires en copie",
        placeholder:
          "Personnes auxquelles une copie est destinée, après vérification sur ce dossier.",
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Destinataire et objet",
        instruction:
          "Vérifier l’identité de l’expert, les références de la mission et celles de la partie représentée.",
        body: "À l’attention de {{Expert destinataire}}\n{{Affaire et référence de l’expertise}}\n{{Avocat et partie représentée}}\n{{Date du dire}}\nObjet du dire · {{Objet du dire}}",
      },
      {
        title: "Point de mission et éléments discutés",
        instruction:
          "Reprendre le libellé de la mission utile à la discussion et identifier le passage ou le constat auquel le dire répond.",
        body: "{{Point de mission concerné}}\n{{Constat ou document discuté}}",
      },
      {
        title: "Observations",
        instruction:
          "Si l’article 276 du code de procédure civile s’applique et qu’il s’agit des dernières observations écrites de la partie, ouvrir par une synthèse de ses observations antérieures. Étayer ensuite chaque observation technique par une pièce ou une mesure.",
        body: "{{Rappel des observations antérieures}}\n{{Observations techniques de la partie}}",
      },
      {
        title: "Questions soumises à l’expert",
        instruction:
          "Vérifier que chaque question correspond à une observation formulée et relève du point de mission cité.",
        body: "{{Questions et vérifications sollicitées}}",
      },
      {
        title: "Pièces et diffusion prévue",
        instruction:
          "Contrôler la numérotation des annexes, la liste des destinataires et les modalités de communication propres à l’expertise avant tout envoi.",
        body: "Pièces citées et annexes\n{{Pièces citées et annexes}}\nCopies prévues\n{{Destinataires en copie}}",
      },
    ],
    expectedPieces: [
      "Photographies ou relevés détenus par le client",
      "Devis ou factures à l’appui des observations du client",
    ],
  },
  {
    id: "demande-renvoi-audience",
    title: "Demande de renvoi d’audience",
    category: "Contentieux",
    taskId: "procedure",
    kind: "draft",
    wordLayout: "document",
    description:
      "Adressez à la juridiction une demande de renvoi motivée en précisant l’audience concernée, les démarches déjà accomplies et les disponibilités connues.",
    output: "Projet de demande de renvoi à la juridiction",
    minDocuments: 0,
    fields: [
      {
        id: "court",
        label: "Juridiction destinataire",
        placeholder:
          "Juridiction, formation et service destinataire figurant sur l’avis d’audience.",
        required: true,
        multiline: true,
      },
      {
        id: "matter",
        label: "Affaire et référence",
        placeholder: "Parties et numéro de rôle figurant sur l’avis.",
        required: true,
      },
      {
        id: "letterDate",
        label: "Date de la demande",
        placeholder: "Date du courrier adressé à la juridiction.",
        required: true,
      },
      {
        id: "client",
        label: "Partie représentée",
        placeholder:
          "Indiquez le nom de la partie au nom de laquelle vous sollicitez le renvoi.",
        required: true,
      },
      {
        id: "hearing",
        label: "Audience concernée",
        placeholder: "Date, heure et objet d’après le dernier avis reçu.",
        required: true,
      },
      {
        id: "reason",
        label: "Motif de la demande",
        placeholder:
          "Exposez le fait qui motive le renvoi et sa conséquence concrète pour la préparation ou la tenue de l’audience.",
        required: true,
        multiline: true,
      },
      {
        id: "steps",
        label: "Démarches et échanges intervenus",
        placeholder:
          "Décrivez les démarches entreprises. Si un autre conseil a fait connaître sa position sur le renvoi, attribuez-la et datez-la.",
        multiline: true,
      },
      {
        id: "scheduling",
        label: "Disponibilités proposées",
        placeholder:
          "Si le cabinet propose une période ou signale une indisponibilité, formulez-la comme une indication adressée à la juridiction.",
        multiline: true,
      },
      {
        id: "enclosures",
        label: "Annexes et copies prévues",
        placeholder:
          "Mentionnez uniquement les justificatifs effectivement joints et les destinataires des copies prévues.",
        multiline: true,
      },
      {
        id: "signature",
        label: "Avocat signataire",
        placeholder: "Nom et coordonnées professionnelles du signataire.",
        required: true,
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Audience concernée",
        instruction:
          "Vérifier la juridiction, le numéro de rôle et la date de l’audience sur l’avis le plus récent.",
        body: "À l’attention de {{Juridiction destinataire}}\nLe {{Date de la demande}}\nAffaire · {{Affaire et référence}}\nAudience · {{Audience concernée}}",
      },
      {
        title: "Demande de renvoi",
        instruction:
          "Décrire les circonstances utiles à la décision de la juridiction et limiter les informations personnelles à celles nécessaires à l’examen de la demande.",
        body: "En qualité de conseil de {{Partie représentée}}, je sollicite le renvoi de cette affaire à une audience ultérieure.\n{{Motif de la demande}}\n{{Démarches et échanges intervenus}}",
      },
      {
        title: "Suite sollicitée",
        instruction:
          "Présenter toute proposition de calendrier sous réserve de la décision de la juridiction. Vérifier les modalités de communication et les pièces jointes avant l’envoi.",
        body: "{{Disponibilités proposées}}\nJe vous remercie de bien vouloir me faire connaître la suite donnée à cette demande et, si le renvoi est accordé, la date retenue.\n{{Annexes et copies prévues}}\nRespectueusement,\n{{Avocat signataire}}",
      },
    ],
  },
  {
    id: "transmission-decision-client",
    title: "Lettre de transmission d’une décision au client",
    category: "Contentieux",
    taskId: "procedure",
    kind: "draft",
    wordLayout: "document",
    description:
      "Transmettez la décision au client, expliquez ce qu’elle change pour lui et sollicitez ses instructions sur les prochaines démarches.",
    output: "Projet de lettre au client accompagnant la copie de la décision",
    minDocuments: 0,
    expectedPieces: [
      "Copie de l’acte de signification ou de l’avis de notification reçu par le client",
    ],
    fields: [
      {
        id: "recipient",
        label: "Destinataire du courrier",
        placeholder:
          "Nom et coordonnées du client ou de son interlocuteur habilité.",
        required: true,
        multiline: true,
      },
      {
        id: "letterDate",
        label: "Date de la lettre",
        placeholder: "Date du courrier de transmission au client.",
        required: true,
      },
      {
        id: "matter",
        label: "Affaire et référence du cabinet",
        placeholder: "Référence permettant au client d’identifier son dossier.",
        required: true,
      },
      {
        id: "decision",
        label: "Décision transmise",
        placeholder:
          "Nature, juridiction, date et référence relevées sur la copie à joindre.",
        required: true,
      },
      {
        id: "outcome",
        label: "Ce que la juridiction a décidé",
        placeholder:
          "Reprenez les points utiles du dispositif en langage clair. Précisez les demandes accueillies, rejetées ou réservées selon le texte.",
        required: true,
        multiline: true,
      },
      {
        id: "consequences",
        label: "Conséquences concrètes pour le client",
        placeholder:
          "Expliquez qui doit accomplir quelle démarche, pour quel montant ou dans quelles conditions, au vu de la décision et des éléments vérifiés.",
        required: true,
        multiline: true,
      },
      {
        id: "notice",
        label: "État de la notification ou de la signification",
        placeholder:
          "Indiquez ce que le cabinet a pu vérifier et sur quel document. Si la situation est inconnue, demandez au client de vous transmettre tout acte reçu avec sa date de réception.",
        required: true,
        multiline: true,
      },
      {
        id: "options",
        label: "Recours et calendrier examinés",
        placeholder:
          "Indiquez les possibilités, le point de départ et les échéances seulement si vous les avez vérifiés pour ce dossier. Sinon, dites au client ce qui reste à examiner.",
        required: true,
        multiline: true,
      },
      {
        id: "instructions",
        label: "Instructions attendues du client",
        placeholder:
          "Précisez le choix ou les documents attendus, comment vous répondre et, si elle a été convenue, la date de retour souhaitée.",
        required: true,
        multiline: true,
      },
      {
        id: "contact",
        label: "Avocat et coordonnées de réponse",
        placeholder:
          "Nom et moyen de contacter le cabinet pour discuter de la décision.",
        required: true,
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Transmission de la décision",
        instruction:
          "Vérifier l’identité du destinataire et joindre la copie correspondant exactement à la décision annoncée.",
        body: "À l’attention de {{Destinataire du courrier}}\nLe {{Date de la lettre}}\nDossier · {{Affaire et référence du cabinet}}\nJe vous adresse ci-joint une copie de la décision rendue dans votre dossier.\n{{Décision transmise}}",
      },
      {
        title: "Décision et conséquences pour vous",
        instruction:
          "Contrôler le résumé sur le dispositif et distinguer ce que la juridiction a décidé de l’appréciation du cabinet.",
        body: "{{Ce que la juridiction a décidé}}\n{{Conséquences concrètes pour le client}}",
      },
      {
        title: "Notification et recours",
        instruction:
          "Vérifier sur les actes et les règles applicables tout recours, effet ou délai annoncé. Distinguer la date de la décision, celle de sa transmission au client et celle de sa notification ou de sa signification.",
        body: "{{État de la notification ou de la signification}}\n{{Recours et calendrier examinés}}",
      },
      {
        title: "Vos instructions",
        instruction:
          "Distinguer le retour demandé au client d’une échéance de procédure. Indiquer clairement les éléments dont le cabinet a besoin pour agir.",
        body: "{{Instructions attendues du client}}\nJe reste à votre disposition pour examiner ces suites avec vous.\nBien cordialement,\n{{Avocat et coordonnées de réponse}}",
      },
    ],
  },
];
