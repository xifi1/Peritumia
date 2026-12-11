import type { WorkflowTemplate } from "./workflows";

export const contractDocumentTemplates: WorkflowTemplate[] = [
  {
    id: "accord-confidentialite",
    title: "Accord de confidentialité",
    wordLayout: "document",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    description:
      "Encadrez les informations échangées pour un projet en précisant qui peut les recevoir, les utiliser et les conserver.",
    output: "Projet d’accord de confidentialité à relire avant signature",
    minDocuments: 0,
    expectedPieces: [
      "Présentation du projet ou lettre d’intention",
      "Description des informations à communiquer",
    ],
    fields: [
      {
        id: "parties",
        label: "Parties à l’accord",
        placeholder:
          "Identifiez chaque partie et, le cas échéant, la personne qui la représente et sa qualité.",
        required: true,
        multiline: true,
      },
      {
        id: "purpose",
        label: "Finalité autorisée",
        placeholder:
          "Pour quelle opération précise les destinataires pourront-ils utiliser les informations ?",
        required: true,
        multiline: true,
      },
      {
        id: "roles",
        label: "Rôle de chaque partie",
        placeholder:
          "Indiquez qui communique les informations et qui les reçoit. Si les échanges sont réciproques, décrivez les deux sens de communication.",
        required: true,
        multiline: true,
      },
      {
        id: "scope",
        label: "Informations couvertes",
        placeholder:
          "Décrivez les catégories concernées, leurs supports et les conditions permettant de les reconnaître, notamment pour un échange oral.",
        required: true,
        multiline: true,
      },
      {
        id: "exceptions",
        label: "Exceptions et communications imposées",
        placeholder:
          "Rédigez les exclusions retenues et les modalités d’une communication imposée. Précisez les éventuelles conditions d’information de l’autre partie.",
        multiline: true,
      },
      {
        id: "recipients",
        label: "Destinataires autorisés",
        placeholder:
          "Indiquez les personnes ou catégories habilitées et les conditions de communication à chacune.",
        required: true,
        multiline: true,
      },
      {
        id: "safeguards",
        label: "Mesures de protection convenues",
        placeholder:
          "Décrivez les mesures concrètes retenues pour les accès, les copies et le traitement d’une divulgation accidentelle.",
        required: true,
        multiline: true,
      },
      {
        id: "period",
        label: "Prise d’effet et durée",
        placeholder:
          "Fixez le début et la fin des échanges concernés, puis la durée ou le terme de l’obligation de confidentialité.",
        required: true,
        multiline: true,
      },
      {
        id: "return",
        label: "Sort des informations",
        placeholder:
          "Précisez le fait déclencheur, les modalités de restitution ou de suppression et le traitement des copies ou archives.",
        multiline: true,
      },
      {
        id: "signatures",
        label: "Mentions de signature",
        placeholder:
          "Préparez pour chaque partie un emplacement avec le nom et la qualité du signataire, le lieu et la date à renseigner.",
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Parties et objet de l’accord",
        body: "Le présent accord est conclu entre les parties suivantes.\n{{Parties à l’accord}}\nLa communication des informations a pour finalité l’opération suivante.\n{{Finalité autorisée}}",
        instruction:
          "Vérifier la dénomination des parties et délimiter l’opération pour laquelle l’usage des informations est autorisé.",
      },
      {
        title: "Échanges couverts",
        body: "Les parties interviennent dans les rôles suivants.\n{{Rôle de chaque partie}}\nLa confidentialité porte sur les informations suivantes.\n{{Informations couvertes}}",
        instruction:
          "Adapter les obligations au sens des échanges. Vérifier si des informations ont déjà été communiquées.",
      },
      {
        title: "Utilisation et protection",
        body: "Chaque partie qui reçoit une information couverte l’utilise pour la finalité définie au présent accord. Elle la communique dans les conditions suivantes.\n{{Destinataires autorisés}}\nElle applique les mesures de protection convenues ci-dessous.\n{{Mesures de protection convenues}}",
        instruction:
          "Vérifier que les destinataires peuvent mettre en œuvre les mesures prévues et que les conseils ou prestataires concernés sont identifiés.",
      },
      {
        title: "Exceptions et demandes de communication",
        body: "{{Exceptions et communications imposées}}",
        instruction:
          "Distinguer ce que les parties excluent du périmètre et ce qui peut devoir être communiqué au titre d’une obligation applicable au dossier.",
      },
      {
        title: "Durée et fin des échanges",
        body: "Les périodes retenues par les parties sont les suivantes.\n{{Prise d’effet et durée}}\nLe traitement des informations et de leurs copies à l’issue des échanges s’effectue selon les modalités suivantes.\n{{Sort des informations}}",
        instruction:
          "Relire séparément la période des échanges et la durée de protection. Vérifier les contraintes de conservation propres au dossier.",
      },
      {
        title: "Signatures",
        body: "{{Mentions de signature}}",
        instruction:
          "Vérifier la qualité et les pouvoirs de chaque signataire avant la circulation du projet.",
      },
    ],
  },
  {
    id: "avenant-contrat",
    title: "Avenant au contrat",
    wordLayout: "document",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    description:
      "Rattachez chaque modification à la bonne version du contrat et organisez le passage des anciennes conditions aux nouvelles.",
    output: "Projet d’avenant rattaché au contrat de référence",
    minDocuments: 0,
    expectedPieces: [
      "Contrat de référence et annexes concernées",
      "Avenants antérieurs utiles",
      "Écrit constatant les modifications convenues",
    ],
    fields: [
      {
        id: "parties",
        label: "Parties à l’avenant",
        placeholder:
          "Identifiez les parties et les représentants qui interviennent à l’avenant.",
        required: true,
        multiline: true,
      },
      {
        id: "contract",
        label: "Contrat de référence",
        placeholder:
          "Indiquez l’intitulé, la date, la référence et les avenants antérieurs nécessaires pour identifier la version en vigueur.",
        required: true,
        multiline: true,
      },
      {
        id: "purpose",
        label: "Objet de la modification",
        placeholder:
          "Indiquez le changement recherché, par exemple la modification du périmètre d’une prestation déterminée.",
        required: true,
        multiline: true,
      },
      {
        id: "changes",
        label: "Modifications par clause",
        placeholder:
          "Pour chaque changement, donnez le numéro et le titre de la clause, indiquez s’il s’agit d’un ajout, d’un remplacement ou d’une suppression, puis reproduisez le texte convenu.",
        required: true,
        multiline: true,
      },
      {
        id: "effective",
        label: "Prise d’effet des modifications",
        placeholder:
          "Précisez la date ou l’événement retenu pour chaque modification et la manière de constater sa réalisation.",
        required: true,
        multiline: true,
      },
      {
        id: "transition",
        label: "Traitement des opérations en cours",
        placeholder:
          "Indiquez les conditions retenues pour les commandes, les livraisons, la facturation ou les prestations qui chevauchent la prise d’effet.",
        multiline: true,
      },
      {
        id: "relatedTerms",
        label: "Articulation avec le contrat et ses annexes",
        placeholder:
          "Identifiez les autres clauses et annexes concernées, leur version et les règles de lecture convenues entre les documents.",
        multiline: true,
      },
      {
        id: "signatures",
        label: "Mentions de signature",
        placeholder:
          "Préparez un emplacement pour chaque signature avec le nom, la qualité, le lieu et la date à renseigner.",
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Parties et contrat de référence",
        body: "Les parties au présent avenant sont les suivantes.\n{{Parties à l’avenant}}\nLe présent avenant se rapporte au contrat identifié ci-dessous.\n{{Contrat de référence}}",
        instruction:
          "Rapprocher les désignations et les pouvoirs des signataires de la version du contrat et de ses avenants antérieurs.",
      },
      {
        title: "Objet de l’avenant",
        body: "Les parties conviennent de modifier le contrat pour l’objet suivant.\n{{Objet de la modification}}",
        instruction:
          "Décrire l’objet sans étendre les modifications au-delà de celles retenues par les parties.",
      },
      {
        title: "Clauses modifiées",
        body: "{{Modifications par clause}}",
        instruction:
          "Contrôler chaque numéro dans le contrat de référence. Pour un ajout ou un remplacement, insérer la rédaction destinée à s’appliquer.",
      },
      {
        title: "Prise d’effet et transition",
        body: "Les modifications prennent effet dans les conditions suivantes.\n{{Prise d’effet des modifications}}\nLes stipulations suivantes règlent le traitement des opérations en cours.\n{{Traitement des opérations en cours}}",
        instruction:
          "Vérifier les événements déclencheurs et le sort des prestations déjà commandées, commencées ou facturées.",
      },
      {
        title: "Articulation des documents",
        body: "{{Articulation avec le contrat et ses annexes}}",
        instruction:
          "Vérifier les renvois modifiés et joindre les versions d’annexes expressément retenues.",
      },
      {
        title: "Signatures",
        body: "{{Mentions de signature}}",
        instruction:
          "Vérifier les modalités de modification prévues au contrat de référence avant de transmettre le projet.",
      },
    ],
  },
  {
    id: "proces-verbal-recette",
    title: "Procès-verbal de recette",
    wordLayout: "document",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    description:
      "Rattachez les vérifications à une livraison précise, consignez la décision de recette et organisez le suivi des réserves.",
    output: "Projet de procès-verbal de recette à soumettre aux signataires",
    minDocuments: 0,
    expectedPieces: [
      "Contrat ou bon de commande précisant la procédure de recette",
      "Bon de livraison ou relevé des versions livrées",
      "Cahier de recette et résultats des essais disponibles",
    ],
    fields: [
      {
        id: "reference",
        label: "Références contractuelles de la recette",
        placeholder:
          "Indiquez le contrat ou la commande, le lot et la clause qui organise la recette.",
        required: true,
        multiline: true,
      },
      {
        id: "session",
        label: "Date et conditions de la vérification",
        placeholder:
          "Indiquez quand et où les vérifications ont eu lieu. Pour un logiciel, précisez aussi l’environnement utilisé.",
        required: true,
        multiline: true,
      },
      {
        id: "attendees",
        label: "Parties et personnes présentes",
        placeholder:
          "Identifiez le client et le prestataire, leurs représentants et le rôle de tout tiers intervenu dans les vérifications.",
        required: true,
        multiline: true,
      },
      {
        id: "delivery",
        label: "Livrables présentés à la recette",
        placeholder:
          "Désignez chaque livrable par son nom, sa date de remise, sa version ou tout autre identifiant vérifiable.",
        required: true,
        multiline: true,
      },
      {
        id: "checks",
        label: "Critères et résultats par livrable",
        placeholder:
          "Pour chaque livrable, indiquez le critère prévu, la vérification réalisée, le résultat observé et la référence du relevé. Identifiez les essais qui restent à mener.",
        required: true,
        multiline: true,
      },
      {
        id: "decision",
        label: "Décision de recette et périmètre",
        placeholder:
          "Pour chaque lot, indiquez la décision effectivement exprimée et par qui. Si la décision est différée, consignez ce point.",
        required: true,
        multiline: true,
      },
      {
        id: "reservations",
        label: "Réserves et observations",
        placeholder:
          "Pour chaque réserve, indiquez un identifiant, le livrable et l’écart constaté. Précisez l’absence de réserve uniquement si elle a été confirmée.",
        multiline: true,
      },
      {
        id: "followup",
        label: "Corrections et vérifications à venir",
        placeholder:
          "Reprenez les identifiants des réserves, l’action, son responsable et la date convenue. Indiquez comment la nouvelle vérification et la levée de chaque réserve seront consignées.",
        multiline: true,
      },
      {
        id: "signatures",
        label: "Mentions de signature du procès-verbal",
        placeholder:
          "Prévoyez un emplacement daté pour les signataires habilités et précisez la qualité dans laquelle chacun intervient.",
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Références et participants",
        body: "La recette porte sur la commande suivante.\n{{Références contractuelles de la recette}}\n{{Date et conditions de la vérification}}\n{{Parties et personnes présentes}}",
        instruction:
          "Distinguer les participants aux essais de la personne habilitée à se prononcer sur la recette.",
      },
      {
        title: "Livrables et résultats des vérifications",
        body: "Les livrables présentés sont identifiés ci-dessous.\n{{Livrables présentés à la recette}}\nLe relevé des vérifications est le suivant.\n{{Critères et résultats par livrable}}",
        instruction:
          "Rapprocher chaque résultat de la version examinée et du critère prévu. Distinguer une anomalie observée d’une vérification encore à mener.",
      },
      {
        title: "Décision et réserves",
        body: "{{Décision de recette et périmètre}}\n{{Réserves et observations}}",
        instruction:
          "Vérifier la cohérence de la décision avec les résultats et le contrat, en particulier si seuls certains lots sont acceptés.",
      },
      {
        title: "Suivi de la recette",
        body: "{{Corrections et vérifications à venir}}",
        instruction:
          "Identifier qui vérifiera les corrections et selon quelles modalités. Reprendre uniquement les échéances convenues.",
      },
      {
        title: "Signatures",
        body: "{{Mentions de signature du procès-verbal}}",
        instruction:
          "Vérifier les qualités des signataires et la liste des relevés d’essais effectivement annexés.",
      },
    ],
  },
  {
    id: "protocole-accord-transactionnel",
    title: "Protocole d’accord transactionnel",
    wordLayout: "document",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    description:
      "Délimitez le différend, détaillez les concessions réciproques et fixez les modalités d’exécution convenues.",
    output:
      "Projet de protocole d’accord transactionnel à relire avant signature",
    minDocuments: 0,
    expectedPieces: [
      "Documents établissant les faits et les prétentions des parties",
      "Écrit précisant les termes de l’accord envisagé",
      "Actes de procédure concernés, si une instance est en cours",
    ],
    fields: [
      {
        id: "parties",
        label: "Parties au protocole",
        placeholder:
          "Identifiez les parties, leur qualité, leurs représentants éventuels et le pouvoir en vertu duquel ils interviennent.",
        required: true,
        multiline: true,
      },
      {
        id: "background",
        label: "Faits et positions respectives",
        placeholder:
          "Présentez les faits datés et les prétentions initiales de chaque partie. Attribuez à son auteur toute affirmation contestée.",
        required: true,
        multiline: true,
      },
      {
        id: "scope",
        label: "Objet précis du différend réglé",
        placeholder:
          "Désignez l’opération, la période, les faits et les demandes que les parties entendent régler ou prévenir.",
        required: true,
        multiline: true,
      },
      {
        id: "excluded",
        label: "Questions expressément réservées",
        placeholder:
          "Le cas échéant, désignez les demandes, périodes ou dossiers laissés hors de l’accord selon les termes convenus.",
        multiline: true,
      },
      {
        id: "firstConcessions",
        label: "Concessions de la première partie",
        placeholder:
          "Nommez la partie et décrivez précisément ce qu’elle consent au regard de ses prétentions initiales, par exemple une réduction chiffrée d’une demande.",
        required: true,
        multiline: true,
      },
      {
        id: "otherConcessions",
        label: "Concessions de l’autre partie ou des autres parties",
        placeholder:
          "Nommez chaque autre partie et décrivez sa concession effective en contrepartie, avec ses conditions et son montant lorsqu’il est convenu.",
        required: true,
        multiline: true,
      },
      {
        id: "performance",
        label: "Modalités d’exécution des engagements",
        placeholder:
          "Pour chaque engagement, précisez qui doit agir, au profit de qui, à quelle date ou à quelle condition, et quel justificatif sera remis.",
        required: true,
        multiline: true,
      },
      {
        id: "proceedings",
        label: "Démarches relatives aux procédures en cours",
        placeholder:
          "Si une instance est concernée, identifiez-la et décrivez les démarches convenues, leur ordre, leur auteur et les conditions applicables.",
        multiline: true,
      },
      {
        id: "signatures",
        label: "Mentions de signature du protocole",
        placeholder:
          "Préparez pour chaque partie un emplacement avec le nom, la qualité du signataire, le lieu et la date à renseigner.",
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Parties et origine du différend",
        body: "Le présent protocole est établi entre les parties suivantes.\n{{Parties au protocole}}\nLes faits et les positions à l’origine du différend sont exposés ci-dessous.\n{{Faits et positions respectives}}",
        instruction:
          "Vérifier les identités et les pouvoirs de transiger. Distinguer les faits admis des allégations propres à chaque partie.",
      },
      {
        title: "Objet et limites de l’accord",
        body: "Les parties conviennent de régler le différend suivant.\n{{Objet précis du différend réglé}}\n{{Questions expressément réservées}}",
        instruction:
          "Relier le périmètre aux demandes identifiées. Décrire toute réserve de façon suffisamment précise pour la distinguer des points réglés.",
      },
      {
        title: "Concessions réciproques",
        body: "En considération des concessions réciproques exposées ci-dessous, les parties conviennent de ce qui suit.\n{{Concessions de la première partie}}\n{{Concessions de l’autre partie ou des autres parties}}",
        instruction:
          "Relire chaque concession au regard de la position de départ de la partie concernée. Vérifier la réciprocité et les conditions réellement convenues.",
      },
      {
        title: "Mise en œuvre",
        body: "{{Modalités d’exécution des engagements}}\n{{Démarches relatives aux procédures en cours}}",
        instruction:
          "Vérifier l’articulation entre l’exécution des engagements et tout acte de procédure envisagé, notamment pour les frais, le calendrier et les justificatifs.",
      },
      {
        title: "Signatures",
        body: "{{Mentions de signature du protocole}}",
        instruction:
          "Vérifier les formalités applicables au dossier et l’accord de chaque signataire sur cette version.",
      },
    ],
  },
];
