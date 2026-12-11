import { documentField, documentSection } from "./document-template-parts";
import type { WorkflowTemplate } from "./workflows";

const procedure = {
  category: "Contentieux",
  taskId: "procedure",
  kind: "draft",
  minDocuments: 0,
  wordLayout: "document",
} as const;

export const procedureDocumentTemplates: WorkflowTemplate[] = [
  {
    ...procedure,
    id: "demande-communication-pieces",
    title: "Demande de communication de pièces",
    description:
      "Demandez à un interlocuteur identifié les documents nécessaires pour éclaircir un point précis du dossier.",
    output: "Courrier de demande de pièces",
    fields: [
      documentField(
        "recipient",
        "Destinataire de la demande",
        "Nom, qualité et coordonnées du conseil ou du détenteur auquel la demande sera adressée.",
      ),
      documentField(
        "matter",
        "Affaire et date du courrier",
        "Indiquez les parties, la référence commune et la date du courrier.",
      ),
      documentField(
        "client",
        "Partie pour laquelle vous intervenez",
        "Nom de la partie représentée.",
        { multiline: false },
      ),
      documentField(
        "issue",
        "Point à éclaircir",
        "Précisez le fait, la période ou l’échange que les pièces permettront de vérifier.",
      ),
      documentField(
        "documents",
        "Pièces demandées",
        "Une ligne par document. Donnez son intitulé, la période, l’auteur ou la référence, avec les annexes souhaitées.",
      ),
      documentField(
        "delivery",
        "Modalités de communication proposées",
        "Indiquez le canal de réponse, le format utile et, le cas échéant, la date souhaitée en la présentant comme telle.",
      ),
      documentField(
        "signer",
        "Signataire et contact",
        "Nom du signataire et coordonnées pour répondre.",
      ),
    ],
    sections: [
      documentSection(
        "Objet de la demande",
        "À l’attention de {{Destinataire de la demande}}\n{{Affaire et date du courrier}}\nJ’interviens pour {{Partie pour laquelle vous intervenez}} et souhaite éclaircir le point suivant.\n{{Point à éclaircir}}",
        "Vérifier le destinataire approprié et limiter le contexte aux informations nécessaires à la demande.",
      ),
      documentSection(
        "Documents sollicités",
        "Je vous remercie de bien vouloir me communiquer une copie lisible des documents suivants.\n{{Pièces demandées}}",
        "Vérifier que chaque pièce peut être identifiée et préciser les éventuelles pages ou annexes manquantes.",
      ),
      documentSection(
        "Réponse attendue",
        "{{Modalités de communication proposées}}\nSi l’un de ces documents vous manque, merci de m’indiquer lequel afin que nous puissions préciser notre demande.\nBien cordialement,\n{{Signataire et contact}}",
        "Vérifier le canal retenu et distinguer une date proposée d’une échéance imposée par une décision.",
      ),
    ],
  },
  {
    ...procedure,
    id: "observations-rapport-expertise",
    title: "Note d’analyse d’un rapport d’expertise",
    description:
      "Après la remise du rapport, confrontez ses conclusions à la mission et aux pièces pour préparer une décision du cabinet.",
    output: "Note interne d’exploitation du rapport",
    fields: [
      documentField(
        "reader",
        "Destinataire et date de la note",
        "Indiquez le membre du cabinet qui doit arbitrer les suites et la date de l’analyse.",
      ),
      documentField(
        "report",
        "Rapport examiné",
        "Dossier, expert, date et version du rapport effectivement reçu, avec ses annexes.",
      ),
      documentField(
        "mission",
        "Questions confiées à l’expert",
        "Reprenez les points pertinents de la mission avec la référence du document qui les fixe.",
      ),
      documentField(
        "findings",
        "Réponses et constatations du rapport",
        "Pour chaque point de mission, résumez la réponse de l’expert et citez la page, le tableau ou l’annexe.",
      ),
      documentField(
        "basis",
        "Méthode et éléments retenus",
        "Matériaux examinés, mesures et hypothèses déterminantes pour les conclusions.",
      ),
      documentField(
        "assessment",
        "Concordances et points discutables",
        "Rapprochez chaque conclusion utile d’une pièce, d’une objection documentée ou d’une limite technique explicite.",
      ),
      documentField(
        "impact",
        "Incidence pour le dossier",
        "Expliquez quelles demandes ou positions du client sont confortées, fragilisées ou encore indéterminées.",
      ),
      documentField(
        "next",
        "Suites soumises à décision",
        "Hiérarchisez les vérifications, consultations techniques ou suites à proposer, avec un responsable.",
      ),
    ],
    sections: [
      documentSection(
        "Objet de l’analyse interne",
        "Note interne à l’attention de {{Destinataire et date de la note}}\nDocument examiné\n{{Rapport examiné}}",
        "Vérifier qu’il s’agit de la version remise et identifier les annexes non disponibles.",
      ),
      documentSection(
        "Mission et réponses de l’expert",
        "Questions confiées à l’expert\n{{Questions confiées à l’expert}}\nRéponses relevées dans le rapport\n{{Réponses et constatations du rapport}}",
        "Distinguer les réponses de l’expert des arguments des parties et repérer les points laissés ouverts.",
      ),
      documentSection(
        "Appréciation technique du cabinet",
        "Méthode et données utilisées\n{{Méthode et éléments retenus}}\nLecture critique au regard du dossier\n{{Concordances et points discutables}}",
        "Sourcer les comparaisons et préciser quand l’examen requiert l’avis d’un technicien.",
      ),
      documentSection(
        "Conséquences et arbitrages",
        "{{Incidence pour le dossier}}\nProchaines décisions du cabinet\n{{Suites soumises à décision}}",
        "Attribuer les pistes au cabinet. Vérifier la disponibilité de toute démarche procédurale avant de la proposer.",
      ),
    ],
  },
  {
    ...procedure,
    id: "note-plaidoirie",
    title: "Note de plaidoirie",
    description:
      "Préparez un support de prise de parole reliant chaque demande à l’argument et à la pièce à retrouver à l’audience.",
    output: "Note personnelle de l’avocat pour l’audience",
    fields: [
      documentField(
        "hearing",
        "Affaire et audience",
        "Précisez le dossier, la juridiction, la formation, la date confirmée et l’avocat qui plaide.",
      ),
      documentField(
        "side",
        "Partie et position défendue",
        "Indiquez pour qui vous intervenez et la décision sollicitée en une phrase.",
      ),
      documentField(
        "opening",
        "Ouverture proposée",
        "Rédigez les premières phrases à prononcer et la question centrale soumise au juge.",
      ),
      documentField(
        "facts",
        "Faits décisifs",
        "Retenez les faits nécessaires au raisonnement avec leur date et le renvoi aux pièces.",
      ),
      documentField(
        "points",
        "Arguments dans l’ordre oral",
        "Pour chaque argument, notez l’idée à énoncer, son appui vérifié et la page du dossier à ouvrir.",
      ),
      documentField(
        "objections",
        "Objections et réponses brèves",
        "Anticipez les arguments adverses ou les questions de la formation. Notez la réponse et la référence utile.",
      ),
      documentField(
        "requests",
        "Demandes à rappeler en clôture",
        "Reprenez les formulations et montants vérifiés dans la dernière version des écritures ou des demandes soutenues.",
      ),
    ],
    sections: [
      documentSection(
        "Repères pour l’audience",
        "Support de plaidoirie\n{{Affaire et audience}}\n{{Partie et position défendue}}",
        "Utiliser un format que le plaidant peut parcourir d’un coup d’œil.",
      ),
      documentSection(
        "Entrée en matière et faits",
        "{{Ouverture proposée}}\nRepères chronologiques\n{{Faits décisifs}}",
        "Retenir seulement les faits qui expliquent la difficulté sur laquelle la formation doit statuer.",
      ),
      documentSection(
        "Développement et réponses",
        "Argumentation\n{{Arguments dans l’ordre oral}}\nEn cas de question ou d’objection\n{{Objections et réponses brèves}}",
        "Vérifier la numérotation des pièces et la fidélité des citations à la version utilisée à l’audience.",
      ),
      documentSection(
        "Dernières demandes",
        "{{Demandes à rappeler en clôture}}",
        "Relire la conclusion avec les derniers actes du dossier avant l’audience.",
      ),
    ],
  },
  {
    ...procedure,
    id: "demande-copie-decision",
    title: "Demande de copie d’une décision",
    description:
      "Identifiez la décision recherchée, la qualité du demandeur et la forme de copie attendue dans un courrier au greffe.",
    output: "Courrier au service chargé de délivrer la copie",
    fields: [
      documentField(
        "office",
        "Greffe ou service destinataire",
        "Indiquez la juridiction et le service qui conserve la décision.",
      ),
      documentField(
        "applicant",
        "Demandeur et qualité",
        "Nom et coordonnées du demandeur, lien avec l’affaire et, pour une demande par représentant, identité de la personne représentée.",
      ),
      documentField(
        "decision",
        "Éléments d’identification de la décision",
        "Date, juridiction, formation, parties, numéro de rôle et nature de la décision dans la mesure où ils sont connus.",
      ),
      documentField(
        "copy",
        "Copie demandée et usage prévu",
        "Précisez le type de copie souhaité et le besoin concret. Pour une copie exécutoire supplémentaire, exposez les circonstances vérifiées.",
      ),
      documentField(
        "support",
        "Justificatifs fournis",
        "Énumérez les éléments d’identité, mandat ou autres justificatifs effectivement joints, en fonction de la situation.",
      ),
      documentField(
        "return",
        "Coordonnées et mode de retour souhaité",
        "Adresse postale ou électronique et préférence de transmission si elle est admise par le greffe.",
      ),
      documentField(
        "signature",
        "Date et signataire de la demande",
        "Date du courrier et signature du demandeur ou de son représentant.",
      ),
    ],
    sections: [
      documentSection(
        "Référence de la décision",
        "À l’attention de {{Greffe ou service destinataire}}\nJe sollicite une copie de la décision identifiée par les éléments suivants.\n{{Éléments d’identification de la décision}}",
        "Vérifier la juridiction, les références du dossier et, s’il en existe, le formulaire ou le canal propre au service.",
      ),
      documentSection(
        "Qualité du demandeur et copie souhaitée",
        "{{Demandeur et qualité}}\n{{Copie demandée et usage prévu}}\nJe joins à l’appui de ma demande les justificatifs suivants.\n{{Justificatifs fournis}}",
        "Vérifier les conditions d’accès et le type de copie correspondant à la qualité du demandeur.",
      ),
      documentSection(
        "Suite à donner",
        "{{Coordonnées et mode de retour souhaité}}\nJe vous remercie de bien vouloir m’indiquer si une précision ou une formalité complémentaire est nécessaire.\n{{Date et signataire de la demande}}",
        "Relire les coordonnées de retour et vérifier la présence des pièces annoncées.",
      ),
    ],
  },
  {
    ...procedure,
    id: "lettre-saisine-mediateur",
    title: "Lettre de saisine d’un médiateur",
    description:
      "Exposez le différend, les démarches amiables déjà tentées et l’objet de la médiation que le client sollicite.",
    output: "Demande de médiation adressée au médiateur choisi",
    fields: [
      documentField(
        "mediator",
        "Médiateur ou organisme sollicité",
        "Nom, service et coordonnées vérifiés pour ce différend.",
      ),
      documentField(
        "applicant",
        "Demandeur et coordonnées",
        "Identité et coordonnées du demandeur et, le cas échéant, de la personne qui le représente.",
      ),
      documentField(
        "other",
        "Autre partie concernée",
        "Identité et coordonnées professionnelles ou de contact utiles à la médiation.",
      ),
      documentField(
        "dispute",
        "Différend soumis au médiateur",
        "Présentez les faits essentiels et le point précis qui oppose les parties, avec les dates utiles.",
      ),
      documentField(
        "prior",
        "Démarches amiables antérieures",
        "Réclamations, dates d’envoi, réponses reçues ou situation constatée à la date du courrier.",
      ),
      documentField(
        "aim",
        "Objet recherché en médiation",
        "Indiquez ce que la partie souhaite pouvoir discuter avec le médiateur et les aspects qui restent ouverts.",
      ),
      documentField(
        "evidence",
        "Documents communiqués au médiateur",
        "Identifiez les seuls documents que le demandeur entend transmettre au stade de la saisine.",
      ),
      documentField(
        "signature",
        "Date et signature de la saisine",
        "Indiquez la date réelle du courrier et l’identité du signataire.",
      ),
    ],
    sections: [
      documentSection(
        "Demande de médiation",
        "À l’attention de {{Médiateur ou organisme sollicité}}\nJe sollicite votre intervention dans le différend entre les interlocuteurs suivants.\nDemandeur\n{{Demandeur et coordonnées}}\nAutre partie\n{{Autre partie concernée}}",
        "Vérifier la compétence du médiateur, ses modalités de saisine et les démarches préalables propres au dispositif.",
      ),
      documentSection(
        "Origine du différend et démarches entreprises",
        "{{Différend soumis au médiateur}}\nDémarches amiables accomplies\n{{Démarches amiables antérieures}}",
        "Attribuer chaque position à son auteur et contrôler les références des échanges cités.",
      ),
      documentSection(
        "Objet de l’intervention sollicitée",
        "{{Objet recherché en médiation}}\nDocuments transmis\n{{Documents communiqués au médiateur}}\nJe vous remercie de m’indiquer si vous pouvez examiner cette demande et de me préciser les prochaines étapes.\n{{Date et signature de la saisine}}",
        "Vérifier les pièces communicables, le mandat reçu et le calendrier du dossier indépendamment de cette demande.",
      ),
    ],
  },
  {
    ...procedure,
    id: "recours-gracieux",
    title: "Recours gracieux contre une décision administrative",
    description:
      "Demandez à l’auteur d’une décision administrative de la réexaminer en présentant les faits, les motifs contestés et la mesure sollicitée.",
    output: "Projet de recours adressé à l’auteur de la décision",
    fields: [
      documentField(
        "authority",
        "Autorité auteure de la décision",
        "Identifiez l’autorité, le service et l’adresse figurant sur la décision ou vérifiés auprès de l’administration.",
      ),
      documentField(
        "person",
        "Personne concernée et coordonnées",
        "Identité, qualité, adresse, référence usager et coordonnées du représentant si nécessaire.",
      ),
      documentField(
        "decision",
        "Décision contestée",
        "Précisez objet, date, auteur et référence. En présence d’une décision implicite, identifier la demande à l’origine du recours et les éléments de datation vérifiés.",
      ),
      documentField(
        "notice",
        "Éléments de notification ou de réception",
        "Date et mode de notification effectivement établis ou, pour une demande restée sans réponse, éléments de dépôt ou de réception disponibles.",
      ),
      documentField(
        "facts",
        "Situation et faits utiles",
        "Reconstituez la chronologie en reliant les faits déterminants aux justificatifs.",
      ),
      documentField(
        "grounds",
        "Motifs de réexamen",
        "Pour chaque point contesté, identifiez le motif retenu par l’administration, l’observation présentée et les éléments de fait ou de droit vérifiés.",
      ),
      documentField(
        "request",
        "Mesure sollicitée",
        "Formulez précisément le résultat demandé à l’autorité et, si nécessaire, les modalités permettant de donner suite.",
      ),
      documentField(
        "enclosures",
        "Pièces jointes au recours",
        "Liste des copies effectivement transmises, comprenant la décision si elle est disponible.",
      ),
      documentField(
        "signer",
        "Date et signature du recours",
        "Indiquez la date du courrier et l’identité du signataire.",
      ),
    ],
    sections: [
      documentSection(
        "Décision dont le réexamen est demandé",
        "À l’attention de {{Autorité auteure de la décision}}\n{{Personne concernée et coordonnées}}\nJe vous adresse un recours gracieux concernant la décision suivante.\n{{Décision contestée}}\n{{Éléments de notification ou de réception}}",
        "Vérifier la nature du recours, son destinataire, les voies indiquées dans la décision et l’existence éventuelle d’une procédure spéciale.",
      ),
      documentSection(
        "Faits justifiant la demande",
        "{{Situation et faits utiles}}",
        "Distinguer les faits dont l’administration avait connaissance des éléments nouveaux.",
      ),
      documentSection(
        "Motifs et mesure sollicitée",
        "{{Motifs de réexamen}}\nAu vu de ces éléments, je vous demande de réexaminer le dossier et de prendre la mesure suivante.\n{{Mesure sollicitée}}",
        "Contrôler l’applicabilité de tout texte cité et vérifier séparément les délais et effets propres à la situation.",
      ),
      documentSection(
        "Pièces et réponse",
        "{{Pièces jointes au recours}}\nJe vous remercie de me faire connaître votre réponse aux coordonnées indiquées ci-dessus.\n{{Date et signature du recours}}",
        "Comparer la liste des pièces au contenu de l’envoi et conserver sa preuve de transmission.",
      ),
    ],
  },
  {
    ...procedure,
    id: "declaration-creance",
    title: "Déclaration de créance",
    description:
      "Préparez la déclaration d’un créancier dans une procédure collective à partir du jugement d’ouverture, du décompte et des pièces justificatives.",
    output: "Projet de déclaration avec décompte et bordereau de justificatifs",
    fields: [
      documentField(
        "recipient",
        "Mandataire ou liquidateur destinataire",
        "Nom, qualité et adresse du professionnel désigné pour recevoir la déclaration.",
      ),
      documentField(
        "procedure",
        "Débiteur et jugement d’ouverture",
        "Identité complète et identifiant du débiteur, nature de la procédure, tribunal, date du jugement d’ouverture et référence de l’affaire.",
      ),
      documentField(
        "creditor",
        "Créancier et représentant",
        "Identité et coordonnées du créancier. Identifier la personne qui intervient pour lui, sa qualité et son pouvoir, le cas échéant.",
      ),
      documentField(
        "basis",
        "Origine et preuve de la créance",
        "Contrat, livraison, facture ou titre. Relier les dates, les obligations et les pièces établissant le principe et le montant de la créance.",
      ),
      documentField(
        "balance",
        "Décompte au jour de l’ouverture",
        "Indiquer le total déclaré en euros en distinguant principal, accessoires, paiements déduits, solde échu et sommes à échoir avec chaque échéance. Motiver toute évaluation.",
      ),
      documentField(
        "currency",
        "Devise et conversion en euros",
        "Pour une créance en devise, indiquer son montant d’origine, le cours au jour du jugement d’ouverture, la source du cours et le montant converti. Pour une créance en euros, le préciser.",
      ),
      documentField(
        "interest",
        "Intérêts déclarés",
        "Ventiler les intérêts échus. Pour les intérêts dont le cours se poursuit selon le régime vérifié, donner l’assiette, le taux, la période et le mode de calcul. Indiquer l’absence d’intérêts réclamés le cas échéant.",
      ),
      documentField(
        "security",
        "Sûretés et privilèges invoqués",
        "Préciser nature, date, assiette et publicité de la sûreté ou du privilège invoqué. Décrire toute sûreté réelle conventionnelle sur un bien du débiteur en garantie de la dette d’un tiers. Si aucune garantie n’est invoquée, l’indiquer.",
      ),
      documentField(
        "proceedings",
        "Litige sur la créance",
        "Indiquer la juridiction saisie et la référence de l’affaire si un litige est en cours, ou préciser la situation vérifiée.",
      ),
      documentField(
        "exhibits",
        "Bordereau des pièces justificatives",
        "Numéroter les documents joints, dont les éléments de preuve de la créance, de l’évaluation et, en l’absence de publicité, de la date, de la nature et de l’assiette de la sûreté.",
      ),
      documentField(
        "certification",
        "Certification ou titre exécutoire",
        "Si la créance ne résulte pas d’un titre exécutoire, porter la certification de sincérité du créancier après vérification. Dans le cas contraire, identifier le titre.",
      ),
      documentField(
        "signer",
        "Lieu, date et signature",
        "Lieu, date de la déclaration, nom et qualité de la personne habilitée qui signe.",
      ),
    ],
    sections: [
      documentSection(
        "Destinataire et procédure",
        "À l’attention de {{Mandataire ou liquidateur destinataire}}\nProcédure concernée\n{{Débiteur et jugement d’ouverture}}\nCréancier déclarant\n{{Créancier et représentant}}",
        "Vérifier le jugement, l’avis publié ou l’avertissement reçu, le pouvoir du déclarant, la procédure et le régime applicable à la nature et à la date de naissance de la créance. Déterminer le délai et le destinataire pour ce dossier.",
      ),
      documentSection(
        "Fondement et décompte de la créance",
        "Je déclare au passif du débiteur identifié ci-dessus la créance détaillée ci-après.\n{{Origine et preuve de la créance}}\nDécompte déclaré\n{{Décompte au jour de l’ouverture}}\nMonnaie et conversion\n{{Devise et conversion en euros}}",
        "Rapprocher le total des pièces et de chaque échéance. Vérifier l’évaluation des montants non liquidés et convertir toute devise au cours de la date du jugement d’ouverture selon l’article L. 622-25 du code de commerce.",
      ),
      documentSection(
        "Intérêts et garanties",
        "{{Intérêts déclarés}}\n{{Sûretés et privilèges invoqués}}",
        "Vérifier la poursuite éventuelle des intérêts, les inscriptions et les biens grevés, notamment en cas de garantie pour autrui. Ne retenir un rang qu’après vérification.",
      ),
      documentSection(
        "Instances et justificatifs",
        "{{Litige sur la créance}}\nBordereau des justificatifs joints\n{{Bordereau des pièces justificatives}}",
        "Vérifier les références de la juridiction saisie et la présence de chaque justificatif selon l’article R. 622-23 du code de commerce.",
      ),
      documentSection(
        "Certification et signature",
        "{{Certification ou titre exécutoire}}\n{{Lieu, date et signature}}",
        "Vérifier la certification par le créancier lorsque requise, le signataire et la transmission. Adapter la trame aux régimes particuliers et aux versions applicables des articles L. 622-24, L. 622-25 et R. 622-23 du code de commerce.",
      ),
    ],
    expectedPieces: [
      "Décompte de la créance et des paiements déjà reçus",
      "Contrats, factures et preuves de livraison ou d’exécution",
      "Titres et justificatifs de garanties détenus par le créancier",
    ],
  },
  {
    ...procedure,
    id: "instructions-commissaire-justice",
    title: "Lettre d’instructions au commissaire de justice",
    description:
      "Confiez un acte précis à une étude en délimitant la mission, les vérifications attendues et les éléments à restituer au cabinet.",
    output: "Lettre de mission à l’étude pour un acte déterminé",
    fields: [
      documentField(
        "office",
        "Étude destinataire",
        "Nom et coordonnées de l’étude pressentie et personne à contacter.",
      ),
      documentField(
        "mandate",
        "Client et référence du dossier",
        "Identité de la personne pour laquelle le cabinet intervient, qualité et référence de suivi.",
      ),
      documentField(
        "task",
        "Acte ou intervention demandé",
        "Décrivez précisément la signification, le constat ou la mesure sollicitée et son objet. Identifiez les actes supplémentaires qui nécessitent un accord.",
      ),
      documentField(
        "parties",
        "Personnes et lieux concernés",
        "Nom et qualité des intéressés, dernières adresses vérifiées et précisions utiles pour les localiser.",
      ),
      documentField(
        "documents",
        "Actes, titres et pièces transmis",
        "Identifiez les documents remis avec leur nature, leur date, leur référence et la forme de l’exemplaire fourni.",
      ),
      documentField(
        "requirements",
        "Conditions et calendrier de la mission",
        "Indiquez les conditions vérifiées, les échéances confirmées avec leur source et les éventuelles contraintes pratiques.",
      ),
      documentField(
        "fees",
        "Frais et autorisations",
        "Provision convenue, demande de chiffrage ou accord préalable à obtenir avant certaines diligences.",
      ),
      documentField(
        "return",
        "Compte rendu et documents en retour",
        "Précisez les éléments souhaités en retour, les coordonnées du cabinet et le canal pour signaler une difficulté.",
      ),
      documentField(
        "signature",
        "Date et avocat signataire",
        "Indiquez la date de la lettre et l’identité de l’avocat chargé du dossier.",
      ),
    ],
    sections: [
      documentSection(
        "Dossier et intervention sollicitée",
        "À l’attention de {{Étude destinataire}}\n{{Client et référence du dossier}}\nJe vous remercie de me confirmer que votre étude peut se charger de l’intervention suivante.\n{{Acte ou intervention demandé}}",
        "Vérifier l’étendue des instructions du client et la compétence de l’étude pour l’acte envisagé.",
      ),
      documentSection(
        "Personnes, lieux et pièces",
        "Personnes et lieux concernés\n{{Personnes et lieux concernés}}\nDocuments transmis\n{{Actes, titres et pièces transmis}}",
        "Rapprocher les adresses des pièces récentes et contrôler le titre et sa forme si la mesure envisagée en exige un.",
      ),
      documentSection(
        "Conditions d’intervention",
        "{{Conditions et calendrier de la mission}}\n{{Frais et autorisations}}",
        "Vérifier les conditions propres à l’acte, les dates mentionnées et les limites données à l’étude.",
      ),
      documentSection(
        "Retour au cabinet",
        "{{Compte rendu et documents en retour}}\nMerci de m’aviser de toute difficulté qui appellerait de nouvelles instructions.\nBien cordialement,\n{{Date et avocat signataire}}",
        "Préciser si l’on attend la copie de l’acte accompli, un procès-verbal, un justificatif de remise ou une note de frais.",
      ),
    ],
  },
];
