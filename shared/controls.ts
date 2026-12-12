// Contextualized tracking plan. No control is attested by its presence here.
export const controls = [
  {
    id: "01",
    title: "Formation des exploitants",
    owner: "Cabinet",
    priority: "P1",
    nist: "PR.AT-02",
    action:
      "Former le titulaire et son suppléant à la restauration, à la rotation et à la confidentialité des journaux.",
    proof:
      "Chaque personne réalise une reprise fictive sans aide et signe le compte rendu.",
  },
  {
    id: "02",
    title: "Sensibilisation des utilisateurs",
    owner: "Cabinet",
    priority: "P1",
    nist: "PR.AT-01",
    action:
      "Former au partage des dossiers, aux liens clients et à la relecture des données envoyées à l’IA.",
    proof:
      "Un nouvel arrivant sait retirer une pièce, révoquer un partage et signaler un incident.",
  },
  {
    id: "03",
    title: "Prestataires et infogérance",
    owner: "Cabinet",
    priority: "P0",
    nist: "GV.SC-05",
    action:
      "Recenser hébergeur, infogérant, IA, SMTP et éditeur. Fixer accès limités, notification, réversibilité et suppression.",
    proof:
      "Fiche par fournisseur avec responsable, données accessibles, sous-traitants, délai de retrait et date de revue.",
  },
  {
    id: "04",
    title: "Cartographie des données et des flux",
    owner: "Partagé",
    priority: "P1",
    nist: "ID.AM-03 ID.AM-07",
    action:
      "Cartographier base, kit, caches, messagerie, exports, sauvegardes et destinations IA par niveau de sensibilité.",
    proof:
      "Schéma daté et validé par le cabinet, incluant la séparation du site public et de l’application.",
  },
  {
    id: "05",
    title: "Inventaire des comptes privilégiés",
    owner: "Partagé",
    priority: "P0",
    nist: "PR.AA-01",
    action:
      "Réunir les titulaires de droits cabinet, hébergement, CI et secours, avec justification et date de revue.",
    proof:
      "Chaque privilège a un titulaire, une finalité et une échéance. Aucun compte de service orphelin.",
  },
  {
    id: "06",
    title: "Arrivées, mobilités et départs",
    owner: "Partagé",
    priority: "P0",
    nist: "PR.AA-05",
    action:
      "Ajouter un bilan de départ incluant invitations, liens clients, agendas et documents partagés. Préserver les données de l’équipe.",
    proof:
      "Un départ de test retire les accès du cabinet, y compris les travaux ouverts. Les partages persistants sont explicitement revalidés.",
  },
  {
    id: "07",
    title: "Équipements autorisés sur le réseau",
    owner: "Exploitation",
    priority: "P1",
    nist: "PR.AA-03",
    action:
      "Conditionner l’accès interne à un appareil géré et séparer le Wi-Fi invité.",
    proof:
      "Seul un appareil conforme accède au réseau interne. La page publique reste indépendante.",
  },
  {
    id: "08",
    title: "Comptes nominatifs et administration",
    owner: "Partagé",
    priority: "P0",
    nist: "PR.AA-01 PR.AA-05",
    action:
      "Distinguer l’usage quotidien et l’administration. Redemander une preuve de présence avant délégation ou changement de fournisseur.",
    proof:
      "Un changement de rôle sensible exige une validation récente et laisse un événement attribuable.",
  },
  {
    id: "09",
    title: "Confidentialité et moindre privilège",
    owner: "Produit",
    priority: "P0",
    nist: "PR.AA-05",
    action:
      "Généraliser les tests de refus à la recherche, aux historiques, aux pièces, au portail et aux exports après changement de droits.",
    proof:
      "Deux cabinets fictifs, trois rôles et un dossier restreint. Seuls les résultats autorisés sont visibles, même après révocation.",
  },
  {
    id: "10",
    title: "Politique des mots de passe",
    owner: "Produit",
    priority: "P0",
    nist: "PR.AA-03",
    action:
      "Exiger 15 caractères en facteur unique. Comparer les nouveaux secrets à une liste locale de mots de passe compromis. Préserver les gestionnaires.",
    proof:
      "Inscription et réinitialisation suivent les mêmes règles. Les valeurs courantes sont refusées sans envoi du mot de passe à un tiers.",
  },
  {
    id: "11",
    title: "Protection des mots de passe stockés",
    owner: "Produit",
    priority: "P0",
    nist: "PR.DS-01",
    action:
      "Versionner le hachage des comptes. Évaluer Argon2id ou un profil scrypt recommandé, avec budget mémoire et limite de concurrence.",
    proof:
      "Un ancien compte se connecte puis passe au nouveau format. Les temps de réponse restent acceptables sous charge nominale.",
  },
  {
    id: "12",
    title: "Secrets initiaux et valeurs par défaut",
    owner: "Partagé",
    priority: "P1",
    nist: "PR.AA-01",
    action:
      "Organiser l’inventaire et le renouvellement des secrets d’installation, SMTP et Office. Vérifier aussi les équipements du cabinet.",
    proof:
      "Aucune valeur d’exemple active. Un renouvellement documenté préserve le service et invalide l’ancien secret.",
  },
  {
    id: "13",
    title: "Authentification forte",
    owner: "Produit",
    priority: "P0",
    nist: "PR.AA-03",
    action:
      "Rendre WebAuthn avec vérification de l’utilisateur obligatoire pour les administrateurs du cabinet. Prévoir un second authentificateur et un secours contrôlé.",
    proof:
      "Un administrateur ne se connecte pas avec le mot de passe seul. Le secours par courriel seul ne retire pas le second facteur.",
  },
  {
    id: "14",
    title: "Socle de sécurité des postes",
    owner: "Exploitation",
    priority: "P0",
    nist: "PR.PS-01",
    action:
      "Définir une base commune avec systèmes maintenus, verrouillage, protection du poste et disque chiffré.",
    proof:
      "Inventaire des postes autorisés, conformité datée et suivi des exceptions.",
  },
  {
    id: "15",
    title: "Supports amovibles",
    owner: "Exploitation",
    priority: "P1",
    nist: "PR.DS-01",
    action:
      "Autoriser des supports recensés et chiffrés. Séparer physiquement kits et archives et tracer les accès.",
    proof:
      "Un inventaire permet de retrouver les deux copies de secours sans placer leurs clés dans le registre.",
  },
  {
    id: "16",
    title: "Administration centralisée du parc",
    owner: "Exploitation",
    priority: "P1",
    nist: "PR.PS-01",
    action:
      "Appliquer les politiques de poste et de mobile avec un outil centralisé adapté au parc.",
    proof:
      "Un appareil nouvellement inscrit reçoit les règles prévues. Les écarts déclenchent une notification.",
  },
  {
    id: "17",
    title: "Pare-feu des postes",
    owner: "Exploitation",
    priority: "P1",
    nist: "PR.IR-01",
    action:
      "Implanter des règles minimales sur les postes et documenter les exceptions de développement.",
    proof:
      "Politique active sur les profils bureau, domicile et réseau public. Exceptions datées et limitées.",
  },
  {
    id: "18",
    title: "Confidentialité des transferts Internet",
    owner: "Partagé",
    priority: "P0",
    nist: "PR.DS-02",
    action:
      "Recenser les canaux utilisés pour pièces et sauvegardes. Refuser les transferts non protégés et gérer les certificats.",
    proof:
      "Un transfert intersite de test emploie le canal approuvé, avec destinataire vérifié et certificats valides.",
  },
  {
    id: "19",
    title: "Segmentation des services",
    owner: "Partagé",
    priority: "P0",
    nist: "PR.IR-01",
    action:
      "Séparer les flux du proxy, de l’API, de l’éditeur et des traitements documentaires. Limiter les communications aux besoins documentés.",
    proof:
      "Une matrice de flux approuvée conserve les rappels Word et interdit tout accès non requis aux données et secrets.",
  },
  {
    id: "20",
    title: "Wi-Fi professionnel et invités",
    owner: "Exploitation",
    priority: "P1",
    nist: "PR.IR-01",
    action:
      "Séparer les accès invités, les appareils personnels et les postes gérés. Réviser régulièrement les autorisations.",
    proof:
      "La configuration documentée distingue les usages et les appareils invités ne disposent pas des droits internes.",
  },
  {
    id: "21",
    title: "Protocoles protégés",
    owner: "Exploitation",
    priority: "P1",
    nist: "PR.DS-02",
    action:
      "Délimiter le réseau de confiance mono-hôte. Ajouter TLS authentifié pour les flux qui franchissent cette limite.",
    proof:
      "Inventaire des protocoles et preuve de validation des certificats pour chaque flux inter-hôtes.",
  },
  {
    id: "22",
    title: "Contrôle des accès sortants",
    owner: "Partagé",
    priority: "P0",
    nist: "PR.IR-01",
    action:
      "Établir des règles réseau de sortie par service. Précharger les modèles OCR, distinguer construction et exécution, limiter les destinations IA et SMTP.",
    proof:
      "Tests sur services simulés. Une destination non approuvée reste inaccessible et les fonctions autorisées restent disponibles.",
  },
  {
    id: "23",
    title: "Exposition des services publics",
    owner: "Partagé",
    priority: "P0",
    nist: "PR.IR-01",
    action:
      "Inventorier les parcours anonymes, restreindre les routes publiques au besoin et séparer le plan d’administration. Limiter le volume par bénéficiaire.",
    proof:
      "Un test valide les parcours client et Word autorisés et confirme la révocation des liens et la séparation des fonctions administratives.",
  },
  {
    id: "24",
    title: "Messagerie du cabinet",
    owner: "Exploitation",
    priority: "P0",
    nist: "PR.AA-03 PR.DS-02",
    action:
      "Protéger les boîtes par authentification forte, contrôler SPF, DKIM et DMARC, réviser les règles de transfert et les comptes de délégation.",
    proof:
      "Une boîte de test reçoit les notifications légitimes. Le cycle de perte du second facteur ne dépend pas du seul courriel.",
  },
  {
    id: "25",
    title: "Liaisons avec les partenaires",
    owner: "Partagé",
    priority: "P1",
    nist: "ID.AM-03 PR.DS-02",
    action:
      "Vérifier si des interconnexions dédiées existent. Pour chacune, décrire les flux, l’authentification, les responsables et la procédure de coupure.",
    proof:
      "Registre validé des liaisons et de leurs dates de revue, ou justification de non-applicabilité.",
  },
  {
    id: "26",
    title: "Accès aux locaux techniques",
    owner: "Exploitation",
    priority: "P1",
    nist: "PR.AA-06",
    action:
      "Documenter les habilitations, le contrôle des visiteurs et la garde des supports et des kits.",
    proof:
      "Justificatifs d’accès physique revus, y compris pour le site de secours.",
  },
  {
    id: "27",
    title: "Isolement des postes d’administration",
    owner: "Exploitation",
    priority: "P0",
    nist: "PR.IR-01",
    action:
      "Dédier un poste sans navigation générale aux opérations privilégiées. Préparer les artefacts vérifiés en amont et isoler la maintenance hors réseau.",
    proof:
      "Un opérateur peut vérifier un kit avec une image préchargée, sans accès Internet et sans secrets applicatifs superflus.",
  },
  {
    id: "28",
    title: "Réseau d’administration",
    owner: "Exploitation",
    priority: "P0",
    nist: "PR.IR-01",
    action:
      "Séparer l’administration système de la navigation du cabinet et des accès clients. Imposer une entrée dédiée et authentifiée.",
    proof:
      "Revue des chemins d’administration et preuve qu’ils restent limités aux opérateurs autorisés.",
  },
  {
    id: "29",
    title: "Privilèges locaux sur les postes",
    owner: "Exploitation",
    priority: "P1",
    nist: "PR.AA-05",
    action:
      "Retirer les privilèges permanents des postes métier. Contrôler séparément l’accès à Docker et aux supports de secours.",
    proof:
      "Liste nominative des droits locaux et des exceptions temporaires, validée par l’exploitant.",
  },
  {
    id: "30",
    title: "Protection physique en mobilité",
    owner: "Cabinet",
    priority: "P1",
    nist: "PR.AA-06",
    action:
      "Prévoir verrouillage, rangement, confidentialité à l’écran et procédure de perte du terminal.",
    proof:
      "Un collaborateur sait déclarer une perte et le cabinet sait suspendre les accès à distance.",
  },
  {
    id: "31",
    title: "Chiffrement des données emportées",
    owner: "Partagé",
    priority: "P0",
    nist: "PR.DS-01",
    action:
      "Vérifier le chiffrement des postes, des supports, des volumes Office et du swap. Isoler la clé de démarrage et le kit des copies de la base.",
    proof:
      "L’inventaire apporte la preuve du chiffrement des appareils et des instantanés. Une copie de données seule ne permet pas la reprise.",
  },
  {
    id: "32",
    title: "Connexions en déplacement",
    owner: "Exploitation",
    priority: "P1",
    nist: "PR.DS-02",
    action:
      "Définir l’accès distant autorisé depuis les appareils gérés et imposer un canal adapté aux opérations d’administration.",
    proof:
      "Parcours distant testé sur un terminal géré. Accès interne refusé à un appareil non conforme.",
  },
  {
    id: "33",
    title: "Politique des mobiles",
    owner: "Cabinet",
    priority: "P1",
    nist: "PR.PS-01",
    action:
      "Gérer le stockage local, les téléchargements, le partage interapplications et l’effacement à distance du profil professionnel.",
    proof:
      "Exercice de perte sur appareil fictif avec suppression des données professionnelles et vérification de la révocation.",
  },
  {
    id: "34",
    title: "Correctifs et versions livrées",
    owner: "Produit",
    priority: "P0",
    nist: "PR.PS-02 ID.RA-09",
    action:
      "Suivre aussi le système de base, SQLCipher et les images. Produire une nomenclature et une attestation liée au commit, puis vérifier avant diffusion.",
    proof:
      "Une livraison prouve sa provenance et sa version, inclut ses composants et respecte les délais de traitement définis selon le risque.",
  },
  {
    id: "35",
    title: "Fin de maintenance et dépendances",
    owner: "Partagé",
    priority: "P1",
    nist: "PR.PS-02",
    action:
      "Tenir un calendrier de support et prévoir la migration des archives avant le retrait d’une bibliothèque ou d’une suite cryptographique.",
    proof:
      "Restauration d’une archive de génération précédente sur la nouvelle version et essai de retour arrière sur un environnement distinct.",
  },
  {
    id: "36",
    title: "Traçabilité des événements sensibles",
    owner: "Partagé",
    priority: "P0",
    nist: "PR.PS-04 DE.AE-03",
    action:
      "Structurer les événements d’identité, droits, liens, exports, secours et restauration. Exporter hors hôte avec accès et durée limités.",
    proof:
      "Une élévation de rôle et une sauvegarde manquée déclenchent une alerte. Aucun contenu, secret, jeton ou lien complet n’est journalisé.",
  },
  {
    id: "37",
    title: "Continuité et sauvegarde",
    owner: "Partagé",
    priority: "P0",
    nist: "PR.DS-11 RC.RP-03 RC.RP-05",
    action:
      "Planifier les copies hors site et hors ligne. Tenir un registre des générations, séparer les kits et tester une reprise incluant configuration et documents.",
    proof:
      "Une restauration isolée respecte les objectifs du cabinet. Une archive obsolète est signalée et une copie altérée est refusée.",
  },
  {
    id: "38",
    title: "Audits et suivi des corrections",
    owner: "Partagé",
    priority: "P0",
    nist: "ID.IM-02 PR.PS-06",
    action:
      "Tester chaque artefact et tenir un registre des écarts. Prévoir la revue indépendante de la cryptographie et la vérification ASVS au passage en version stable de production.",
    proof:
      "Chaque écart possède un responsable et une preuve de correction ou une acceptation datée. Les vérifications critiques conditionnent la livraison.",
  },
  {
    id: "39",
    title: "Responsabilité de la sécurité",
    owner: "Cabinet",
    priority: "P0",
    nist: "GV.RR-02",
    action:
      "Nommer un responsable, un suppléant et le contact de chaque prestataire critique. Publier le canal interne d’alerte.",
    proof:
      "Un collaborateur et un prestataire joignent le bon interlocuteur lors d’un exercice.",
  },
  {
    id: "40",
    title: "Gestion des incidents",
    owner: "Partagé",
    priority: "P0",
    nist: "ID.IM-04 RS.MA-01 RS.MI-01 RC.RP-05",
    action:
      "Préparer des fiches de réponse pour perte de compte, lien client diffusé, kit exposé et service indisponible. Prévoir conservation de preuves et communication.",
    proof:
      "Exercice chronométré sur compte fictif. L’équipe identifie les dossiers concernés, suspend l’accès, conserve les traces et valide la reprise.",
  },
  {
    id: "41",
    title: "Analyse des risques métier",
    owner: "Cabinet",
    priority: "P0",
    nist: "GV.RM-01 ID.RA-05",
    action:
      "Évaluer confidentialité, disponibilité avant audience et intégrité des pièces avec la direction et les exploitants. Prioriser les scénarios les plus coûteux.",
    proof:
      "Registre de risques daté avec décision, responsable, échéance et acceptation explicite du risque restant.",
  },
  {
    id: "42",
    title: "Choix de produits et services qualifiés",
    owner: "Cabinet",
    priority: "P1",
    nist: "GV.SC-06",
    action:
      "En fonction du besoin, examiner les offres qualifiées par l’ANSSI et vérifier leur périmètre ainsi que leur validité. Justifier les autres choix.",
    proof:
      "Dossier de choix fournisseur actualisé. Aucune qualification de Peritumia n’est présumée.",
  },
];
