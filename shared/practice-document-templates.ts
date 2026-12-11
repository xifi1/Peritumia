import { documentField, documentSection } from "./document-template-parts";
import type { WorkflowTemplate } from "./workflows";

const advice = {
  category: "Conseil",
  taskId: "research",
  kind: "draft",
  wordLayout: "document",
  minDocuments: 0,
} as const;

export const practiceDocumentTemplates: WorkflowTemplate[] = [
  {
    ...advice,
    id: "convocation-assemblee-generale",
    title: "Convocation à une assemblée générale de société",
    description:
      "Convoquez les associés ou actionnaires à une séance déterminée avec son ordre du jour, ses projets de résolution et les modalités de participation.",
    output: "Convocation à adresser à chaque destinataire habilité",
    fields: [
      documentField(
        "company",
        "Société convoquante",
        "Dénomination, forme, siège et mentions d’identification utiles.",
      ),
      documentField(
        "recipient",
        "Destinataire de la convocation",
        "Nom et adresse du destinataire de cet exemplaire.",
      ),
      documentField(
        "dispatch",
        "Date et mode de convocation",
        "Date d’expédition et mode de communication retenu au regard des statuts et des règles applicables.",
      ),
      documentField(
        "meeting",
        "Nature et objet de l’assemblée",
        "Par exemple, assemblée générale ordinaire appelée à statuer sur les comptes de l’exercice clos le 31 décembre.",
      ),
      documentField(
        "whenWhere",
        "Date, heure et lieu de réunion",
        "Précisez le lieu ou les modalités de connexion autorisées et le fuseau horaire si nécessaire.",
      ),
      documentField(
        "agenda",
        "Ordre du jour",
        "Énumérez dans l’ordre les questions soumises à l’assemblée, en identifiant celles qui appellent un vote.",
      ),
      documentField(
        "papers",
        "Résolutions proposées et documents accessibles",
        "Reproduisez les projets de résolution ou nommez les annexes réellement jointes. Indiquez où et quand consulter les autres documents.",
      ),
      documentField(
        "participation",
        "Participation, représentation et vote",
        "Indiquez les modalités effectivement ouvertes, les pouvoirs à remettre, les dates utiles et le contact pour les questions.",
      ),
      documentField(
        "issuer",
        "Auteur et qualité de la convocation",
        "Nom, qualité et, si nécessaire, organe ou décision autorisant la convocation.",
      ),
    ],
    sections: [
      documentSection(
        "Invitation à l’assemblée",
        "{{Société convoquante}}\nÀ l’attention de {{Destinataire de la convocation}}\n{{Date et mode de convocation}}\n\nNous vous convoquons à l’assemblée suivante.\n{{Nature et objet de l’assemblée}}\n{{Date, heure et lieu de réunion}}",
        "Vérifier la forme sociale, les statuts à jour, les destinataires, la qualité de l’auteur, le mode d’envoi et le délai applicable à cette séance.",
      ),
      documentSection(
        "Questions soumises à l’assemblée",
        "L’assemblée est appelée à examiner les questions suivantes.\n{{Ordre du jour}}\n\nPour préparer la séance, vous trouverez ci-après les résolutions proposées et les indications relatives aux documents.\n{{Résolutions proposées et documents accessibles}}",
        "Rapprocher chaque projet de résolution de l’ordre du jour. Vérifier les pièces communiquées et leur disponibilité dans le délai applicable.",
      ),
      documentSection(
        "Prendre part à la séance",
        "{{Participation, représentation et vote}}\n\nPour la société,\n{{Auteur et qualité de la convocation}}",
        "Vérifier les conditions précises de présence, représentation, participation à distance et vote, ainsi que les destinataires institutionnels éventuels.",
      ),
    ],
  },
  {
    ...advice,
    id: "proces-verbal-assemblee",
    title: "Procès-verbal d’assemblée générale de société",
    description:
      "Consignez les conditions de réunion, les débats et le résultat constaté de chaque résolution à partir des présences et des votes de la séance.",
    output:
      "Procès-verbal à relire et à signer pour les registres de la société",
    fields: [
      documentField(
        "company",
        "Identification de la société",
        "Dénomination, forme sociale, capital, siège et immatriculation selon les mentions utiles.",
      ),
      documentField(
        "session",
        "Nature, date et lieu de la séance",
        "Type de réunion, date, heure d’ouverture et lieu ou mode de réunion effectivement utilisé.",
      ),
      documentField(
        "notice",
        "Convocation et ordre du jour",
        "Indiquez l’auteur et les conditions de convocation, puis les questions effectivement inscrites à l’ordre du jour.",
      ),
      documentField(
        "officers",
        "Présidence et bureau de séance",
        "Identifiez le président de séance et les autres fonctions effectivement constituées.",
      ),
      documentField(
        "attendance",
        "Présences, pouvoirs et droits de vote",
        "Associés présents, représentés ou à distance, mandataires, titres et voix correspondantes ; référencez la feuille de présence si établie.",
      ),
      documentField(
        "quorum",
        "Conditions de délibération constatées",
        "Pour chaque question utile, consignez les règles applicables, le nombre de droits de vote retenus, le quorum obtenu ou le motif de report.",
      ),
      documentField(
        "debate",
        "Documents présentés et débats",
        "Identifiez les rapports présentés, les questions posées et la synthèse fidèle des observations formulées en séance.",
      ),
      documentField(
        "resolutions",
        "Texte et résultat de chaque résolution",
        "Pour chacune, reproduisez son texte mis aux voix et les voix pour, contre et abstentions, puis le résultat constaté ou la raison de son report.",
      ),
      documentField(
        "close",
        "Clôture et annexes",
        "Heure de levée de séance, éventuels incidents et inventaire des annexes effectivement conservées.",
      ),
      documentField(
        "signers",
        "Signataires du procès-verbal",
        "Indiquez, pour chaque emplacement de signature, le nom et la qualité requis par la forme sociale et les statuts.",
      ),
    ],
    sections: [
      documentSection(
        "Réunion de l’assemblée",
        "{{Identification de la société}}\n{{Nature, date et lieu de la séance}}\n\n{{Convocation et ordre du jour}}\n{{Présidence et bureau de séance}}",
        "Consigner le déroulement effectif à partir des notes de séance et des justificatifs de convocation.",
      ),
      documentSection(
        "Présence et conditions de délibération",
        "{{Présences, pouvoirs et droits de vote}}\n\n{{Conditions de délibération constatées}}",
        "Vérifier les mandats, exclusions de vote, dénominateurs et règles de majorité propres aux résolutions. Relater tout défaut de quorum.",
      ),
      documentSection(
        "Débats et décisions",
        "{{Documents présentés et débats}}\n\nL’issue de l’examen de chaque résolution est consignée ci-après.\n{{Texte et résultat de chaque résolution}}",
        "Comparer les décomptes avec les votes relevés et distinguer un projet d’une résolution effectivement adoptée.",
      ),
      documentSection(
        "Clôture du procès-verbal",
        "{{Clôture et annexes}}\n\nSignatures\n{{Signataires du procès-verbal}}",
        "Adapter les signatures et les modalités de conservation au registre et à la forme sociale concernés.",
      ),
    ],
  },
  {
    ...advice,
    id: "delegation-signature",
    title: "Délégation de signature",
    description:
      "Désignez la personne autorisée à signer certains actes pour l’organisme et précisez les décisions préalables, les plafonds et la durée de cette autorisation.",
    output: "Projet de délégation de signature à faire signer",
    fields: [
      documentField(
        "entity",
        "Organisme représenté",
        "Dénomination, forme et siège de la structure au nom de laquelle les documents seront signés.",
      ),
      documentField(
        "delegator",
        "Délégant et fondement de sa compétence",
        "Nom et fonction du délégant ; référence précise aux statuts, à la décision ou au pouvoir qui permet la délégation envisagée.",
      ),
      documentField(
        "delegate",
        "Délégataire et fonction",
        "Nom et fonction de la personne qui pourra matériellement signer les documents désignés.",
      ),
      documentField(
        "documents",
        "Documents autorisés à la signature",
        "Énumérez les familles d’actes ou les documents précisément identifiés, le service et les opérations concernés.",
      ),
      documentField(
        "limits",
        "Limites et validations préalables",
        "Montants, unité de calcul, exclusions, double signature ou accord préalable, et personne qui décide de l’opération.",
      ),
      documentField(
        "term",
        "Période et cessation de la délégation",
        "Date de prise d’effet, terme ou événement de cessation et modalités convenues de retrait ou d’information.",
      ),
      documentField(
        "record",
        "Mention de signature et traçabilité",
        "Indiquez la mention à porter, les justificatifs à vérifier et le circuit de conservation ou de transmission des actes signés.",
      ),
      documentField(
        "signatures",
        "Date, lieu et signataires",
        "Lieu et date, nom et qualité du délégant et, selon les modalités applicables, visa ou acceptation du délégataire.",
      ),
    ],
    sections: [
      documentSection(
        "Désignation",
        "Organisme représenté — {{Organisme représenté}}\nDélégant — {{Délégant et fondement de sa compétence}}\nDélégataire — {{Délégataire et fonction}}",
        "Contrôler le pouvoir du délégant et la faculté de déléguer sa signature pour cet organisme et ces actes.",
      ),
      documentSection(
        "Actes et conditions de signature",
        "Le délégant autorise le délégataire à signer, au nom de l’organisme, les documents suivants.\n{{Documents autorisés à la signature}}\n\nLa signature intervient dans le périmètre et selon les validations ci-dessous.\n{{Limites et validations préalables}}",
        "Distinguer le pouvoir de signer d’une attribution générale de décision. Vérifier les plafonds et délégations concurrentes.",
      ),
      documentSection(
        "Exercice et durée",
        "{{Mention de signature et traçabilité}}\n\n{{Période et cessation de la délégation}}\n\n{{Date, lieu et signataires}}",
        "Vérifier la date d’effet, les formalités de publicité ou de notification éventuellement requises et les modalités de signature applicables.",
      ),
    ],
  },
  {
    ...advice,
    id: "demande-acces-donnees",
    title: "Demande d’accès aux données personnelles",
    description:
      "Demandez à un organisme s’il traite vos données, une copie intelligible des informations concernées et des explications sur leur utilisation.",
    output:
      "Demande à transmettre au responsable du traitement ou à son délégué à la protection des données",
    fields: [
      documentField(
        "applicant",
        "Personne concernée",
        "Nom et coordonnées utiles pour retrouver le dossier et répondre à la demande.",
      ),
      documentField(
        "controller",
        "Organisme destinataire",
        "Nom et coordonnées du responsable du traitement ou du service compétent pour les droits des personnes.",
      ),
      documentField(
        "date",
        "Date de la demande",
        "Date à porter sur le courrier.",
        { multiline: false },
      ),
      documentField(
        "relation",
        "Éléments d’identification du dossier",
        "Indiquez seulement les références utiles, par exemple un numéro client, l’adresse de compte ou une période de relation.",
      ),
      documentField(
        "scope",
        "Périmètre de la recherche",
        "Précisez si la demande porte sur l’ensemble de vos données ou sur des services, échanges, dates ou traitements déterminés.",
      ),
      documentField(
        "delivery",
        "Modalités de réponse souhaitées",
        "Adresse de retour et mode de remise adapté à la confidentialité de la copie ; précisez le format souhaité si utile.",
      ),
      documentField(
        "signer",
        "Signataire de la demande",
        "Nom de la personne concernée ou, en cas de mandat, identité et qualité du représentant ainsi que la référence du mandat joint.",
      ),
    ],
    sections: [
      documentSection(
        "Exercice du droit d’accès",
        "Personne concernée — {{Personne concernée}}\nÀ l’attention de {{Organisme destinataire}}\nLe {{Date de la demande}}\n\nJe souhaite exercer le droit d’accès prévu à l’article 15 du règlement général sur la protection des données. Les références utiles à votre recherche sont les suivantes.\n{{Éléments d’identification du dossier}}",
        "En cas de représentation, vérifier le mandat et la qualité du signataire. Limiter les identifiants transmis à ceux nécessaires à la recherche.",
      ),
      documentSection(
        "Données et informations demandées",
        "Merci de me confirmer si vous traitez des données relatives à la personne identifiée dans cette demande, dans le périmètre suivant.\n{{Périmètre de la recherche}}\n\nSi tel est le cas, je souhaite en recevoir une copie compréhensible et connaître leur utilisation, les catégories de données, leur origine lorsqu’elles proviennent d’un tiers, leurs destinataires et leur durée de conservation ou les critères retenus. Merci de préciser les éventuels transferts internationaux et les garanties applicables. En cas de décision automatisée relevant de l’article 22, je souhaite connaître la logique employée, sa portée et ses conséquences pour la personne concernée.",
        "Ajuster l’objet à la personne et à sa demande. Vérifier si un régime particulier s’applique au traitement visé.",
      ),
      documentSection(
        "Réponse et contact",
        "Merci de préciser les droits dont dispose la personne concernée auprès de votre organisme et la possibilité de saisir une autorité de contrôle. Je souhaite recevoir votre réponse dans les conditions suivantes.\n{{Modalités de réponse souhaitées}}\n\nBien cordialement,\n{{Signataire de la demande}}",
        "Vérifier le destinataire et le canal choisi. Une pièce d’identité ne doit pas être jointe par principe.",
      ),
    ],
  },
  {
    ...advice,
    id: "reponse-acces-donnees",
    title: "Réponse à une demande d’accès aux données personnelles",
    description:
      "Répondez à la personne concernée à partir des recherches effectuées. Préparez la copie à lui remettre, les informations sur le traitement et les modalités de recours.",
    output: "Réponse du responsable du traitement à la personne concernée",
    fields: [
      documentField(
        "parties",
        "Responsable du traitement et destinataire",
        "Nom et coordonnées de l’organisme, destinataire de la réponse et, le cas échéant, identité du mandataire habilité.",
      ),
      documentField(
        "dates",
        "Demande et date de réponse",
        "Dates de réception et de réponse, référence et périmètre de la demande traitée.",
      ),
      documentField(
        "result",
        "Résultat de la recherche",
        "Confirmez si des données de la personne sont traitées dans le périmètre demandé et précisez les services ou périodes effectivement examinés.",
      ),
      documentField(
        "copy",
        "Copie des données et mode de remise",
        "Insérez les données lisibles, ou identifiez exactement le fichier joint ou rendu accessible et son mode d’accès sécurisé. En l’absence de données, précisez le résultat.",
      ),
      documentField(
        "purpose",
        "Finalités, catégories et origine",
        "Pour chaque traitement concerné, expliquez son objet, les catégories de données et toute information disponible sur la source des données recueillies ailleurs qu’auprès de la personne.",
      ),
      documentField(
        "recipients",
        "Destinataires et transferts internationaux",
        "Nommez les destinataires effectifs lorsque identifiables, puis décrivez les éventuels transferts vers un pays tiers ou une organisation internationale et les garanties pertinentes.",
      ),
      documentField(
        "duration",
        "Durée de conservation",
        "Indiquez, par catégorie utile, la durée de conservation ou les critères permettant de la déterminer.",
      ),
      documentField(
        "automated",
        "Décisions automatisées et profilage",
        "Précisez si une décision relevant de l’article 22 existe. Si oui, expliquez en termes compréhensibles la logique, l’importance et les conséquences prévues pour cette personne.",
      ),
      documentField(
        "limits",
        "Portée de la communication",
        "Expliquez les éventuelles occultations, limitations ou refus, avec leurs motifs vérifiés. Si l’accès est intégral, indiquez-le.",
      ),
      documentField(
        "rights",
        "Contact, autorité de contrôle et recours",
        "Coordonnées du service qui reçoit les demandes et de l’autorité compétente (CNIL lorsque pertinente). Précisez les voies de recours applicables, notamment en cas de refus même partiel.",
      ),
      documentField(
        "signer",
        "Signataire de la réponse",
        "Nom, fonction et coordonnées de la personne habilitée à répondre pour l’organisme.",
      ),
    ],
    sections: [
      documentSection(
        "Suite donnée à votre demande",
        "{{Responsable du traitement et destinataire}}\n{{Demande et date de réponse}}\n\nNous avons examiné votre demande d’accès. Voici le résultat de notre recherche.\n{{Résultat de la recherche}}",
        "Vérifier l’identité ou le pouvoir du destinataire, le champ de la recherche et le délai de réponse. Si aucune donnée n’est traitée, adapter les rubriques suivantes à ce résultat.",
      ),
      documentSection(
        "Communication de vos données",
        "{{Copie des données et mode de remise}}\n\n{{Portée de la communication}}",
        "Joindre ou mettre effectivement à disposition la copie annoncée dans un format intelligible. Vérifier les annexes et les droits des tiers ; motiver toute restriction et transmettre ce qui peut l’être.",
      ),
      documentSection(
        "Utilisation et circulation des données",
        "{{Finalités, catégories et origine}}\n\n{{Destinataires et transferts internationaux}}\n\n{{Durée de conservation}}",
        "Rapprocher la réponse du traitement réel, des destinataires identifiables et des garanties applicables aux transferts. Si des catégories de destinataires remplacent leurs identités, vérifier le motif.",
      ),
      documentSection(
        "Décisions automatisées",
        "{{Décisions automatisées et profilage}}",
        "Vérifier l’existence d’une décision automatisée visée et adapter l’explication à ses effets sur la personne.",
      ),
      documentSection(
        "Vos droits et interlocuteurs",
        "Vous pouvez demander la rectification ou l’effacement de vos données, la limitation du traitement ou vous opposer à celui-ci, dans les conditions applicables. Vous pouvez également adresser une réclamation à l’autorité de contrôle compétente.\n{{Contact, autorité de contrôle et recours}}\n\n{{Signataire de la réponse}}",
        "En cas de refus total ou partiel, contrôler les motifs communiqués ainsi que l’information sur la réclamation et le recours juridictionnel.",
      ),
    ],
  },
  {
    ...advice,
    id: "reclamation-assurance",
    title: "Lettre de réclamation à un assureur",
    description:
      "Contestez le traitement d’un sinistre ou d’un contrat en rapprochant la position de l’assureur des garanties souscrites et des justificatifs disponibles.",
    output: "Réclamation écrite à adresser au service compétent de l’assureur",
    fields: [
      documentField(
        "insured",
        "Réclamant et qualité",
        "Nom, coordonnées, qualité d’assuré, de souscripteur ou de bénéficiaire ; précisez tout mandat si le signataire représente l’intéressé.",
      ),
      documentField(
        "insurer",
        "Service réclamations destinataire",
        "Dénomination de l’assureur et adresse du service compétent selon le contrat ou les coordonnées vérifiées.",
      ),
      documentField(
        "refs",
        "Date et références du contrat ou du sinistre",
        "Date du courrier, numéro de contrat, garantie ou numéro du dossier de sinistre concerné.",
      ),
      documentField(
        "history",
        "Historique des démarches",
        "Date du fait concerné, déclaration, demandes de pièces, réponses antérieures et démarches déjà effectuées.",
      ),
      documentField(
        "dispute",
        "Position contestée",
        "Citez la décision, la proposition chiffrée, le retard ou l’absence de réponse en cause. Identifiez la date et la référence du courrier si disponible.",
      ),
      documentField(
        "grounds",
        "Motifs de la contestation",
        "Précisez la garantie et la version des conditions invoquées. Reliez chaque motif à une pièce et, pour une somme, explicitez le calcul.",
      ),
      documentField(
        "request",
        "Mesure sollicitée",
        "Indiquez concrètement si vous demandez un réexamen, une explication, la rectification d’un calcul, un paiement ou une autre mesure motivée.",
      ),
      documentField(
        "attachments",
        "Pièces effectivement jointes",
        "Énumérez les justificatifs utiles transmis en copie et indiquez leurs références.",
      ),
      documentField(
        "reply",
        "Coordonnées de réponse et signature",
        "Canal et adresse de réponse souhaités, nom et qualité du signataire.",
      ),
    ],
    sections: [
      documentSection(
        "Objet de la réclamation",
        "{{Réclamant et qualité}}\nÀ l’attention de {{Service réclamations destinataire}}\n{{Date et références du contrat ou du sinistre}}\n\nJe vous adresse une réclamation concernant le dossier identifié ci-dessus.\n{{Historique des démarches}}",
        "Identifier le professionnel responsable, la qualité du réclamant et, le cas échéant, le pouvoir du signataire.",
      ),
      documentSection(
        "Points à réexaminer",
        "Ma réclamation porte sur les éléments suivants.\n{{Position contestée}}\n\n{{Motifs de la contestation}}",
        "Vérifier les dates, les pièces, les stipulations applicables et le calcul des sommes. Distinguer une première déclaration de sinistre d’une réclamation.",
      ),
      documentSection(
        "Réponse attendue",
        "{{Mesure sollicitée}}\n\nJe vous remercie de m’adresser votre position motivée par écrit. Si le désaccord persiste, merci de m’indiquer les voies de recours et, le cas échéant, les coordonnées du médiateur compétent.\n\nPièces jointes\n{{Pièces effectivement jointes}}\n\n{{Coordonnées de réponse et signature}}",
        "Adapter les suites au statut du réclamant et au contrat. Contrôler séparément les délais utiles et les effets éventuels du mode d’envoi.",
      ),
    ],
  },
  {
    ...advice,
    id: "etat-lieux-locaux-professionnels",
    title: "État des lieux de locaux professionnels",
    description:
      "Relevez pièce par pièce l’état visible des locaux, les équipements, compteurs, moyens d’accès et observations de chaque partie lors de l’entrée ou de la sortie.",
    output: "État des lieux à relire avec les parties et à signer",
    fields: [
      documentField(
        "lease",
        "Locaux et référence du bail",
        "Adresse, étage, lots et dépendances, référence du bail et surfaces accessibles concernées par la visite.",
      ),
      documentField(
        "visit",
        "Nature et date du constat",
        "Entrée, sortie ou autre visite, date et heure ; en sortie, indiquez la date de l’état des lieux d’entrée comparé si disponible.",
      ),
      documentField(
        "attendees",
        "Parties présentes et représentants",
        "Noms et qualités des personnes présentes, bailleur et locataire représentés, mandats vérifiés et personnes absentes le cas échéant.",
      ),
      documentField(
        "rooms",
        "Constat pièce par pièce",
        "Pour chaque espace, décrivez sols, murs, plafonds, menuiseries et anomalies visibles avec leur emplacement, mesure ou photographie référencée.",
      ),
      documentField(
        "equipment",
        "Équipements et vérifications effectuées",
        "Inventaire, état apparent, essais réellement effectués, résultats et équipements non testés ou inaccessibles.",
      ),
      documentField(
        "meters",
        "Compteurs et index relevés",
        "Pour chaque compteur accessible, relevez type, numéro, unité et index. Précisez ce qui n’a pas pu être lu.",
      ),
      documentField(
        "keys",
        "Clés, badges et moyens d’accès",
        "Quantité, identification, sens de la remise et personne qui reçoit chaque moyen d’accès.",
      ),
      documentField(
        "remarks",
        "Observations et réserves des parties",
        "Attribuez chaque remarque à son auteur et localisez les zones inaccessibles, points contestés ou réserves à vérifier.",
      ),
      documentField(
        "annexes",
        "Annexes et exemplaires",
        "Identifiez les photos numérotées, plans et inventaires joints, puis la remise des exemplaires réellement effectuée ou prévue.",
      ),
      documentField(
        "signatures",
        "Signatures et qualités",
        "Lieu et date, noms et qualités des signataires ; consignez une éventuelle absence ou un refus selon les faits.",
      ),
    ],
    sections: [
      documentSection(
        "Cadre de la visite",
        "{{Locaux et référence du bail}}\n{{Nature et date du constat}}\n\nOnt pris part à la visite les personnes indiquées ci-dessous.\n{{Parties présentes et représentants}}",
        "Vérifier le régime du bail, les pouvoirs des personnes présentes et, s’il y a lieu, les conditions d’établissement contradictoire du constat.",
      ),
      documentSection(
        "État apparent des locaux et équipements",
        "Les observations sont consignées par espace, dans l’état visible au moment de la visite.\n{{Constat pièce par pièce}}\n\n{{Équipements et vérifications effectuées}}",
        "Décrire des constatations localisées. Distinguer les défauts visibles des causes supposées et les essais effectués des vérifications techniques à conduire.",
      ),
      documentSection(
        "Relevés et remise des accès",
        "{{Compteurs et index relevés}}\n\n{{Clés, badges et moyens d’accès}}",
        "Rapprocher les index et quantités des photographies et des moyens d’accès présentés sur place.",
      ),
      documentSection(
        "Observations, annexes et signatures",
        "{{Observations et réserves des parties}}\n\n{{Annexes et exemplaires}}\n\n{{Signatures et qualités}}",
        "Vérifier la concordance des annexes et recueillir l’expression de chaque partie. Éviter les conclusions sur la responsabilité ou le coût des réparations.",
      ),
    ],
  },
  {
    ...advice,
    id: "note-audit-acquisition",
    title: "Note d’audit préalable à une acquisition",
    description:
      "Présentez à l’acquéreur les constats documentés, leurs effets sur l’opération et les points à résoudre avant la signature ou la réalisation.",
    output:
      "Note confidentielle à l’attention de l’acquéreur ou de son comité de décision",
    fields: [
      documentField(
        "client",
        "Destinataire et diffusion autorisée",
        "Identifiez le client et les personnes auxquelles la note peut être remise selon la mission.",
      ),
      documentField(
        "deal",
        "Cible et opération envisagée",
        "Identité de la cible, titres ou actifs concernés, structure envisagée et stade des négociations.",
      ),
      documentField(
        "scope",
        "Périmètre et date de l’examen",
        "Date d’arrêté des recherches, entités, juridictions et matières couvertes ; indiquez les exclusions et les hypothèses importantes.",
      ),
      documentField(
        "sources",
        "Sources examinées et lacunes",
        "Identifiez les documents par date, version et emplacement ainsi que les réponses obtenues et les éléments manquants.",
      ),
      documentField(
        "summary",
        "Synthèse pour la décision",
        "Hiérarchisez les sujets susceptibles d’affecter la décision du client, le prix ou le calendrier en explicitant les incertitudes.",
      ),
      documentField(
        "findings",
        "Constats étayés et conséquences",
        "Pour chaque constat, citez la source et la clause ou page, précisez le risque concret, son incidence et le degré d’incertitude. Chiffrez seulement sur une base explicite.",
      ),
      documentField(
        "measures",
        "Mesures proposées pour l’opération",
        "Reliez chaque constat à une mesure envisageable : vérification complémentaire, accord d’un tiers, régularisation, traitement contractuel ou ajustement documenté.",
      ),
      documentField(
        "plan",
        "Demandes ouvertes et responsables",
        "Pour chaque question restante, nommez le document ou la réponse attendue, son responsable et l’échéance visée avant signature ou réalisation.",
      ),
      documentField(
        "author",
        "Auteur et date de la note",
        "Nom, qualité et date de la version communiquée au client.",
      ),
    ],
    sections: [
      documentSection(
        "Opération et mandat d’examen",
        "Confidentiel — {{Destinataire et diffusion autorisée}}\n{{Auteur et date de la note}}\n\nNotre examen porte sur l’opération suivante.\n{{Cible et opération envisagée}}\n\n{{Périmètre et date de l’examen}}",
        "Adapter la diffusion à la mission. Vérifier que les sujets expressément exclus et les limites de l’accès documentaire sont visibles.",
      ),
      documentSection(
        "Éléments déterminants pour la décision",
        "{{Synthèse pour la décision}}\n\nLa note s’appuie sur les sources suivantes, dans les limites précisées ci-dessous.\n{{Sources examinées et lacunes}}",
        "Distinguer une absence de pièce d’une absence de risque. Rendre les références vérifiables à la date d’arrêté.",
      ),
      documentSection(
        "Constats et réponses envisageables",
        "{{Constats étayés et conséquences}}\n\nÀ partir de ces constats, nous proposons les mesures suivantes pour l’opération.\n{{Mesures proposées pour l’opération}}",
        "Distinguer les faits vérifiés, les déclarations de la cible et les hypothèses. Relier chaque réponse proposée à un constat identifié.",
      ),
      documentSection(
        "Questions à lever",
        "{{Demandes ouvertes et responsables}}",
        "Vérifier les dépendances entre signature, réalisation et suivi postérieur. Identifier les décisions restant à prendre par l’acquéreur.",
      ),
    ],
  },
];
