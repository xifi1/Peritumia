import { documentField, documentSection } from "./document-template-parts";
import type { WorkflowTemplate } from "./workflows";

export const commercialDocumentTemplates: WorkflowTemplate[] = [
  {
    id: "lettre-intention",
    title: "Lettre d’intention de négocier",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    minDocuments: 0,
    wordLayout: "document",
    description:
      "Présentez une opération envisagée, les points encore ouverts et les engagements pris pour la conduite des échanges.",
    output: "Projet de lettre d’intention destiné au partenaire de négociation",
    expectedPieces: [
      "Présentation de l’opération envisagée",
      "Compte rendu des échanges et accords préalables éventuels",
    ],
    fields: [
      documentField(
        "correspondents",
        "Expéditeur et destinataire",
        "Identifiez les parties, l’adresse de correspondance et les personnes auxquelles la lettre doit être adressée.",
      ),
      documentField(
        "date",
        "Date de la lettre",
        "Date prévue pour l’envoi de cette version.",
        { multiline: false },
      ),
      documentField(
        "operation",
        "Opération envisagée",
        "Décrivez le projet, son périmètre et le résultat que les échanges doivent permettre d’étudier.",
      ),
      documentField(
        "discussion",
        "Bases de discussion",
        "Présentez les éléments commerciaux déjà discutés et les hypothèses provisoires en précisant leur statut.",
      ),
      documentField(
        "openIssues",
        "Points à négocier et validations",
        "Quels points restent ouverts et quelles décisions ou autorisations sont encore attendues ?",
      ),
      documentField(
        "process",
        "Organisation des échanges",
        "Indiquez les interlocuteurs, les travaux préparatoires, les prochaines étapes et les dates effectivement convenues.",
      ),
      documentField(
        "undertakings",
        "Portée et engagements de la lettre",
        "Distinguez les propositions à discuter et ce que les parties souhaitent rendre obligatoire dès ce stade. Précisez le sort des accords antérieurs.",
      ),
      documentField(
        "response",
        "Suite attendue du destinataire",
        "Indiquez si une observation, une confirmation ou une signature est demandée et qui doit la recevoir.",
      ),
      documentField(
        "signature",
        "Signataire de la lettre",
        "Nom, qualité et emplacement de signature de l’expéditeur.",
        { multiline: false },
      ),
    ],
    sections: [
      documentSection(
        "Correspondance et objet",
        "{{Expéditeur et destinataire}}\nLe {{Date de la lettre}}\nNous souhaitons engager des discussions au sujet de l’opération suivante.\n{{Opération envisagée}}",
        "Identifier le projet suffisamment précisément pour que le destinataire sache ce qui est proposé.",
      ),
      documentSection(
        "Bases de négociation",
        "Nous vous proposons de prendre les éléments suivants comme base de travail.\n{{Bases de discussion}}\nLes questions et validations encore ouvertes sont les suivantes.\n{{Points à négocier et validations}}",
        "Vérifier que les hypothèses de travail sont présentées comme telles.",
      ),
      documentSection(
        "Déroulement et portée des échanges",
        "{{Organisation des échanges}}\nLa portée que nous entendons donner à la présente lettre est précisée ci-dessous.\n{{Portée et engagements de la lettre}}",
        "Relire séparément les dispositions sur les frais, la confidentialité ou l’exclusivité lorsqu’elles ont effectivement été discutées.",
      ),
      documentSection(
        "Réponse et signature",
        "{{Suite attendue du destinataire}}\nBien cordialement,\n{{Signataire de la lettre}}",
        "Adapter la demande de réponse à la portée souhaitée pour cette lettre.",
      ),
    ],
  },
  {
    id: "contrat-sous-traitance",
    title: "Contrat de sous-traitance de prestations",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    minDocuments: 0,
    wordLayout: "document",
    description:
      "Définissez la part du marché confiée au sous-traitant, les interfaces avec l’entrepreneur principal et les conditions de règlement.",
    output:
      "Projet de contrat entre l’entrepreneur principal et son sous-traitant",
    expectedPieces: [
      "Extraits utiles du contrat principal",
      "Proposition du sous-traitant et description du lot",
      "Documents d’acceptation ou d’agrément disponibles",
    ],
    fields: [
      documentField(
        "parties",
        "Entrepreneur principal et sous-traitant",
        "Identifiez les deux parties, leurs représentants et la qualité de chacun.",
      ),
      documentField(
        "mainContract",
        "Marché principal et client final",
        "Indiquez le client final, le marché, sa date et les stipulations communiquées qui concernent ce lot.",
      ),
      documentField(
        "lot",
        "Lot confié et limites de prestation",
        "Décrivez les tâches, les livrables et les limites entre la mission confiée et le travail conservé par l’entrepreneur principal.",
      ),
      documentField(
        "coordination",
        "Organisation des interventions",
        "Indiquez qui fournit les prérequis, valide les demandes, échange avec le client final et organise les accès.",
      ),
      documentField(
        "delivery",
        "Calendrier et contrôle des livrables",
        "Précisez les jalons, la remise, les vérifications, l’interlocuteur habilité et le traitement des écarts.",
      ),
      documentField(
        "price",
        "Prix et modalités de règlement",
        "Renseignez le prix ou son calcul, la devise, les taxes, les justificatifs, la facturation et le circuit de règlement retenu.",
      ),
      documentField(
        "formalities",
        "Formalités et garanties du marché",
        "Indiquez les démarches applicables à ce marché, leur état, les justificatifs et la personne chargée de les accomplir.",
      ),
      documentField(
        "risks",
        "Responsabilités et protections convenues",
        "Rédigez les obligations retenues pour les informations, les livrables, les assurances et incidents propres à cette prestation.",
        { required: false },
      ),
      documentField(
        "term",
        "Durée et fin d’intervention",
        "Indiquez la prise d’effet, le terme, les conditions de fin et les modalités de remise des travaux en cours.",
      ),
      documentField(
        "signatures",
        "Signatures des parties au sous-traité",
        "Noms et qualités des signataires, lieu et date à renseigner.",
      ),
    ],
    sections: [
      documentSection(
        "Parties et marché de rattachement",
        "Le présent sous-traité est conclu entre les parties suivantes.\n{{Entrepreneur principal et sous-traitant}}\nIl concerne l’exécution du marché identifié ci-dessous.\n{{Marché principal et client final}}",
        "Vérifier le lien entre le lot confié et le contrat principal ainsi que le régime applicable au marché.",
      ),
      documentSection(
        "Prestations et coordination",
        "L’entrepreneur principal confie au sous-traitant l’exécution des prestations ci-après.\n{{Lot confié et limites de prestation}}\nLes interventions sont organisées dans les conditions suivantes.\n{{Organisation des interventions}}",
        "Vérifier l’accès aux spécifications utiles. Si la mission comporte un traitement de données personnelles, identifier les dispositions adaptées à traiter séparément.",
      ),
      documentSection(
        "Livraison et règlement",
        "{{Calendrier et contrôle des livrables}}\nEn contrepartie des prestations, les parties retiennent les conditions financières suivantes.\n{{Prix et modalités de règlement}}",
        "Rapprocher le circuit de paiement de la nature du marché et des formalités effectivement accomplies.",
      ),
      documentSection(
        "Formalités et répartition des obligations",
        "{{Formalités et garanties du marché}}\n{{Responsabilités et protections convenues}}",
        "Vérifier les conditions d’acceptation, d’agrément du paiement et de garantie propres à l’opération.",
      ),
      documentSection(
        "Durée et signatures",
        "{{Durée et fin d’intervention}}\n{{Signatures des parties au sous-traité}}",
        "Vérifier les pouvoirs et la cohérence du terme avec la remise du lot.",
      ),
    ],
  },
  {
    id: "annexe-niveaux-service",
    title: "Annexe de niveaux de service",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    minDocuments: 0,
    wordLayout: "document",
    description:
      "Définissez les objectifs mesurables du service, les règles de calcul et le traitement des incidents.",
    output: "Annexe contractuelle de niveaux de service",
    expectedPieces: [
      "Contrat de service concerné",
      "Description technique et relevés de mesure disponibles",
    ],
    fields: [
      documentField(
        "reference",
        "Contrat et parties concernés",
        "Identifiez le contrat, le client, le prestataire, la version de l’annexe et sa date d’application.",
      ),
      documentField(
        "service",
        "Service couvert et plages de service",
        "Décrivez les fonctions, environnements, jours, heures et fuseau retenus.",
      ),
      documentField(
        "targets",
        "Indicateurs et objectifs convenus",
        "Pour chaque indicateur, indiquez ce qui est mesuré, l’unité et la valeur cible effectivement négociée.",
      ),
      documentField(
        "measurement",
        "Méthode et sources de mesure",
        "Précisez la formule, la source des données, le début et la fin d’une mesure, sa période et les règles d’arrondi.",
      ),
      documentField(
        "exceptions",
        "Interruptions et exclusions de mesure",
        "Décrivez le traitement des maintenances, dépendances et exclusions retenues, avec les justificatifs attendus.",
        { required: false },
      ),
      documentField(
        "incidents",
        "Traitement des incidents",
        "Identifiez les niveaux de gravité, le canal de signalement, les intervenants et les objectifs de prise en charge ou de rétablissement convenus.",
      ),
      documentField(
        "reports",
        "Relevés et examen contradictoire",
        "Indiquez qui établit le relevé, quand il est transmis, comment les données sont vérifiées et comment un écart est discuté.",
      ),
      documentField(
        "remedies",
        "Suites convenues en cas d’écart",
        "Précisez les mesures correctives, les justificatifs et, si cela a été convenu, les conditions d’application d’un avoir.",
      ),
    ],
    sections: [
      documentSection(
        "Rattachement et périmètre",
        "La présente annexe se rattache au contrat suivant.\n{{Contrat et parties concernés}}\nLes engagements de service portent sur le périmètre ci-dessous.\n{{Service couvert et plages de service}}",
        "Vérifier que les périodes mesurées correspondent aux heures de service annoncées.",
      ),
      documentSection(
        "Objectifs et mesure",
        "Les parties retiennent les niveaux de service suivants.\n{{Indicateurs et objectifs convenus}}\nLe résultat de chaque indicateur est établi selon les règles suivantes.\n{{Méthode et sources de mesure}}\n{{Interruptions et exclusions de mesure}}",
        "Tester chaque formule sur un relevé fictif et vérifier comment les interruptions sont comptabilisées.",
      ),
      documentSection(
        "Incidents",
        "{{Traitement des incidents}}",
        "Distinguer le premier retour au demandeur, le rétablissement du service et la résolution de la cause.",
      ),
      documentSection(
        "Revue des résultats",
        "{{Relevés et examen contradictoire}}\nLes écarts constatés sont traités de la manière suivante.\n{{Suites convenues en cas d’écart}}",
        "Rapprocher les conséquences prévues des clauses financières du contrat principal.",
      ),
    ],
  },
  {
    id: "bon-commande",
    title: "Bon de commande",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    minDocuments: 0,
    wordLayout: "document",
    description:
      "Identifiez chaque ligne commandée, son prix, la livraison et les références nécessaires à la facturation.",
    output: "Bon de commande à adresser au fournisseur",
    expectedPieces: [
      "Devis ou catalogue de référence",
      "Conditions de commande ou accord-cadre applicable",
    ],
    fields: [
      documentField(
        "reference",
        "Numéro et date de commande",
        "Indiquez la référence d’achat et la date d’émission.",
        { multiline: false },
      ),
      documentField(
        "parties",
        "Acheteur et fournisseur",
        "Indiquez les entités, leurs adresses et les interlocuteurs habilités.",
      ),
      documentField(
        "offer",
        "Offre et documents de référence",
        "Référence et date du devis accepté ou du contrat-cadre, version des annexes et conditions retenues.",
      ),
      documentField(
        "lines",
        "Lignes de commande",
        "Inscrivez pour chaque ligne la référence, la désignation, la quantité, l’unité, le prix unitaire et le sous-total.",
      ),
      documentField(
        "totals",
        "Montants et devise",
        "Reprenez les remises, frais, taxes et totaux convenus avec leur devise.",
      ),
      documentField(
        "delivery",
        "Consignes de livraison",
        "Précisez le lieu ou le canal de remise, le destinataire, les dates convenues et les références à rappeler.",
      ),
      documentField(
        "invoice",
        "Facturation et paiement",
        "Indiquez le destinataire de la facture, les références à reproduire et les modalités de paiement convenues.",
      ),
      documentField(
        "confirmation",
        "Validation et confirmation de commande",
        "Indiquez le signataire habilité et, si nécessaire, les modalités de confirmation attendues du fournisseur.",
      ),
    ],
    sections: [
      documentSection(
        "Identification de la commande",
        "{{Numéro et date de commande}}\n{{Acheteur et fournisseur}}\nLa commande se rapporte aux documents suivants.\n{{Offre et documents de référence}}",
        "Vérifier la validité du devis et les références de la version retenue.",
      ),
      documentSection(
        "Biens et prestations commandés",
        "L’acheteur commande les biens ou prestations désignés ci-dessous.\n{{Lignes de commande}}\nLes montants de la commande sont les suivants.\n{{Montants et devise}}",
        "Recalculer les sous-totaux, les remises, les taxes et les totaux avec les unités retenues.",
      ),
      documentSection(
        "Livraison et facturation",
        "{{Consignes de livraison}}\n{{Facturation et paiement}}",
        "Vérifier séparément l’adresse de livraison et le destinataire de la facture.",
      ),
      documentSection(
        "Validation",
        "{{Validation et confirmation de commande}}",
        "Vérifier la délégation d’achat et la confirmation éventuellement prévue par le contrat.",
      ),
    ],
  },
  {
    id: "plan-reversibilite",
    title: "Plan de réversibilité",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    minDocuments: 0,
    wordLayout: "document",
    description:
      "Préparez la reprise d’une prestation par le client ou son successeur, depuis l’inventaire jusqu’au constat de transfert.",
    output: "Plan de transfert des services, données et connaissances",
    expectedPieces: [
      "Clause de réversibilité",
      "Inventaire des actifs et des formats d’export",
    ],
    fields: [
      documentField(
        "mandate",
        "Contrat et déclenchement de la réversibilité",
        "Identifiez la prestation, la clause de référence, l’événement déclencheur et l’autorité qui le confirme.",
      ),
      documentField(
        "actors",
        "Équipe de transfert et repreneur",
        "Identifiez le client, le prestataire sortant, le repreneur éventuel et leurs responsables de décision.",
      ),
      documentField(
        "inventory",
        "Inventaire des éléments à transférer",
        "Listez les données, configurations, documentations et équipements concernés avec leurs propriétaires, formats et dépendances.",
      ),
      documentField(
        "handover",
        "Modalités de remise et de transmission",
        "Précisez les canaux, formats, contrôles d’intégrité et séances de transmission de connaissances. Référencez le canal sécurisé pour les accès.",
      ),
      documentField(
        "schedule",
        "Jalons et maintien du service",
        "Indiquez pour chaque étape son responsable, son préalable, sa fenêtre convenue et les opérations à maintenir pendant le transfert.",
      ),
      documentField(
        "test",
        "Essais de reprise et critères de validation",
        "Précisez les contrôles du repreneur, les personnes habilitées à constater leur résultat et le traitement des anomalies.",
      ),
      documentField(
        "fallback",
        "Conduite à tenir en cas d’échec",
        "Identifiez la personne qui peut reporter la bascule ou engager un retour au fonctionnement antérieur et les conditions convenues.",
        { required: false },
      ),
      documentField(
        "costs",
        "Assistance et coûts de transfert",
        "Indiquez les interventions incluses, les prestations complémentaires et le circuit de validation des coûts.",
        { required: false },
      ),
      documentField(
        "closure",
        "Clôture et sort des accès et copies",
        "Précisez les preuves de remise, la validation de la fin de prestation, la révocation des accès et le sort convenu des copies.",
      ),
    ],
    sections: [
      documentSection(
        "Ouverture du transfert",
        "Le présent plan organise la reprise de la prestation suivante.\n{{Contrat et déclenchement de la réversibilité}}\n{{Équipe de transfert et repreneur}}",
        "Identifier les personnes habilitées à autoriser l’ouverture et la clôture du transfert.",
      ),
      documentSection(
        "Inventaire et remise",
        "La remise porte sur l’inventaire ci-dessous.\n{{Inventaire des éléments à transférer}}\n{{Modalités de remise et de transmission}}",
        "Vérifier la lisibilité des formats et les autorisations relatives aux composants de tiers. Conserver les secrets de connexion dans le canal sécurisé prévu.",
      ),
      documentSection(
        "Bascule et continuité",
        "{{Jalons et maintien du service}}\n{{Conduite à tenir en cas d’échec}}",
        "Confronter l’ordre des opérations aux dépendances et à la disponibilité des équipes.",
      ),
      documentSection(
        "Vérification et clôture",
        "Le contrôle de la reprise s’effectue selon les modalités suivantes.\n{{Essais de reprise et critères de validation}}\n{{Assistance et coûts de transfert}}\n{{Clôture et sort des accès et copies}}",
        "Vérifier que les copies utiles aux essais sont conservées jusqu’au contrôle prévu et que leur sort final est documenté.",
      ),
    ],
  },
  {
    id: "notification-non-renouvellement",
    title: "Notification de non-renouvellement d’un contrat",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    minDocuments: 0,
    wordLayout: "document",
    description:
      "Préparez la notification à partir de l’échéance, du destinataire et du mode d’envoi vérifiés pour ce contrat.",
    output: "Courrier de non-renouvellement prêt à relire avant envoi",
    expectedPieces: [
      "Contrat signé et avenants relatifs à la durée",
      "Éléments établissant l’échéance et les coordonnées de notification",
    ],
    fields: [
      documentField(
        "sender",
        "Expéditeur de la notification",
        "Nom ou dénomination, adresse et qualité de la partie qui notifie.",
      ),
      documentField(
        "recipient",
        "Destinataire de la notification",
        "Utilisez les coordonnées et le service désignés pour les notifications contractuelles.",
      ),
      documentField(
        "sending",
        "Date et mode d’envoi prévus",
        "Date de la lettre et mode de notification retenu après vérification.",
        { multiline: false },
      ),
      documentField(
        "contract",
        "Contrat et clause de durée",
        "Identifiez le contrat, sa date, son numéro et la version de la clause relative au renouvellement.",
      ),
      documentField(
        "term",
        "Échéance contractuelle visée",
        "Indiquez l’échéance vérifiée pour la période en cours, avec les précisions utiles pour l’identifier.",
        { multiline: false },
      ),
      documentField(
        "scope",
        "Périmètre du non-renouvellement",
        "Précisez les lots, services ou engagements visés au regard du contrat.",
      ),
      documentField(
        "handover",
        "Organisation de la fin de période",
        "Précisez les démarches et interlocuteurs convenus pour le retour des équipements, les données ou le solde de facturation.",
        { required: false },
      ),
      documentField(
        "signature",
        "Signataire de la notification",
        "Nom, fonction et signature de la personne habilitée.",
        { multiline: false },
      ),
    ],
    sections: [
      documentSection(
        "Correspondance",
        "{{Expéditeur de la notification}}\nÀ l’attention de\n{{Destinataire de la notification}}\n{{Date et mode d’envoi prévus}}",
        "Vérifier les coordonnées, le mode de notification, le préavis applicable et la date pertinente pour l’envoi ou la réception.",
      ),
      documentSection(
        "Contrat et décision",
        "Notre courrier concerne le contrat suivant.\n{{Contrat et clause de durée}}\nNous vous notifions notre décision de ne pas renouveler ce contrat à l’échéance suivante.\n{{Échéance contractuelle visée}}\nCette décision porte sur le périmètre suivant.\n{{Périmètre du non-renouvellement}}",
        "Relire le courrier à la lumière du contrat, de ses avenants et des règles applicables à la relation.",
      ),
      documentSection(
        "Suites de la notification",
        "{{Organisation de la fin de période}}\nNous vous remercions d’accuser réception du présent courrier.\n{{Signataire de la notification}}",
        "Prévoir la conservation de la preuve d’envoi et de réception après la notification effective.",
      ),
    ],
  },
  {
    id: "echeancier-paiement",
    title: "Accord d’échelonnement de paiement",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    minDocuments: 0,
    wordLayout: "document",
    description:
      "Reliez les sommes concernées aux pièces de référence et détaillez le montant, la date et l’imputation de chaque versement convenu.",
    output: "Projet d’accord et calendrier des versements",
    expectedPieces: [
      "Décompte et pièces à l’origine des sommes concernées",
      "Justificatifs des versements déjà pris en compte",
    ],
    fields: [
      documentField(
        "parties",
        "Parties à l’échelonnement",
        "Identifiez le créancier, le payeur et la qualité de leurs représentants.",
      ),
      documentField(
        "basis",
        "Origine et périmètre des sommes concernées",
        "Identifiez le contrat, les factures ou les autres pièces visées et les postes restant éventuellement discutés.",
      ),
      documentField(
        "balance",
        "Décompte à la date de référence",
        "Détaillez la devise, le principal, les accessoires retenus, les acomptes imputés et le solde effectivement échelonné.",
      ),
      documentField(
        "installments",
        "Échéances et montants convenus",
        "Pour chaque versement, indiquez le numéro, la date ou le fait déclencheur, le montant, la devise et le solde prévu après paiement.",
      ),
      documentField(
        "payment",
        "Modalités de versement et d’imputation",
        "Précisez le moyen de paiement, la référence à rappeler, le destinataire et l’ordre d’imputation convenu.",
      ),
      documentField(
        "variation",
        "Traitement d’une difficulté de paiement",
        "Précisez le contact, les démarches et les suites expressément convenues en cas de retard ou de demande de modification.",
        { required: false },
      ),
      documentField(
        "tracking",
        "Suivi et constat du règlement",
        "Indiquez comment sont rapprochés les versements, transmis les justificatifs et constaté le solde final.",
      ),
      documentField(
        "signatures",
        "Signatures de l’accord de paiement",
        "Identifiez les signataires habilités de cet accord et les emplacements de date et de signature.",
      ),
    ],
    sections: [
      documentSection(
        "Parties et périmètre",
        "Les parties suivantes organisent le règlement échelonné des sommes désignées ci-dessous.\n{{Parties à l’échelonnement}}\n{{Origine et périmètre des sommes concernées}}",
        "Vérifier que le périmètre de l’accord correspond aux montants effectivement discutés.",
      ),
      documentSection(
        "Décompte et calendrier",
        "Les versements sont établis à partir du décompte suivant.\n{{Décompte à la date de référence}}\nLes parties conviennent du calendrier ci-dessous.\n{{Échéances et montants convenus}}",
        "Vérifier que les versements couvrent le solde prévu et que les acomptes ont été imputés une seule fois.",
      ),
      documentSection(
        "Paiements et suivi",
        "{{Modalités de versement et d’imputation}}\n{{Suivi et constat du règlement}}",
        "Contrôler les coordonnées de règlement selon le circuit habituel et les références de rapprochement.",
      ),
      documentSection(
        "Difficultés et signatures",
        "{{Traitement d’une difficulté de paiement}}\n{{Signatures de l’accord de paiement}}",
        "Examiner les effets d’un incident de paiement sur les autres accords ou procédures du dossier avant signature.",
      ),
    ],
  },
  {
    id: "licence-logiciel",
    title: "Contrat de licence de logiciel",
    category: "Contrats",
    taskId: "contract",
    kind: "draft",
    minDocuments: 0,
    wordLayout: "document",
    description:
      "Définissez le droit d’utilisation accordé, les utilisateurs et environnements autorisés ainsi que les conditions de mise à disposition du logiciel.",
    output: "Projet de contrat de licence d’utilisation d’un logiciel",
    expectedPieces: [
      "Description du logiciel et de ses composants",
      "Offre de licence et conditions des composants tiers",
    ],
    fields: [
      documentField(
        "parties",
        "Donneur de licence et licencié",
        "Identifiez les entités, les représentants et la qualité au titre de laquelle le donneur de licence intervient.",
      ),
      documentField(
        "product",
        "Logiciel et version concédée",
        "Indiquez le produit, ses versions, modules, prérequis et documentation compris dans la licence.",
      ),
      documentField(
        "rights",
        "Usages et actes autorisés",
        "Décrivez la destination, les actes d’utilisation permis et les modalités concernant les installations, accès ou copies.",
      ),
      documentField(
        "extent",
        "Étendue de la licence",
        "Précisez les utilisateurs, entités, sites, environnements, territoire, durée et conditions d’exclusivité s’il y a lieu.",
      ),
      documentField(
        "thirdParty",
        "Composants et conditions de tiers",
        "Identifiez les composants et les conditions ou notices correspondantes fournies au licencié.",
        { required: false },
      ),
      documentField(
        "delivery",
        "Mise à disposition et activation",
        "Précisez la version disponible, le canal de remise, les clés ou accès à fournir, les contrôles d’activation et le contact technique.",
      ),
      documentField(
        "price",
        "Conditions financières de la licence",
        "Indiquez la contrepartie convenue, le mode de calcul, les unités de licence et les modalités de facturation.",
      ),
      documentField(
        "support",
        "Maintenance et assistance",
        "Précisez les services associés, la politique de versions et les modalités convenues de traitement des incidents, ou renvoyez au document correspondant.",
        { required: false },
      ),
      documentField(
        "warranties",
        "Garanties et responsabilité convenues",
        "Décrivez les engagements relatifs au fonctionnement et aux droits de tiers, ainsi que les limites convenues et vérifiées.",
        { required: false },
      ),
      documentField(
        "termination",
        "Fin de licence et opérations de sortie",
        "Indiquez les conditions de fin, le sort des installations et accès, la récupération des données du licencié et les justificatifs prévus.",
      ),
      documentField(
        "signatures",
        "Signatures du contrat de licence",
        "Noms, qualités et emplacements de date et de signature pour les parties.",
      ),
    ],
    sections: [
      documentSection(
        "Parties et logiciel",
        "{{Donneur de licence et licencié}}\nLe présent contrat porte sur le logiciel et la documentation identifiés ci-après.\n{{Logiciel et version concédée}}",
        "Vérifier les droits permettant au donneur de licence d’autoriser les usages prévus, y compris pour les composants de tiers.",
      ),
      documentSection(
        "Droit d’utilisation",
        "Le donneur de licence autorise le licencié à utiliser le logiciel pour les usages et selon les modalités suivants.\n{{Usages et actes autorisés}}\nCette autorisation s’exerce dans le périmètre défini ci-dessous.\n{{Étendue de la licence}}\n{{Composants et conditions de tiers}}",
        "Relire les restrictions au regard de la destination du logiciel et des droits de l’utilisateur. Vérifier la cohérence des conditions propres aux composants de tiers.",
      ),
      documentSection(
        "Mise à disposition et prix",
        "{{Mise à disposition et activation}}\nLes conditions financières applicables au droit d’utilisation sont les suivantes.\n{{Conditions financières de la licence}}",
        "Rapprocher l’unité facturée du périmètre de licence accordé.",
      ),
      documentSection(
        "Services et garanties",
        "{{Maintenance et assistance}}\n{{Garanties et responsabilité convenues}}",
        "Identifier les services fournis et les engagements effectivement assumés par chaque partie.",
      ),
      documentSection(
        "Fin du droit d’utilisation",
        "{{Fin de licence et opérations de sortie}}\n{{Signatures du contrat de licence}}",
        "Vérifier les conditions et le calendrier de récupération des données ainsi que les pouvoirs des signataires.",
      ),
    ],
  },
];
