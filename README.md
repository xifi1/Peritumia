# Peritumia

Peritumia est un espace de travail IA pour les professionnels du droit français, publié en open source et conçu pour l’auto-hébergement. Aucun abonnement à Peritumia n’est prévu. Les coûts éventuels d’infrastructure et des services externes, notamment les API IA, restent à la charge de l’utilisateur.

**[Télécharger la bêta 5 et son empreinte SHA-256](https://github.com/xifi1/Peritumia/releases/tag/v0.1.0-beta.5)** pour essayer le nouvel accueil et les dossiers organisés par rubriques sur des données fictives. Choisissez `peritumia-0.1.0-beta.5-source.tar.gz` et suivez le fichier `LISEZ-MOI.txt` de l’archive. Si vous utilisez une version antérieure, sauvegardez votre installation avant la mise à niveau.

[Prendre en main la bêta 5](docs/beta5.md) · [Audit et mesures de navigation](docs/audit-ux-dossiers.md) · [Bêta 4](docs/beta4.md) · [Analyse du dossier](docs/analyse-dossier.md) · [Jurisprudence, visas et veilles](docs/veille-beta4.md) · [Espace client](docs/espace-client.md) · [Bêta 3](docs/beta3.md) · [Revue et négociation](docs/revue-beta3.md) · [Contentieux et pièces](docs/contentieux-beta3.md) · [Rédaction et suivi du temps](docs/atelier-beta3.md)

## Lancer

L’installation recommandée utilise **Docker et Docker Compose**, sans installer Node.js sur votre machine (macOS, Linux, ou Windows via WSL2). Prévoir 6 Go de RAM pour Docker et 15 Go d’espace libre.

Pour obtenir la dernière révision de `main` avec Git, récupérez les sources en laissant de côté le corpus juridique facultatif de 9,51 Go.

```sh
git clone --filter=blob:none --sparse --depth=1 https://github.com/xifi1/Peritumia.git
cd Peritumia
git sparse-checkout set --no-cone '/*' '!/legi/global/'
```

Pour une première installation, démarrez les deux services depuis le dossier extrait ou cloné.

```sh
./scripts/peritumia.sh init
./scripts/peritumia.sh up
```

Ouvrir **http://127.0.0.1:8090/app** et créer son compte. L’application et Euro-Office démarrent ensemble ; leurs données sont conservées dans des volumes privés. Les services sont accessibles uniquement depuis la machine locale. Aucun compte ni accès IA/Openlegi n’est préconfiguré.

Le [guide d’installation et d’exploitation](docs/installation.md) détaille les ports, la configuration initiale, les mises à jour, les sauvegardes et la restauration sur une installation neuve.

```sh
./scripts/peritumia.sh status
./scripts/peritumia.sh backup
./scripts/peritumia.sh stop
```

### Installation sur un serveur de cabinet

Le [guide serveur](docs/serveur-cabinet.md) permet d’utiliser vos propres domaines et votre service SMTP. Caddy gère HTTPS ; seuls ses ports 80/443 sont exposés. Le premier compte nécessite un code d’installation et une vérification d’adresse ; les autres comptes rejoignent le cabinet sur invitation. La récupération par e-mail utilise un lien temporaire et ferme les anciennes sessions.

```sh
./scripts/peritumia-server.sh init
# Renseignez vos domaines et SMTP dans le fichier privé .env.server.
./scripts/peritumia-server.sh check
./scripts/peritumia-server.sh up
```

### Développement avec Node sur l’hôte

Node.js 24 ou supérieur (SQLite natif requis), Docker et Docker Compose :

```sh
npm ci
npm run office:setup
npm run dev
```

Ouvrir **http://127.0.0.1:5173/app**. L’API de développement écoute sur `127.0.0.1:3001`. Ce mode utilise `.data/` et l’ancien Compose Euro-Office séparé ; ses données ne sont pas importées automatiquement dans la nouvelle installation Docker.

Pour exécuter la version compilée hors Docker : `npm run build`, puis `npm start` et ouvrir `http://127.0.0.1:3001`.

## Landing page

La page `/` présente le projet open source à installer dans son propre environnement, les usages, les fournisseurs IA et les conditions du pilote. Son action principale mène aux prérequis et aux étapes d’installation locale et donne accès au dépôt public ainsi qu’à son guide. L’espace de travail reste accessible à `/app`, y compris après rechargement. La landing page ne charge aucune donnée de dossier et n’appelle pas l’API. Elle comprend un menu mobile, des onglets accessibles au clavier, une FAQ et les thèmes clair/sombre selon les préférences du système.

Les captures du produit sont générées avec `node scripts/capture-landing.mjs` lorsque le serveur de développement est lancé. Ce script intercepte toutes les requêtes API et utilise un espace vide, sans lire ni publier les données locales. Les références visuelles et la provenance des assets sont décrites dans `docs/design/landing.md`.

Le footer comporte les liens vers `/mentions-legales`, `/confidentialite` et `/licence`, avec un retour au site et une navigation entre les pages. `LICENSE` contient le texte AGPLv3 intégral ; `NOTICE` précise le choix **AGPL-3.0-only** pour le code original et le copyright Mert Ozgur, 2026. La page licence affiche ces informations et le même texte intégral. Elle est aussi accessible depuis la navigation de l’application. Les composants tiers conservent leurs notices, notamment celles du script d’intégration bureautique. Les informations de confidentialité et les critères de conservation sont suivis dans [la préparation légale](docs/legal/publication.md).

Le [guide de licence et de diffusion](docs/legal/licensing.md) décrit le périmètre du changement, les obligations de sources et les réserves concernant les images précompilées. Le passage à l’AGPL ne rend pas automatiquement le dépôt public et ne révoque pas les droits accordés sur les versions antérieures sous ISC.

## Site public sur Vercel

Le projet Vercel `peritumia` publie uniquement la présentation et les instructions d’installation. `vercel.json` sélectionne `npm run build:site` et le répertoire `dist-site`. Cette compilation exclut l’espace connecté et remplace les liens de connexion par un accès à l’installation. Les anciennes URL `/app` et `/app/...` redirigent temporairement vers `/#installation`. Les routes `/api/*` ne sont pas déployées et renvoient 404.

Le domaine canonique est `https://peritumia.fr`. Les domaines `www.peritumia.fr`, `peritumia.eu`, `www.peritumia.eu` et `peritumia.vercel.app` redirigent vers le même chemin sur ce domaine. La compilation génère le contenu HTML, le titre, la description et l’URL canonique de chaque page à partir du catalogue de routes de `src/PublicPages.tsx`. Le sitemap est annoncé dans `robots.txt`. Après publication, son adresse à soumettre dans la propriété `peritumia.fr` de Google Search Console est `https://peritumia.fr/sitemap.xml`.

Vercel fournit la configuration de Web Analytics à Vite pendant la compilation. Les clés IA, les accès à Openlegi et à Judilibre ainsi que les données de cabinet restent dans l’installation de l’utilisateur.

Le workflow **Deploy public site** publie le commit de `main` après le succès de **CI**. Après les tests du site, `node scripts/stage-vercel-site.mjs <répertoire-vide>` y copie les sources publiques, les images publiées, les manifestes npm et la notice des dépendances générée par `npm run licenses:notices`. Vercel CLI envoie ce répertoire à Vercel, où Vite compile le site avec la configuration du nouveau déploiement. Le workflow vérifie les routes, les redirections et les ressources servies, puis attribue les domaines de production si le commit est toujours le dernier de `main`. Les déploiements Git directs sont désactivés dans `vercel.json`.

Le jeton de déploiement `VERCEL_TOKEN` doit être ajouté directement aux secrets de l’environnement GitHub **Production**. Le workflow limite les publications à `main`. Les identifiants non secrets du projet et de l’équipe sont définis dans le workflow. Le jeton est transmis par variable d’environnement uniquement aux étapes qui communiquent avec Vercel. Il n’est nécessaire ni à la compilation ni à l’application. Après ajout ou renouvellement du secret, relancer **Deploy public site** depuis l’onglet Actions sur `main` ; le déclenchement manuel reconstruit et teste le site avant publication.

Vercel Web Analytics mesure les visites du site public **après consentement**. Accepter et refuser sont aussi accessibles ; le choix expire après 180 jours et peut être retiré via « Choix de mesure d’audience » dans le footer. Le module et le script sont chargés après accord, uniquement dans le build `public-site`. Les installations locales, y compris `/app`, ne chargent pas Analytics. Les URL sont limitées aux pages publiques, sans paramètres ni fragments ; aucun événement métier n’est configuré. Les flux et limites sont décrits dans [docs/privacy.md](docs/privacy.md).

Les commandes `npm run dev` et `npm run build` restent celles de l’application complète locale, avec `/app` et son API. Pour prévisualiser uniquement le site public :

```sh
npm run build:site
npx vite preview --mode public-site --outDir dist-site --host 127.0.0.1 --port 5176
npm run test:site
```

La prévisualisation Vite permet de vérifier le HTML public et le sitemap. Après déploiement, `SITE_TEST_URL=https://peritumia.fr npm run test:site` vérifie aussi les redirections Vercel des anciennes routes de l’application, leur rechargement et l’absence d’API et de fichiers privés.

## Essayer

À la première ouverture de chaque espace, l’assistant **Vos premiers pas** guide le choix individuel/cabinet, les connexions IA et Openlegi, la vérification d’Euro-Office et la création d’une trame sans IA. La progression est conservée par utilisateur et espace. Il peut être différé ou rouvert depuis les paramètres : [guide des premiers pas](docs/premiers-pas.md).

1. Créer un compte à `/app` (individuel ou cabinet). Dans **Paramètres → Données & Openlegi**, ajouter sa propre connexion MCP (URL et token, ou fichier JSON), puis **Tester et enregistrer**. Dans **Sources juridiques**, lancer une recherche avec l’accès de cet espace. Aucune clé IA n’est nécessaire.
2. Dans **Paramètres → Connexions IA**, choisir OpenAI, Anthropic, Mistral, Ollama ou Open WebUI ; configurer la connexion de votre espace personnel ou du cabinet ([guide IA](docs/connexions-ia.md)) ; utiliser **Tester et lister les modèles**, puis sélectionner un modèle de texte compatible avec les appels d’outils.
3. Ouvrir **Modèles juridiques**, choisir un modèle, renseigner la fiche et sélectionner les pièces. Les six outils libres restent disponibles.
4. Choisir un premier projet direct ou un plan à valider, puis **Préparer avec l’IA** et envoyer la demande depuis l’assistant. En mode guidé, utiliser le bouton de validation après la proposition du plan. **Créer une trame Word** ouvre une structure à compléter sans consommer d’API IA.
5. Ouvrir une réponse dans l’éditeur Euro-Office, modifier, **Enregistrer**, exporter en `.docx` ou en PDF.

## Fonctionnel dans cette version

Depuis **Tout l’espace** ou Ctrl K / ⌘ K, recherchez les pièces, contacts de dossiers, messages, décisions et travaux accessibles. Dans **Mes dossiers**, choisissez **Nouveau dossier → Préremplir depuis un document** ou **Classer un message**. L’échéancier propose un export iCalendar et, sur serveur HTTPS, un abonnement en lecture seule aux dates attribuées.

Dans un dossier, **Analyse** rassemble synthèse, graphe des faits, contradictions, contre-arguments et préparation des objections adverses. Les nouveaux [tableaux Judilibre, contrôles par version et veilles](docs/veille-beta4.md) complètent ces parcours. Dans le suivi client, [partagez des versions précises et recueillez les instructions](docs/espace-client.md) à l’aide d’un lien expirant et d’un code séparé.

- Six parcours : recherche, analyse/comparaison contractuelle, rédaction de contrats, actes de procédure, réponse aux conclusions, synthèse de dossier.
- 45 modèles en contentieux, contrats et conseil. Les conversations conservées reprennent la fiche, les pièces sélectionnées et l’étape du plan. La préparation temporaire reste en mémoire.
- Comparaison avec versions A (référence) et B explicitement choisies. Consignes de matrices de risques et tableaux d’écarts, conservés comme tableaux Word lors de l’ouverture dans Euro-Office. La comparaison IA ne constitue pas un diff exhaustif.
- Dossiers, pièces extraites, conversations conservées et documents dans une base SQLite locale. Les travaux du dossier se recherchent par titre/type et se filtrent entre documents et analyses/recherches.
- Citations de pièces au format `[nom du fichier, p. 2]` cliquables vers la page ou le bloc extrait. Les réponses nouvelles conservent les identifiants des pièces ; les références inconnues, ambiguës ou supprimées sont signalées. Les liens localisent le texte, sans certifier l’interprétation du modèle.
- Historique des documents accessible dans la barre de l’éditeur : aperçu du texte, téléchargement Word d’une version et restauration avec confirmation. Une restauration crée une nouvelle version, conserve les précédentes et garde le dossier actuel. Les versions Word enregistrées préservent le DOCX natif. Les documents antérieurs à cette fonctionnalité commencent leur historique au prochain enregistrement, avec archivage de l’état précédent. Les modifications non enregistrées ne sont pas des versions.
- Connexion au MCP Openlegi, saisie ou importée en JSON, chiffrée par espace et révocable depuis les paramètres. Streamable HTTP avec repli SSE ; recherche directe et appels d’outils par l’IA. Sources Légifrance consultables, étapes de recherche visibles et limite de six cycles d’outils par demande.
- OpenAI propose la **clé API** facturée à l’usage et, en installation locale, le **compte ChatGPT (OAuth)** qui utilise le forfait ou les crédits du membre connecté. Les deux modes peuvent être configurés simultanément. [Connecter OpenAI](docs/connexions-ia.md#openai)
- Adaptateurs OpenAI Responses (`store: false`), Anthropic Messages, Mistral, Ollama et Open WebUI via Chat Completions. Ollama local peut fonctionner sans clé ; les serveurs personnalisés ont une URL configurable. Erreurs et réponses interrompues signalées.
- Comptes individuels et cabinets, invitations par lien, rôles administrateur/éditeur/lecteur. Les clés IA, les jetons ChatGPT et les identifiants Openlegi sont chiffrés côté serveur. Le navigateur conserve les préférences de fournisseur, de mode et de modèle.
- Sessions temporaires : pas de sauvegarde de la conversation ni des nouveaux imports. L’éditeur peut explicitement enregistrer un document issu d’une session temporaire.
- Import PDF, DOCX, TXT, Markdown. Extraction des PDF page par page ; OCR local français/anglais des pages sans texte. 20 Mo et 150 pages maximum par fichier, import séquentiel.
- Dans un document Word, ouvrir **Clausier**. Un rédacteur peut reprendre une sélection ou adapter l’un des dix exemples de prestation de services, saisir une note d’usage et remplacer les données du dossier par des champs comme `{{Délai}}`. Un administrateur publie la variante depuis **Brouillons**. Les publications et leurs révisions sont propres à chaque espace.
- Dans **Publications**, rechercher une formulation, filtrer par famille, contrat ou partie représentée et compléter les champs avant l’insertion. **Dans ce document** permet de comparer une clause insérée avec sa dernière publication et de choisir son remplacement. Enregistrer le document pour conserver le texte et sa référence dans le DOCX.
- Éditeur Euro-Office intégré en français : mise en page Word, tableaux, commentaires, suivi des modifications, export DOCX/PDF. Assistant sur une sélection ou le document, avec insertion explicite à la fin. Les anciens brouillons HTML sont convertis à l’ouverture ; les fichiers DOCX sont ensuite conservés dans leur format natif.
- Interface adaptée aux ordinateurs et mobiles, polices hébergées localement.

### Retrouver un dossier et reprendre le travail

Depuis l’accueil, ouvrez un dossier récent ou choisissez **Mes dossiers**. La recherche combine plusieurs mots du titre, du client, de la référence, de la matière, du tribunal ou du numéro de RG. Pour retrouver un dossier archivé, choisissez **Clos**.

À l’ouverture, la **Vue d’ensemble** réunit les échéances, les justificatifs attendus, les pièces et les travaux récents. Sélectionnez une ligne pour l’ouvrir ou un titre pour consulter la rubrique complète. Sur téléphone, **Aperçu** ramène à cette vue.

Pour préparer une demande, saisissez votre question dans le dossier. Toutes les pièces sont présélectionnées. Cliquez sur le trombone pour modifier la sélection, puis sur **Ouvrir l’assistant**. Vous pourrez encore relire votre question et vérifier les pièces avant l’envoi.

Sur grand écran, le bouton à gauche du fil d’Ariane réduit ou déploie le menu. Lorsqu’une échéance approche, cliquez sur la cloche puis sur le rappel pour ouvrir l’échéance dans son dossier.

**Rubriques** donne accès à tous les outils. Saisissez par exemple « veille » pour retrouver les références juridiques. Lorsqu’il reste un seul résultat, appuyez sur Entrée. La roue dentée ouvre **Gestion du dossier** pour les coordonnées, la confidentialité, les procédures et la clôture. Les saisies locales dans les rubriques restent disponibles pendant la navigation dans le même dossier. Enregistrez avant de le quitter ou de recharger la page.

### Traiter les actions du jour

Sur **Vue d’ensemble → À traiter**, les rédacteurs et administrateurs trouvent leurs échéances et visas, ainsi que les pièces déposées dans les dossiers qu’ils peuvent modifier. Les échéances en retard ou du jour apparaissent en premier. La liste montre les cinq premières actions et permet de les afficher toutes.

Cliquez sur une ligne pour ouvrir la version Word soumise au visa, examiner le fichier reçu ou consulter l’échéance et sa source. La ligne disparaît après la décision, y compris si vous demandez une correction ou une nouvelle copie. Les dépôts antérieurs à l’enregistrement des dates de réception apparaissent sans date.

### Préparer les pièces d’un dossier

Dans **Mes dossiers**, ouvrez le dossier puis **Importer des pièces**. Chaque pièce conservée dans ce dossier reçoit un numéro stable. Les anciennes pièces sont numérotées dans leur ordre d’import. Le bouton **Modifier la pièce** permet de saisir son libellé et sa date. Le nom de fichier et les liens des citations historiques sont conservés.

Le champ **Rechercher dans les pièces** retrouve un libellé, un numéro ou une expression dans le texte extrait. Un résultat ouvre la page du PDF ou le bloc Word, TXT ou Markdown correspondant. **Exporter le bordereau Word** produit la liste du dossier dans l’ordre des numéros, avec les dates renseignées et les noms de fichier. Un lecteur peut consulter les pièces partagées et télécharger ce bordereau.

Pour une facture ou un acte dont certains passages sont scannés, choisissez **Vérifier un PDF**. Sélectionnez une page, comparez son image au texte extrait et utilisez **Relancer l’OCR sur cette page** si nécessaire. **Importer le PDF** applique ces choix. **Annuler** ferme l’aperçu sans créer de pièce. L’image de la page sert à la vérification pendant l’import. Peritumia conserve ensuite le texte et les métadonnées.

Le serveur traite un document à la fois et accepte trois traitements en attente. Au-delà de deux minutes, attente comprise, vous pouvez réessayer avec un document plus court. Pour les PDF numérisés, la limite de rendu est de 22 millions de pixels par page et de 160 millions par document. L’extraction est limitée à deux millions de caractères.

Les fichiers DOCX et les archives e-Barreau doivent utiliser un ZIP classique en un seul volume, avec des noms d’entrée uniques. La taille totale décompressée est limitée à 40 Mio pour un DOCX et à 48 Mio pour une archive e-Barreau.

### Chronologie et passation

Dans une pièce du dossier, sélectionner quelques mots du texte extrait puis **Ajouter à la chronologie**. Renseigner la date si elle est connue et qualifier le fait. Le lien du fait rouvre le passage surligné, même après un changement de libellé de la pièce. On peut aussi consigner un fait sans pièce et lui rattacher un passage plus tard.

**À vérifier** regroupe les questions, réserves et justificatifs manquants du dossier. Depuis l’historique Word, **Ajouter une réserve sur cette version** conserve un lien vers la version relue. Les membres autorisés peuvent consulter les points de passation, et les rédacteurs les traiter ou les rouvrir. Une pièce supprimée laisse son extrait dans la note avec une indication de source indisponible. [Essai sur dossier fictif](docs/essai-passation.md)

### Répondre aux conclusions et suivre l’exécution d’une décision

Dans le dossier, sous **Rubriques → Conclusions adverses**, ouvrez un jeu de conclusions à partir de la pièce importée. Ajoutez un point par prétention ou moyen, sélectionnez son passage, puis renseignez la réponse, sa pièce d’appui et son état. Lors d’un nouveau jeu, les réponses précédentes sont reprises pour vérification. Rattachez chaque point conservé à son passage dans les nouvelles écritures. Les filtres **Arguments nouveaux** et **Points sans réponse** isolent les ajouts et les lignes encore vides. Vous pouvez aussi revenir au jeu précédent.

Dans **Exécution des décisions**, sélectionnez le passage du dispositif et confirmez le débiteur, le bénéficiaire et la nature de chaque obligation. Pour une somme d’argent, enregistrez les versements pour actualiser le solde. Pour une obligation de faire, consignez les démarches puis son exécution. Chaque opération peut être reliée à sa pièce justificative.

### Premier contact et choix de stratégie

Dans **Mes dossiers → Premiers contacts et conflits**, enregistrez une consultation même si elle ne donne lieu à aucun mandat. Indiquez les parties, leurs rôles et les autres noms utilisés. **Nouveau dossier** rapproche les noms saisis des contacts antérieurs et des parties aux dossiers de l’espace. Un avocat peut consigner un homonyme ou une décision motivée. Lorsqu’un rapprochement concerne un dossier privé d’un confrère, son détenteur traite la demande de vérification. Il peut répondre sans communiquer le dossier.

Dans un dossier, **Premier rendez-vous → Comparer les options** permet de saisir l’objectif du client, de choisir les voies pertinentes et de renseigner les coûts et les délais estimés par l’avocat. Enregistrez l’option retenue, ou laissez le choix en réflexion, puis indiquez la prochaine démarche. **Télécharger la fiche client (PDF)** produit une page prête à remettre au client.

### Remettre un dossier ou préparer les pièces pour Télérecours

Dans **Remises et dépôts → Préparer la remise**, choisissez le client ou le confrère successeur, la date et les fichiers à communiquer. Indiquez les originaux papier remis. Lorsqu’une pièce importée dispose d’une empreinte mais que son fichier manque, rattachez l’original depuis la sélection. Peritumia vérifie son empreinte. Les originaux des échanges e-Barreau sont disponibles dans leur dossier. Une remise enregistrée conserve la sélection et son inventaire Word. Son historique permet de télécharger le même lot et de rattacher l’accusé de réception.

**Préparer un dépôt Télérecours** permet de sélectionner et numéroter les copies, de vérifier leurs noms, leur format et leur taille, puis de télécharger un ZIP avec l’inventaire. Décompressez-le pour déposer les fichiers depuis votre compte Télérecours. [Consignes de Télérecours sur les pièces](https://www.telerecours.fr/faq/verser-des-pieces/)

### Contrôler le contenu envoyé au fournisseur IA

L’assistant et le volet de rédaction ouvrent un aperçu avant l’envoi. Relisez la demande, l’historique, les passages du document en cours et les extraits retenus. Vous pouvez retirer un passage ou remplacer un nom à travers les différentes sections. Vérifiez le contenu final, puis confirmez. Si vous masquez ou modifiez le contenu, les recherches complémentaires sont désactivées pour cet envoi. Après réception, vous pouvez rétablir les noms dans le projet de courrier.

### Suivre une mission d’aide juridictionnelle

Dans le dossier, **Aide juridictionnelle → Ajouter une mission** conserve la référence de la décision, l’état de l’attestation de fin de mission, la correction demandée, la transmission à la CARPA et le paiement. Pour préparer une relance, renseignez son destinataire et sa date. Dans **Mes dossiers → Aide juridictionnelle**, la vue transversale rassemble les relances en retard et celles prévues d’ici dimanche dans les dossiers accessibles. **Toutes les missions** inclut les paiements reçus.

### Préparer un dossier de plaidoirie

Dans le dossier, sous **Rubriques → Dossier de plaidoirie → Préparer l’audience**, indiquez la juridiction, le numéro de RG et la toque si nécessaire. Choisissez une version des écritures et relisez son Word avant de la confirmer. Un visa en attente ou des corrections demandées bloquent cette version. Un membre en lecture seule peut exporter une version visée.

Cochez les pièces communiquées. Rattachez les originaux manquants ou retirez les pièces que vous ne communiquez pas. L’archive réunit la page de garde PDF, le Word de la version retenue et le bordereau avec les pièces classées par numéro. Pour des PDF ordinaires et dans la limite de 24 Mo, vous pouvez réunir le bordereau et les pièces dans un PDF imprimable. Les formulaires PDF et les signatures se conservent dans l’option en fichiers séparés.

Dans **Dossier de plaidoirie → Retour d’audience**, saisissez les échanges, le résultat et les démarches à effectuer. En cas de renvoi, choisissez le responsable et le rappel, puis confirmez la date. **Créer le compte rendu Word** enregistre le projet dans les travaux du dossier et inscrit le renvoi confirmé dans l’échéancier. L’échéance rouvre la version Word d’origine. Relisez le document et complétez les rubriques signalées avant transmission au client.

### Clôturer ou rouvrir un dossier

Ouvrez **Gestion du dossier → Clôturer le dossier** pour vérifier les échéances, les justificatifs demandés au client ou signalés lors de la passation et les accusés de remise. Désignez un responsable pour chaque point en attente, puis confirmez. La clôture conserve les travaux, les actions à traiter et les rappels. Le bilan garde la trace des affectations et les échéances passent aux responsables choisis.

Dans **Mes dossiers → Clos**, recherchez le dossier par référence, titre, client ou matière. **Gestion du dossier → Rouvrir le dossier** donne accès au bilan et à son historique avant confirmation. Le dossier rejoint alors les dossiers actifs. Un lecteur peut consulter le bilan sur un dossier partagé.

### Suivre les contrats signés

Dans le dossier, sous **Rubriques → Contrats signés**, joignez le PDF signé, indiquez la page et le texte de la clause, la date limite de préavis, la date de reconduction et le responsable. Depuis la liste des dossiers, **Contrats signés** rassemble les décisions et les notifications à traiter. Une fois la notification envoyée, renseignez sa date et joignez le justificatif PDF. Le dossier conserve la clause, les dates et les octets du justificatif associés à cette notification.

### Remettre une copie expurgée d’une pièce PDF

Dans **Préparer la remise**, renseignez le destinataire, puis choisissez **Préparer une copie expurgée** sur une pièce PDF dont l’original est disponible. Délimitez les mentions à retirer, générez le PDF et vérifiez-le avant de sélectionner **Utiliser cette copie relue**. Les pages sont reconstruites en images sur l’installation du cabinet. La remise utilise les octets du PDF vérifié et conserve l’original dans le dossier.

### Suivre les pièces attendues et informer le client

Dans le créateur de modèles, renseignez **Pièces attendues du modèle** avant de publier la révision. Dans le dossier, sous **Suivi client**, reprenez cette liste ou ajoutez un justificatif à la main. Indiquez qui doit le fournir, marquez-le comme reçu à son arrivée et rattachez le fichier du dossier. Réappliquer la liste conserve l’état des pièces déjà suivies.

**Préparer une relance** reprend les éléments encore attendus de la personne choisie. **Préparer un point d’étape client** permet de choisir les faits à communiquer, d’indiquer les démarches accomplies, de reprendre une échéance confirmée et de préciser l’action attendue. Relisez le texte, puis copiez le courriel ou téléchargez le Word. Un modèle Word publié dans l’espace actif peut fournir l’en-tête et le pied de page. Les notes de passation restent internes.

Dans l’aperçu d’une **relance**, créez un lien de dépôt pour les justificatifs sélectionnés et choisissez sa durée. Transmettez le lien au destinataire. Il peut déposer un fichier par demande depuis son téléphone. Dans **Suivi client → Dépôts clients**, vérifiez chaque fichier, acceptez-le au dossier ou indiquez la correction à apporter. Une pièce acceptée rejoint le bordereau avec son original. Vous pouvez révoquer le lien. Pour un client à distance, utilisez l’adresse HTTPS de l’installation du cabinet.

Dans **Paramètres → Compte & équipe → Notice de confidentialité des dépôts**, un administrateur peut publier le nom du cabinet, le contact à joindre, la durée ou les critères de conservation et un lien facultatif vers la notice complète. L’aperçu montre ce que verra le client avant de choisir son fichier. Une modification publiée s’applique aussi aux liens déjà envoyés qui sont encore valides. Le cabinet organise la conservation et la suppression de ses fichiers selon la durée qu’il communique au client.

### Classer un courriel ou un échange e-Barreau et contrôler les références d’un acte

Dans les pièces du dossier, déposez un fichier **.eml** dans la section **Courriels et messages e-Barreau**, ou choisissez **Importer un courriel .eml**. Vérifiez l’objet, les correspondants et l’aperçu en texte, puis choisissez les pièces jointes à numéroter. Le fichier .eml complet et les pièces jointes restent téléchargeables. Deux courriels distincts qui transmettent le même justificatif partagent son numéro dans le dossier. Un nouvel import du même courriel permet de sélectionner d’autres pièces. L’import accepte des messages de 20 Mo au maximum et s’effectue sur l’installation du cabinet.

Pour un échange e-Barreau, importez le **ZIP e-Barreau** téléchargé depuis la messagerie. Examinez son contenu et cochez les pièces jointes à inscrire au bordereau. Peritumia conserve dans le dossier le PDF du message et ses fichiers originaux, y compris les pièces jointes non cochées. Une nouvelle importation reconnaît les fichiers identiques. Pour les anciens imports sans empreinte, l’outil signale une correspondance possible par nom et taille. Si vous avez classé un échange par erreur, retirez-le depuis sa fiche. Les pièces numérotées restent au bordereau. Les fichiers originaux encore référencés par un autre échange restent disponibles.

Dans **Modifier la pièce**, indiquez son numéro adverse si elle appartient à l’autre partie. Dans un acte rattaché au dossier, **Vérifier les pièces citées** compare les mentions numérotées avec le bordereau correspondant. « Pièce n° 4 » désigne une pièce du cabinet et « pièce adverse n° 4 » une pièce de l’adversaire. À l’export Word, un renvoi absent ou ambigu ouvre le passage à relire.

### Suivre une échéance ou préparer un relevé d’honoraires

Depuis la pièce, choisissez **Fixer une échéance depuis cette pièce**, confirmez la date, désignez le responsable et programmez son rappel. **Mes dossiers → Échéancier** rassemble les dates des dossiers accessibles. Le responsable voit son rappel dans l’application à partir du jour choisi et jusqu’au traitement de l’échéance.

Dans **Honoraires du dossier**, renseignez la mission, la référence de la convention et les conditions convenues. Ajoutez les diligences, les provisions reçues et les travaux supplémentaires proposés. Quand le client donne son accord, passez la ligne en **Travail supplémentaire accepté** et indiquez la référence de l’accord. **Exporter le relevé Word** produit une annexe à remettre au client avec sa facture.

### Relire un document

Dans **Mes documents**, ouvrez **Historique** sur la carte du document ou depuis la barre d’outils de l’éditeur. Sélectionnez la version à examiner, puis une **Version de référence**. Les passages avant et après apparaissent dans le sens indiqué. Cette comparaison porte sur le texte des paragraphes. La mise en page reste consultable dans le fichier Word de chaque version.

**Consigner une relecture** associe à la version choisie une référence, la date retenue pour le dossier et la conclusion du relecteur. Pour un identifiant LEGI cité, Peritumia conserve le texte de la version de l’article, sa note et la date d’export du corpus local. Le relecteur peut préciser la date de son contrôle sur la source officielle ou saisir une autre référence avec son lien. L’application enregistre l’auteur et l’heure de la relecture. Le lecteur d’un dossier partagé peut consulter les relectures et comparer ses versions.

Dans un document d’un dossier partagé du cabinet, **Historique → Visa de la version** permet de soumettre la version sélectionnée à un autre rédacteur ou administrateur. Le relecteur la retrouve dans **Mes documents → Mes visas à traiter**, puis valide le bon à envoyer ou précise les corrections demandées. Chaque enregistrement qui crée une nouvelle version la place à son tour dans l’état **À relire**. Le visa précédent reste consultable sur le fichier approuvé.

Depuis l’historique Word, ouvrez le **tableau de négociation** pour consigner la demande reçue, les instructions du client et la contre-proposition sur une clause. Vous pouvez partir d’une différence entre deux versions, suivre les points ouverts et choisir lesquels exporter. Le Word destiné à l’autre partie reprend l’intitulé de la clause, la demande reçue et la réponse proposée.

Dans l’éditeur ou depuis l’historique, choisissez **Contrôler la cohérence de l’acte** pour repérer les renvois à des articles et annexes numérotés et les champs à compléter. Si des annexes sont jointes séparément, sélectionnez leurs fichiers pour tenir compte de leurs numéros. Dans l’éditeur, cliquez sur le signalement pour atteindre le passage. Dans une version archivée, le passage s’ouvre en lecture.

### Utiliser les modèles de documents

Dans **Modèles juridiques**, choisissez une catégorie ou recherchez le titre d’un modèle.

| Catégorie | Usage | Modèles disponibles |
| --- | --- | --- |
| Contentieux | Préparer les écritures et les preuves | Projet d’assignation, conclusions en défense, réponse aux conclusions, demande de communication de pièces, dire à expert, note d’analyse d’un rapport d’expertise |
| Contentieux | Préparer une audience et donner suite à la décision | Demande de renvoi d’audience, note de plaidoirie, compte rendu d’audience, demande de copie d’une décision, lettre de transmission d’une décision au client, lettre d’instructions au commissaire de justice |
| Contentieux | Engager une démarche auprès d’un tiers | Mise en demeure, lettre de saisine d’un médiateur, recours gracieux contre une décision administrative, déclaration de créance |
| Contrats | Négocier et conclure | Lettre d’intention de négocier, accord de confidentialité, contrat de prestation de services, contrat de sous-traitance de prestations, contrat de licence de logiciel, bon de commande |
| Contrats | Suivre les prestations et leur terme | Annexe de niveaux de service, avenant au contrat, procès-verbal de recette, plan de réversibilité, notification de non-renouvellement d’un contrat |
| Contrats | Analyser ou résoudre un différend | Analyse des risques contractuels, comparaison de deux contrats, accord d’échelonnement de paiement, protocole d’accord transactionnel |
| Conseil | Accompagner un client | Lettre de mission, mandat spécial de représentation, compte rendu de rendez-vous client, lettre de fin de mission, note juridique, synthèse chronologique de dossier |
| Conseil | Organiser la vie d’une société | Convocation à une assemblée générale de société, procès-verbal d’assemblée générale de société, délégation de signature, note d’audit préalable à une acquisition |
| Conseil | Données personnelles, assurance et locaux | Demande d’accès aux données personnelles, réponse à une demande d’accès aux données personnelles, lettre de réclamation à un assureur, état des lieux de locaux professionnels |

Pour remplir une trame Word, renseignez les champs obligatoires, puis choisissez **Créer une trame Word**. Vos réponses alimentent directement les rubriques du document. Les consignes de rédaction sont accessibles dans **Consulter le plan du modèle**. Les champs facultatifs laissés vides apparaissent dans le document sous la forme **[À COMPLÉTER]**. Pour personnaliser une trame réutilisable, ouvrez **Gérer mes modèles** ou **Gérer les modèles du cabinet**, puis choisissez-la comme point de départ.

### Créer un modèle de rédaction

Dans votre espace individuel, ouvrez **Modèles juridiques → Créer un modèle**. En cabinet, un administrateur peut suivre le même parcours pour publier un modèle à destination de l’équipe. Donnez un nom au modèle, choisissez sa catégorie et précisez son usage et le livrable attendu. Ajoutez les champs à renseigner, organisez les rubriques du document et indiquez les pièces attendues si le dossier en nécessite.

Par exemple, pour une lettre de mission, créez un champ **Nom du client**. Dans le texte d’une rubrique, écrivez « À l’attention de », puis utilisez **Insérer le champ** pour ajouter le nom à cet endroit. Dans **Aperçu du modèle**, essayez une valeur fictive pour vérifier le rendu avant de publier.

Le modèle publié apparaît dans **Modèles juridiques** de l’espace où vous l’avez créé. Les modèles de votre espace individuel restent privés, même si vous êtes aussi membre d’un cabinet. Remplissez la fiche et choisissez **Créer une trame Word** pour obtenir le texte personnalisé sans IA. Pour adapter une trame existante ou réviser une publication, ouvrez **Gérer mes modèles** en individuel ou **Gérer les modèles du cabinet** en cabinet. Chaque travail conserve la version avec laquelle il a commencé.

### Importer votre papier à en-tête

Dans **Modèles juridiques → Créer un modèle**, choisissez **Importer un fichier Word** et sélectionnez un document **DOCX** ou un modèle **DOTX** de 10 Mo maximum. Vous pouvez publier directement un papier à en-tête. Les copies Word conservent le logo incorporé, les coordonnées, les mentions, les en-têtes et pieds de page du fichier d’origine.

Pour personnaliser le document, écrivez par exemple `{{Destinataire}}` aux endroits à remplir avant l’import. Peritumia crée le champ correspondant dans la fiche. Une seule saisie alimente toutes ses occurrences, y compris dans un tableau ou un en-tête. Pour choisir où insérer les rubriques du créateur, placez `{{Contenu}}` seul dans un paragraphe du corps, par exemple entre la formule d’appel et la signature. Sans ce repère, les rubriques sont ajoutées à la fin.

Après publication, ouvrez le modèle, renseignez la fiche et choisissez **Créer une trame Word**. Si vous préparez le texte avec l’assistant, **Ouvrir dans l’éditeur** place la réponse dans le même papier à en-tête. L’historique permet de télécharger le DOCX enregistré. Pour remplacer le papier à en-tête, publiez une nouvelle version du modèle depuis son écran de gestion.

### Assembler un contrat de prestation avec le clausier

Dans **Modèles juridiques**, ouvrez **Contrat de prestation de services** ou une version dérivée de ce modèle dans votre espace. Choisissez **Assembler avec le clausier**, puis une variante publiée pour chaque rubrique souhaitée parmi **Recette**, **Facturation** et **Réversibilité**. Si le catalogue est vide, vous pouvez publier une première variante depuis le clausier d’un document Word dans votre espace individuel ou en tant qu’administrateur du cabinet.

Renseignez la fiche et les champs des clauses. Si deux variantes utilisent `{{Contact de projet}}`, la même saisie alimente les deux passages. Un champ portant le libellé exact d’une question de la fiche en reprend directement la réponse.

**Créer le contrat Word** enregistre le projet dans **Mes documents** et le rattache au dossier choisi, le cas échéant. Chaque passage conserve la révision sélectionnée. Pour examiner une publication ultérieure, ouvrez **Clausier → Dans ce document** dans Euro-Office. Le Word initial reste téléchargeable depuis l’historique. L’assemblage fonctionne sans IA.

## Comptes et cabinets

- À `/app`, créer un compte individuel ou un cabinet. Chaque compte possède aussi un espace personnel privé. Pour reprendre une ancienne base locale sans comptes, son propriétaire saisit le code de reprise à usage unique du répertoire de données. Le premier compte reçoit alors les dossiers dans son espace personnel. Peritumia crée une sauvegarde SQLite avant la migration. [Reprendre les données du pilote](docs/installation.md#reprendre-les-données-du-pilote-local)
- **Paramètres → Compte & équipe** : changer d’espace, créer un cabinet, modifier son mot de passe ou se déconnecter. Enregistrer le document avant de changer d’espace.
- L’administrateur crée une invitation pour une adresse e-mail et un rôle, puis envoie l’invitation par e-mail en mode serveur (copie du lien en mode local sans SMTP). Le destinataire l’ouvre dans un autre profil de navigateur, crée son compte ou se connecte et accepte. Le lien expire après 7 jours et ne s’utilise qu’une fois ; il peut être révoqué.
- L’administrateur gère les membres et les connexions. L’éditeur crée et modifie les travaux accessibles. Le lecteur consulte et exporte sans modifier. Le dernier administrateur ne peut pas être retiré ou rétrogradé.
- Un dossier privé reste visible par son créateur ; un dossier partagé est accessible aux membres du cabinet. Les pièces, documents et conversations héritent du dossier. Lorsqu’un document privé est partagé, le sélecteur propose de copier une version enregistrée. Déplacer l’original avec ses versions et ses relectures demande un choix explicite. Sans dossier, un travail reste privé à son créateur. Les administrateurs n’accèdent pas automatiquement aux dossiers privés des autres membres.
- Les mots de passe sont hachés avec scrypt et un sel aléatoire. Les sessions utilisent un cookie HttpOnly/SameSite (Secure en mode serveur) et expirent après 4 h sans interaction, 12 h depuis la connexion ou au redémarrage. La déconnexion, le changement de mot de passe, la révocation et les changements de rôle invalident les accès concernés, y compris les capacités Euro-Office. Une page ouverte vérifie périodiquement son identité.
- En mode clé API, le serveur utilise la clé de l’espace actif. En mode ChatGPT, il utilise le compte que le membre a relié à cet espace. Les autres membres ne peuvent pas consommer son quota. Openlegi utilise la connexion de l’espace.
- Sauvegarder **ensemble** la base SQLite et `.data/credentials.key` (permissions 0600). La clé locale de chiffrement doit rester privée et être conservée pour restaurer les connexions. Ne jamais versionner `.data/`. Perdre cette clé rend les accès enregistrés illisibles. Ce chiffrement ne protège pas contre un accès complet à la machine hôte.

Les tests automatisés couvrent plusieurs comptes/rôles, les invitations, les accès par identifiant direct, les exports, la révocation d’Euro-Office, le changement de mot de passe et la persistance chiffrée après redémarrage. Les fournisseurs IA et MCP y sont simulés.

## Euro-Office

`npm run office:setup` crée une configuration privée dans `.data/euro-office.json`, génère un secret JWT aléatoire et démarre l’image officielle, épinglée par empreinte dans `compose.euro-office.yaml`. L’éditeur écoute sur **http://127.0.0.1:8085**. Son premier démarrage peut prendre quelques minutes : `curl http://127.0.0.1:8085/healthcheck` doit répondre `true`.

Avec l’installation Docker Compose complète, ces adresses sont configurées automatiquement. Les indications suivantes concernent uniquement le développement avec Node sur l’hôte. Sur la machine de développement initiale, Docker utilise Colima. L’adresse de rappel est `http://host.lima.internal:3001`. Avec Docker Desktop, adapter `callbackBase` dans la configuration privée à `http://host.docker.internal:3001`. `url` doit être accessible au navigateur ET au serveur Peritumia. Redémarrer l’API après modification. Le secret partagé ne doit jamais être exposé dans le client ou versionné.

La restauration invalide les anciennes sessions Euro-Office, y compris leurs enregistrements en cours, et refuse une restauration si une autre sauvegarde a modifié la dernière version depuis l’ouverture de l’historique.

Le bouton **Enregistrer** de Peritumia attend le document réellement produit par Euro-Office avant d’annoncer le succès. Les exports Word et PDF portent sur la version actuellement ouverte. Le bouton natif d’enregistrement d’Euro-Office conserve également le contenu des documents déjà enregistrés ; le titre et le dossier se sauvegardent avec le bouton Peritumia. Pour un document temporaire, seul le bouton **Enregistrer** de Peritumia crée une entrée persistante.

Les brouillons temporaires restent en mémoire côté Peritumia. Les liens de lecture expirent après quatre heures d’inactivité ou douze heures depuis l’ouverture. Dès qu’Euro-Office confirme la fermeture, la lecture est bloquée. Une sauvegarde déjà demandée peut se terminer pendant les trente secondes suivantes. **Euro-Office conserve son propre cache de travail dans ses volumes Docker**, y compris en mode temporaire. Les clés des fournisseurs IA restent côté Peritumia. Gardez le pilote local en boucle locale. Pour héberger le cabinet, suivez le [guide du profil serveur](docs/serveur-cabinet.md).

Les URL de téléchargement utilisent des jetons aléatoires à durée limitée. Les retours du serveur sont vérifiés par JWT ; les téléchargements acceptent uniquement le cache de l’instance configurée, sans redirection. La suppression d’un document invalide ses sessions Peritumia et supprime son DOCX enregistré ainsi que son historique ; les caches internes Euro-Office suivent leur propre cycle de nettoyage.

Le plugin Peritumia relie l’assistant au document par l’API de plugins d’Euro-Office ; aucun CDN n’est chargé. Les bibliothèques de la suite bureautique conservent leurs mentions de licence (voir `server/vendor/README.md`).

Documentation : [installation officielle Euro-Office](https://euro-office.github.io/documentation/installation/docker/), [code de l’API d’intégration](https://github.com/Euro-Office/web-apps/blob/master/apps/api/documents/api.js).

## Entreprises, BODACC et INPI

Dans **Mes dossiers**, [rattachez une entreprise](docs/entreprises.md) à un client ou à un adversaire par nom, SIREN ou SIRET. Le contrôle des parties recherche aussi les SIREN identiques. La fiche du dossier permet de consulter les dirigeants et les chiffres diffusés, de suivre les annonces du BODACC et de prévisualiser puis importer les actes et comptes publics du RNE.

La recherche d’entreprises et le BODACC fonctionnent sans clé. Pour les documents du registre, un administrateur configure les accès de l’espace dans **Paramètres → INPI**. Les consultations se font sur demande ou selon les [veilles périodiques autorisées](docs/veille-beta4.md). La synthèse juridique et financière est préparée localement à partir des sources retenues. Les mentions d’identité peuvent être reprises dans les modèles et l’éditeur Word.

## Jurisprudence avec Judilibre

Dans **Paramètres → Judilibre**, l’administrateur configure [l’accès PISTE de l’espace](docs/judilibre-connexion.md). Choisissez le bac à sable pour les essais ou la production pour les recherches du cabinet. Les identifiants sont chiffrés sur le serveur. Cette connexion est indépendante d’Openlegi et des fournisseurs IA.

- Dans **Sources juridiques → Judilibre**, [recherchez et consultez une décision](docs/judilibre-recherche.md) de la Cour de cassation ou d’une autre juridiction couverte. Vous pouvez copier la référence ou sélectionner un passage précis.
- Dans le dossier, [contrôlez un pourvoi ou un ECLI et suivez une recherche](docs/judilibre-veille.md). Le contrôle est manuel par défaut. Une programmation quotidienne ou hebdomadaire est possible sur autorisation explicite. Évitez les noms et faits confidentiels dans les critères.
- Pour la prochaine demande à l’assistant, joignez jusqu’à trois décisions de 40 000 caractères chacune. Sélectionnez un extrait si nécessaire. Peritumia vérifie la provenance côté serveur sans rappeler PISTE. Relisez, masquez ou retirez le passage dans l’aperçu. Le fournisseur IA reçoit les passages retenus après confirmation.
- La réponse conserve un lien vers chaque source incluse. Une nouvelle demande nécessite de joindre à nouveau les décisions. Si la session change, si l’accès Judilibre est remplacé ou si la copie temporaire expire, rouvrez la décision.

## Openlegi

Le dossier [`legi/`](legi/README.md) contient une base de données de droit français
(corpus LEGI) dont les fichiers XML originaux sont suivis dans Git. Cet export de
référence est distinct de la connexion MCP Openlegi configurée dans l'application.

Un compte individuel fournit **sa propre connexion** ; dans un cabinet, **un administrateur configure la connexion commune** dans **Paramètres → Données & Openlegi** :

1. Saisir l’URL du serveur MCP et, si nécessaire, le token personnel. Le champ token utilise une authentification Bearer ; pour d’autres en-têtes, importer une configuration JSON.
2. Ou importer un fichier JSON contenant `{ "url": "https://votre-serveur.example/mcp", "headers": { "Authorization": "Bearer VOTRE_TOKEN" } }`. Les enveloppes `mcpServers` et `mcp_servers`, ainsi que `http_headers`, sont également acceptées. Le fichier doit identifier une seule connexion Openlegi. Les commandes locales et variables d’environnement ne sont pas exécutées ni résolues.
3. Cliquer sur **Tester et enregistrer**. La connexion n’est adoptée qu’après une initialisation réussie et la découverte d’outils compatibles. Une configuration invalide conserve la connexion précédente.
4. Utiliser **Vérifier la connexion** ou **Supprimer ma connexion** pour gérer cet accès.

L’URL et les en-têtes sont chiffrés dans SQLite avec AES-256-GCM, comme les clés IA. Ils ne sont jamais renvoyés par l’API de statut ni ajoutés aux requêtes IA. Les champs sont vidés après validation. La connexion appartient à l’espace actif et reste configurée après déconnexion ou redémarrage. Les membres d’un cabinet utilisent sa connexion ; leurs accès personnels ne servent jamais de repli. Seuls les administrateurs peuvent remplacer ou supprimer les accès du cabinet.

HTTPS est requis, sauf pour un serveur sur la boucle locale. Les redirections HTTP sont refusées et les adresses d’échange SSE doivent rester sur l’origine configurée. Aucun accès Openlegi n’est fourni automatiquement. Les anciennes variables `OPENLEGI_URL` / `OPENLEGI_TOKEN` et le fichier privé `.data/openlegi.json` **ne sont plus lus** ; les éventuels fichiers locaux existants sont laissés intacts. L’ancien script de copie automatique de la configuration Codex est supprimé.

L’absence de connexion dans l’espace actif désactive la recherche directe. Les autres demandes IA restent possibles sans outils Openlegi ; l’assistant reçoit alors une instruction explicite de ne pas présenter les références comme vérifiées via Openlegi.

## Données et limites du pilote

Ce pilote dispose de comptes authentifiés et d’espaces isolés, mais reste limité à la boucle locale. Les essais se font avec plusieurs profils de navigateur sur la même installation. Les accès API vérifient l’hôte, l’origine et un en-tête spécifique. Les documents SQLite ne sont pas chiffrés au repos ; les clés IA et identifiants Openlegi le sont. Le dossier de données utilise des permissions locales restrictives. Le chiffrement disque relève de la machine hôte.

Pour un import ordinaire, Peritumia conserve le texte extrait, les métadonnées et une empreinte du fichier. Gardez les originaux de ces pièces séparément ou rattachez-les depuis **Remises et dépôts**. Le rattachement et les remises archivées conservent les fichiers correspondants dans SQLite. Pour un échange classé depuis un courriel .eml ou un ZIP e-Barreau, SQLite conserve aussi le message et tous ses fichiers originaux. Les documents enregistrés dans Euro-Office sont conservés en DOCX dans SQLite avec un aperçu HTML. Pour DOCX/TXT/MD, le bloc « page 1 » ne correspond pas à une pagination originale. L’OCR peut comporter des erreurs ; l’import direct des PDF mixtes peut omettre le texte inclus dans les images. Le parcours **Vérifier un PDF** permet de demander la reconnaissance des pages concernées. Les caches OCR ne contiennent que les modèles de langue.

L’analyse utilise au maximum 90 000 caractères de pièces par demande. Au-delà, une sélection lexicale de pages est effectuée et **l’analyse partielle est signalée**. Il ne s’agit pas encore d’une recherche sémantique exhaustive sur de grands dossiers. Les originaux et les renvois doivent être vérifiés. Les réponses IA sont des projets, pas des documents juridiquement validés.

Après confirmation dans l’assistant, la demande, l’historique et les extraits dans leur version relue sont transmis au fournisseur IA choisi. Les recherches complémentaires autorisées peuvent adresser des requêtes juridiques à Openlegi. Le mode temporaire concerne la conservation par Peritumia, sans promesse sur la politique de conservation des fournisseurs. Le processus peut encore attendre une réponse distante après une annulation côté navigateur ; aucune nouvelle étape n’est lancée après détection de la déconnexion.

Le domaine, l’hébergement et la localisation sont choisis par l’exploitant. Le mode serveur ajoute HTTPS, la récupération et la vérification d’adresse par e-mail ; le MFA, le SSO et la collaboration simultanée restent à préparer. En mode local sans SMTP, les invitations sont des liens à transmettre manuellement. En mode serveur, elles sont envoyées par e-mail. La publication open source et l’auto-hébergement sont suivis dans `ROADMAP.md`.

## Isolation et audit des accès

SQLite ne dispose pas de RLS native dans cette application : les politiques sont appliquées côté serveur. Le [rapport d’audit](docs/security/access-control.md) décrit les droits, les corrections, les tests et les limites. Le serveur de développement refuse désormais l’accès direct aux données privées, y compris via les imports Vite.

## Vérification

```sh
npm run build
npm test
# Deux lots avec des bases distinctes, sur les ports 3411 et 5175. Euro-Office doit être prêt.
npm run test:e2e
# Installation complète et restauration dans des projets Docker temporaires :
npm run test:docker
# Quatre dossiers fictifs, imports et trames Word sans appel IA :
npm run test:metier
npx playwright test tests/e2e/qualification.spec.ts
npm run qualification:prepare
```

Sur les pull requests et les pushs sur `main`, GitHub Actions découvre automatiquement les tests de `tests/*.test.ts`, `tests/e2e/` et `tests/site/`. Les parcours de l’application tournent en deux groupes sur des bases temporaires, avec Euro-Office et le petit corpus LEGI de test. Pour afficher les parcours d’un groupe, lancez par exemple `npm run test:e2e:ci -- --list --shard=1/2`. Le contrôle du corpus LEGI complet reste optionnel et celui des redirections Vercel nécessite un site déployé.

Le [guide de qualification métier](docs/qualification-metier.md) fournit quatre dossiers fictifs (recherche, analyse, comparaison, acte), sept pièces et des grilles de relecture. Le kit est généré dans `test-results/qualification-kit/` ; le copier ailleurs avant de l’annoter. Les essais réels OpenAI, Anthropic et Mistral sont différés ; les résultats techniques ne valident pas la qualité juridique des réponses.

Les tests des parcours métier couvrent les fiches invalides, le choix et l’ordre des pièces A/B, la validation du plan, la conservation des fiches, les trames sans IA et les tableaux Word. Les tests navigateur couvrent aussi les formulaires sur mobile et le parcours de comparaison temporaire avec réponses IA simulées.

Les tests unitaires incluent un vrai PDF numérique et un vrai PDF scanné traité par OCR, la sélection partielle de contexte et les formats d’appels d’outils des cinq connexions IA (réponses simulées, sans consommation API).

Un test d’intégration démarre une API isolée et vérifie le cycle complet de conversation, la conservation normale, l’absence de conservation temporaire et l’absence de clé en clair sur disque. Le fournisseur y est explicitement simulé. Les tests navigateur vérifient les dossiers, imports, la saisie dans le véritable serveur Euro-Office, l’assistance sur le document et une sélection, l’insertion d’une réponse simulée, les téléchargements DOCX/PDF, la persistance après rechargement, la reprise après navigation, le mobile et les protections d’origine. Euro-Office doit être démarré pour ces tests. Ils utilisent une base temporaire et leurs propres comptes, sans modifier les données de votre installation.

Les connexions personnelles Openlegi sont testées avec un serveur MCP simulé : isolation de deux comptes, import, remplacement, recherche et appels IA, suppression, annulation, erreurs et absence de reprise de la configuration globale. Aucun token réel n’est utilisé par ces tests. La génération IA réelle reste à tester avec les clés de l’utilisateur. Playwright utilise Chrome sur macOS ; définir `PLAYWRIGHT_CHROME` ou installer Chromium et adapter la configuration sur un autre système.

## Contribuer et préparer la publication

- [Notes du pilote 0.1.0](docs/notes-pilote.md), périmètre fonctionnel et validations.
- [Guide de contribution](CONTRIBUTING.md) et modèles GitHub pour les bugs et pull requests.
- [Signalement privé des vulnérabilités](SECURITY.md) : admin@peritumia.fr.
- [Licences et attributions](THIRD_PARTY_NOTICES.md), inventaire reproductible avec `npm run licenses:check` et notices générées à chaque build.
- [Revue de publication](docs/legal/open-source-review.md) : périmètre des scans, confidentialité et réserves à traiter avant redistribution de binaires.

La CI GitHub vérifie les builds, tests, licences, dépendances et secrets sur chaque pull request et poussée sur `main`. Le test Docker complet tourne chaque semaine et sur lancement manuel. Aucun secret IA/Openlegi réel n’est nécessaire.

## Structure

- `src/` : interface React, éditeur et client API.
- `shared/workflows.ts` : catalogue de modèles, champs et structure des livrables partagés entre interface et serveur.
- `ROADMAP.md` : avancement et prochaines étapes.
- `compose.yaml`, `Dockerfile`, `scripts/peritumia.sh` : installation complète et maintenance.
- `docs/installation.md` : installation, mise à jour, sauvegarde et restauration.
- `server/` : Express, SQLite, extraction/OCR, MCP, adaptateurs IA.
- `tests/` : vérifications fonctionnelles et tests navigateur.
- `.data/` : données privées locales, jamais à versionner.

Documentation utilisée : [OpenAI Responses et outils](https://developers.openai.com/api/docs/guides/function-calling), [Anthropic Messages](https://platform.claude.com/docs/en/api/messages/create), [Mistral Chat](https://docs.mistral.ai/api/endpoint/chat), [client MCP TypeScript](https://ts.sdk.modelcontextprotocol.io/client).

### Bibliothèque LEGI locale

Si vous avez suivi le clonage léger ci-dessus, lancez `git sparse-checkout disable` depuis le dépôt pour récupérer le corpus avant de construire l’index. Prévoyez l’espace du corpus en plus de celui de l’index.

Le répertoire `legi/` peut compléter Openlegi. Il contient les XML de référence ;
la recherche utilise un index SQLite/FTS5 distinct des données des dossiers.
Préparer l’index avec Node.js 24 ou ultérieur :

```sh
npm run legi:import
```

Par défaut, l’import lit `legi/` et publie `.data/legi.sqlite`. `LEGI_ROOT` et
`LEGI_INDEX_PATH` permettent de choisir d’autres emplacements. Prévoir plusieurs
Go libres pour l’index et sa reconstruction. L’import traite les articles et les
métadonnées des textes en vigueur et hors vigueur ; il ignore les alias ELI et
les fichiers de structure sans contenu d’article. Les chemins de classement,
versions, notes et références croisées présents dans chaque article sont
conservés. Les doublons d’identifiant d’article sont dédupliqués.

La reconstruction se fait dans un fichier temporaire, hors du serveur HTTP.
Pour actualiser la bibliothèque, décompresser un **export complet** de la DILA,
renseigner sa date de publication dans `LEGI_EXPORT_DATE` (obligatoire pour un
répertoire externe) et remplacer l’index au même emplacement. Par
exemple, pour un export daté du 15 octobre 2026 :

```sh
LEGI_ROOT=/chemin/vers/export-complet LEGI_EXPORT_DATE=2026-10-15 npm run legi:import
```

Pour consulter un export plus ancien que celui en service, choisir un fichier
d’index distinct avec `LEGI_INDEX_PATH`.

Le premier import établit le point de comparaison. Les imports suivants
conservent les changements de rédaction, d’état, de dates et de versions liées.
Dans **Sources juridiques → Bibliothèque LEGI locale → Veille des articles
cités**, les membres retrouvent les changements concernant les documents de
leurs dossiers, comparent les textes et consignent la version applicable,
la date des faits et leur motif. Les décisions sont rattachées à la version
consultée du document. La disparition d’un article de l’export est signalée
comme une référence à vérifier. Les citations dans Word restent sous le contrôle
du rédacteur.

L’ancien index reste consultable et n’est remplacé qu’après les contrôles. Les
erreurs XML empêchent la publication d’un nouvel index incomplet. La progression
est affichée dans l’application. Après un arrêt forcé, vérifier que le PID indiqué
dans `legi.sqlite.lock` n’est plus actif, supprimer ce verrou abandonné puis
relancer la commande ; le fichier temporaire sera reconstruit. Ne pas retirer le
verrou pendant un import actif.

Dans **Sources juridiques → Bibliothèque LEGI locale** :

- parcourir les textes, rechercher des mots-clés, un numéro exact ou un identifiant ;
- filtrer par code/texte non codifié, état dans l’export et date d’application ;
- consulter le contenu intégral, les notes, versions et références croisées ;
- copier une citation avec identifiant, dates et lien Légifrance ;
- sélectionner jusqu’à dix articles pour l’assistant ou créer un document cité.

L’**assistant** dispose aussi d’outils de recherche et de lecture du corpus local,
sans connexion Openlegi. Les articles sélectionnés sont relus côté serveur et
transmis au fournisseur IA choisi, comme les pièces utilisées pour la demande.
Les sélections sont conservées avec les conversations enregistrées. Les sources
consultées apparaissent dans la réponse avec leur provenance LEGI. Dans
**l’éditeur Euro-Office**, « Citer un article LEGI » insère la citation à la fin du
document ; enregistrer ensuite le document pour la conserver dans le fichier Word.

L’état « VIGUEUR » désigne l’état dans cet export, pas une vérification en temps
réel. Le filtre de date utilise `[DATE_DEBUT, DATE_FIN[` et exclut les versions
« MORT_NE » ; les dates de fin `2999-01-01` sont des bornes techniques sans fin
renseignée. La date d’export du corpus livré dans le dépôt est le 13 juillet 2025 (`2025-07-13`). Aucune synchronisation automatique
n’est effectuée ; Openlegi et les liens Légifrance servent à compléter les
vérifications. Une version référencée peut être absente de l’export.

Pour Docker, le corpus reste exclu de l’image : construire l’index sur la machine
hôte, puis monter son dossier en lecture seule dans le conteneur et définir
`LEGI_INDEX_PATH` (par exemple `/legal/legi.sqlite`). L’application n’écrit jamais
dans cet index. Le site public Vercel ne contient ni ce corpus ni l’index.

Vérification reproductible sans le corpus de plusieurs Go :

```sh
node --import tsx --test tests/legi.test.ts
PERITUMIA_TEST_LEGI=1 npx playwright test tests/e2e/legi.spec.ts
```

Ces tests utilisent des textes fictifs isolés, vérifient les recherches, les
versions, les citations dans un document et les outils IA avec un fournisseur
simulé. Ils ne constituent pas une validation de génération avec une IA distante.

Pour reprendre un import interrompu du **même corpus inchangé**, après avoir
vérifié que son processus n’est plus actif et retiré son verrou abandonné :
`LEGI_RESUME=1 npm run legi:import`. La reprise contrôle l’intégrité du fichier de
travail et ignore les articles déjà validés. Ne pas utiliser cette option après
une mise à jour des XML ; effectuer alors une reconstruction normale.

Si Euro-Office est disponible, le scénario
`PERITUMIA_TEST_LEGI=1 PERITUMIA_TEST_LEGI_OFFICE=1 npx playwright test tests/e2e/legi.spec.ts`
vérifie également l’insertion dans un document ouvert, l’enregistrement et
l’export DOCX. Un contrôle optionnel du corpus réel est disponible avec
`PERITUMIA_REAL_LEGI=1 LEGI_INDEX_PATH=/chemin/vers/legi.sqlite npx playwright test tests/e2e/legi-real.spec.ts`.
