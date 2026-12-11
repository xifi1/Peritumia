import type { WorkflowTemplate } from "./workflows";

export const advisoryDocumentTemplates: WorkflowTemplate[] = [
  {
    id: "lettre-mission",
    title: "Lettre de mission",
    category: "Conseil",
    taskId: "research",
    kind: "draft",
    wordLayout: "document",
    description:
      "Précisez au client le périmètre de votre intervention, les documents à remettre, les honoraires convenus et la prochaine démarche.",
    output: "Projet de lettre de mission au client",
    minDocuments: 0,
    expectedPieces: ["Demande écrite du client précisant la mission souhaitée"],
    fields: [
      {
        id: "recipient",
        label: "Destinataire",
        placeholder: "Nom du client ou de la société et de son interlocuteur.",
        required: true,
      },
      {
        id: "date",
        label: "Date de la lettre",
        placeholder: "Date prévue pour l’envoi de la lettre.",
        required: true,
      },
      {
        id: "subject",
        label: "Objet de la mission",
        placeholder:
          "Par exemple, examen du projet de bail des nouveaux locaux.",
        required: true,
      },
      {
        id: "scope",
        label: "Périmètre de l’intervention",
        placeholder:
          "Décrivez au client les questions confiées au cabinet et, si nécessaire, les démarches exclues ou soumises à un accord distinct.",
        required: true,
        multiline: true,
      },
      {
        id: "deliverables",
        label: "Travaux et livrables prévus",
        placeholder:
          "Indiquez les diligences prévues, ce que le client recevra et le calendrier convenu ou restant à confirmer.",
        required: true,
        multiline: true,
      },
      {
        id: "fees",
        label: "Référence et conditions d’honoraires",
        placeholder:
          "Citez la date ou la référence de l’accord et les modalités effectivement convenues. Si elles restent à convenir, indiquez ce point au client.",
        required: true,
        multiline: true,
      },
      {
        id: "nextStep",
        label: "Prochaine démarche",
        placeholder:
          "Indiquez qui intervient, le document ou la confirmation attendue et, si elle a été convenue, la date de retour.",
        required: true,
        multiline: true,
      },
      {
        id: "signatory",
        label: "Avocat signataire",
        placeholder: "Nom et coordonnées professionnelles utiles au client.",
        required: true,
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Objet de notre intervention",
        instruction:
          "Vérifier l’identité du destinataire et la formulation de la mission demandée.",
        body: "À l’attention de {{Destinataire}}\nLe {{Date de la lettre}}\nObjet de la mission — {{Objet de la mission}}\nNous vous précisons ci-dessous le cadre de notre intervention.",
      },
      {
        title: "Périmètre et travaux prévus",
        instruction:
          "Distinguer ce que le cabinet s’engage à réaliser des suites qui nécessiteraient un nouvel accord.",
        body: "{{Périmètre de l’intervention}}\n\n{{Travaux et livrables prévus}}",
      },
      {
        title: "Honoraires",
        instruction:
          "Reprendre fidèlement l’accord applicable et sa référence. Si des modalités restent en discussion, les présenter comme telles.",
        body: "{{Référence et conditions d’honoraires}}",
      },
      {
        title: "Prochaine démarche et contact",
        instruction:
          "Vérifier que le destinataire sait comment donner suite et à qui s’adresser.",
        body: "{{Prochaine démarche}}\n\nBien cordialement,\n{{Avocat signataire}}",
      },
    ],
  },
  {
    id: "compte-rendu-rendez-vous",
    title: "Compte rendu de rendez-vous client",
    category: "Conseil",
    taskId: "research",
    kind: "draft",
    wordLayout: "document",
    description:
      "Adressez au client une synthèse de son rendez-vous avec les décisions prises ensemble et les démarches qui restent à accomplir.",
    output: "Compte rendu à adresser au client",
    minDocuments: 0,
    fields: [
      {
        id: "recipient",
        label: "Destinataire du compte rendu",
        placeholder:
          "Nom du client ou de l’interlocuteur auquel le courrier est destiné.",
        required: true,
      },
      {
        id: "meetingDate",
        label: "Date du rendez-vous",
        placeholder: "Date de l’entretien avec le client.",
        required: true,
      },
      {
        id: "participants",
        label: "Participants à l’entretien",
        placeholder:
          "Noms et qualités des personnes qui ont pris part au rendez-vous.",
        required: true,
      },
      {
        id: "subject",
        label: "Objet de l’entretien",
        placeholder:
          "Par exemple, point sur les travaux restant à réaliser après la réception du chantier.",
        required: true,
      },
      {
        id: "discussion",
        label: "Éléments discutés avec le client",
        placeholder:
          "Résumez les questions effectivement abordées. Attribuez au client les faits qu’il rapporte et identifiez les informations à confirmer.",
        required: true,
        multiline: true,
      },
      {
        id: "decisions",
        label: "Décisions et points en suspens",
        placeholder:
          "Précisez ce que le client a confirmé et les questions sur lesquelles il souhaite encore se prononcer.",
        required: true,
        multiline: true,
      },
      {
        id: "actions",
        label: "Démarches convenues",
        placeholder:
          "Pour chaque suite convenue, nommez le responsable, la pièce ou l’action attendue et la date retenue si elle est connue.",
        required: true,
        multiline: true,
      },
      {
        id: "signatory",
        label: "Signataire du compte rendu",
        placeholder:
          "Nom et coordonnées professionnelles pour le retour du client.",
        required: true,
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Notre rendez-vous",
        instruction:
          "Vérifier la date, les participants et le destinataire de cette synthèse.",
        body: "À l’attention de {{Destinataire du compte rendu}}\nRendez-vous du {{Date du rendez-vous}}\nParticipants — {{Participants à l’entretien}}\nObjet — {{Objet de l’entretien}}",
      },
      {
        title: "Questions abordées",
        instruction:
          "Reprendre uniquement les éléments discutés avec le client et destinés à lui être communiqués.",
        body: "{{Éléments discutés avec le client}}",
      },
      {
        title: "Décisions et points à confirmer",
        instruction:
          "Distinguer un choix confirmé d’une option encore examinée par le client.",
        body: "{{Décisions et points en suspens}}",
      },
      {
        title: "Suites du rendez-vous",
        instruction:
          "Vérifier les responsables, les pièces attendues et les dates effectivement convenues.",
        body: "{{Démarches convenues}}\n\nMerci de nous signaler tout point à corriger ou à préciser dans ce compte rendu.\n\nBien cordialement,\n{{Signataire du compte rendu}}",
      },
    ],
  },
  {
    id: "mandat-special-representation",
    title: "Mandat spécial de représentation",
    category: "Conseil",
    taskId: "research",
    kind: "draft",
    wordLayout: "document",
    description:
      "Identifiez le mandant et son représentant, puis délimitez les actes que le mandataire pourra accomplir en son nom pour une opération déterminée.",
    output: "Projet de mandat spécial à soumettre aux signataires",
    minDocuments: 0,
    fields: [
      {
        id: "principal",
        label: "Identité du mandant",
        placeholder:
          "Nom ou dénomination, adresse et éléments d’identification utiles pour l’acte envisagé.",
        required: true,
        multiline: true,
      },
      {
        id: "agent",
        label: "Identité du mandataire",
        placeholder:
          "Nom ou dénomination, qualité et coordonnées du mandataire désigné.",
        required: true,
        multiline: true,
      },
      {
        id: "transaction",
        label: "Opération concernée",
        placeholder:
          "Identifiez l’opération, sa référence et l’organisme ou le tiers auprès duquel le mandataire interviendra.",
        required: true,
        multiline: true,
      },
      {
        id: "acts",
        label: "Actes expressément autorisés",
        placeholder:
          "Énumérez chaque acte avec son objet. Par exemple, déposer le dossier de demande référencé et retirer son récépissé.",
        required: true,
        multiline: true,
      },
      {
        id: "limits",
        label: "Limites et conditions du pouvoir",
        placeholder:
          "Précisez les plafonds, les accords préalables éventuels et les actes réservés au mandant dans cette opération.",
        required: true,
        multiline: true,
      },
      {
        id: "duration",
        label: "Prise d’effet et terme du mandat",
        placeholder:
          "Indiquez le point de départ et la date ou l’événement précis qui met fin au pouvoir accordé.",
        required: true,
        multiline: true,
      },
      {
        id: "execution",
        label: "Lieu et date de signature",
        placeholder:
          "Lieu et date à porter sur l’acte au moment de la signature.",
        required: true,
      },
      {
        id: "principalSignatory",
        label: "Signataire pour le mandant",
        placeholder:
          "Nom et qualité du signataire. Pour une représentation, précisez le titre ou la délégation qui fonde son pouvoir.",
        required: true,
        multiline: true,
      },
      {
        id: "agentSignatory",
        label: "Signataire pour le mandataire",
        placeholder:
          "Nom et qualité de la personne qui accepte le mandat pour elle-même ou au nom du mandataire désigné.",
        required: true,
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Désignation des parties et de l’opération",
        instruction:
          "Vérifier l’identité des parties, la capacité d’agir du mandant et les pouvoirs de son signataire à partir des justificatifs applicables.",
        body: "Mandant — {{Identité du mandant}}\nMandataire — {{Identité du mandataire}}\nLe présent mandat porte sur l’opération suivante.\n{{Opération concernée}}",
      },
      {
        title: "Pouvoirs conférés",
        instruction:
          "Vérifier, pour chaque acte et chaque destinataire, que la représentation est admise et que le pouvoir et la forme prévus conviennent à cet usage. Reprendre uniquement les habilitations décidées par le mandant.",
        body: "Le mandant donne au mandataire le pouvoir d’accomplir en son nom les actes énumérés ci-dessous.\n{{Actes expressément autorisés}}\n\nCe pouvoir est limité à ces actes et s’exerce aux conditions suivantes.\n{{Limites et conditions du pouvoir}}",
      },
      {
        title: "Durée du pouvoir",
        instruction:
          "Relire la prise d’effet et le terme au regard de l’opération et du calendrier effectivement convenu.",
        body: "{{Prise d’effet et terme du mandat}}",
      },
      {
        title: "Signatures",
        instruction:
          "Vérifier la qualité des signataires et adapter les mentions, annexes et formalités de signature requises pour l’acte précis.",
        body: "{{Lieu et date de signature}}\n\nPour le mandant\n{{Signataire pour le mandant}}\nSignature du mandant\n\nPour le mandataire, en acceptation du mandat\n{{Signataire pour le mandataire}}\nSignature du mandataire",
      },
    ],
  },
  {
    id: "lettre-fin-mission",
    title: "Lettre de fin de mission",
    category: "Conseil",
    taskId: "research",
    kind: "draft",
    wordLayout: "document",
    description:
      "Confirmez au client quelle intervention prend fin et à quelle date. Détaillez les travaux remis, le sort des pièces et la prise en charge des suites du dossier.",
    output: "Projet de lettre de fin de mission au client",
    minDocuments: 0,
    fields: [
      {
        id: "recipient",
        label: "Destinataire de la lettre",
        placeholder:
          "Nom et coordonnées du client ou de la personne habilitée à recevoir ce courrier.",
        required: true,
        multiline: true,
      },
      {
        id: "letterDate",
        label: "Date du courrier",
        placeholder: "Date prévue pour l’envoi au client.",
        required: true,
      },
      {
        id: "reference",
        label: "Référence de la mission",
        placeholder:
          "Désignation ou référence de la mission confiée au cabinet.",
        required: true,
      },
      {
        id: "endDate",
        label: "Date de fin de l’intervention",
        placeholder: "Date d’effet vérifiée pour cette intervention.",
        required: true,
      },
      {
        id: "scope",
        label: "Périmètre de la mission terminée",
        placeholder:
          "Décrivez les démarches ou la phase concernée. Précisez les interventions distinctes qui se poursuivent, le cas échéant.",
        required: true,
        multiline: true,
      },
      {
        id: "work",
        label: "Travaux effectués et livrables remis",
        placeholder:
          "Indiquez les diligences accomplies et les livrables effectivement remis, avec leur date et leur destinataire.",
        required: true,
        multiline: true,
      },
      {
        id: "documents",
        label: "Remise et conservation des pièces",
        placeholder:
          "Distinguez les originaux et copies remis, leur destinataire, les copies conservées et les documents encore à restituer. Renvoyez à l’inventaire s’il est disponible.",
        required: true,
        multiline: true,
      },
      {
        id: "followup",
        label: "Suites et échéances vérifiées",
        placeholder:
          "Indiquez pour chaque démarche la date vérifiée et son point de départ. Si une date reste à établir, indiquez la vérification à effectuer.",
        required: true,
        multiline: true,
      },
      {
        id: "handover",
        label: "Responsables et modalités du relais",
        placeholder:
          "Indiquez qui a accepté de prendre en charge chaque suite et comment le joindre. Si le relais reste à organiser, précisez l’action attendue et son interlocuteur.",
        required: true,
        multiline: true,
      },
      {
        id: "signatory",
        label: "Avocat signataire",
        placeholder:
          "Nom et coordonnées professionnelles pour toute question sur la remise du dossier.",
        required: true,
        multiline: true,
      },
    ],
    sections: [
      {
        title: "Fin de notre intervention",
        instruction:
          "Vérifier la date d’effet et le périmètre précis. Distinguer la fin de la mission de l’état de la procédure et des éventuels recours.",
        body: "À l’attention de {{Destinataire de la lettre}}\nLe {{Date du courrier}}\nObjet — Fin de mission · {{Référence de la mission}}\n\nNous vous confirmons que notre intervention prend fin le {{Date de fin de l’intervention}} pour le périmètre suivant.\n{{Périmètre de la mission terminée}}",
      },
      {
        title: "Travaux et pièces du dossier",
        instruction:
          "Rapprocher les éléments annoncés des remises réellement effectuées. Vérifier les originaux, les copies et les transmissions restant à organiser.",
        body: "{{Travaux effectués et livrables remis}}\n\n{{Remise et conservation des pièces}}",
      },
      {
        title: "Démarches à suivre et interlocuteurs",
        instruction:
          "Contrôler le calendrier et les sources des échéances. Préciser le relais effectivement convenu pour chaque suite et les éventuelles responsabilités encore à confirmer.",
        body: "{{Suites et échéances vérifiées}}\n\n{{Responsables et modalités du relais}}\n\nVous pouvez nous joindre pour toute précision sur les documents remis.\n\nBien cordialement,\n{{Avocat signataire}}",
      },
    ],
  },
];
