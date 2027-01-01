import { useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Plus,
  Path,
  ChatText,
  Receipt,
  X,
  MagnifyingGlassMinus,
  MagnifyingGlassPlus,
  ArrowsOutSimple,
  BookOpen,
  Files,
  Scales,
  PenNib,
} from "@phosphor-icons/react";
import { journeyHref } from "./demo/journeys";
import "./landing.css";
import SiteHeader, { SiteShortcuts } from "./SiteHeader";
import { useInitialAnchor } from "./useInitialAnchor";
import SiteFooter from "./SiteFooter";
import { version } from "../package.json";

const repositoryUrl = "https://github.com/xifi1/Peritumia";
const releaseTag = "v0.1.0-rc.5";
const candidateDocs = `${repositoryUrl}/blob/main/docs`;
const composeKit = `${repositoryUrl}/releases/download/${releaseTag}/peritumia-${releaseTag.slice(1)}-compose.tar.gz`;
const publicSite = import.meta.env.MODE === "public-site";

const uses = [
  {
    label: "Rechercher",
    icon: BookOpen,
    title: "Des mots du client aux sources.",
    description:
      "Avant de signer, le client veut savoir comment sortir du contrat à l’échéance. Retrouvez le préavis proposé dans chaque projet, même si la question ne reprend pas les mots de la clause.",
    links: [
      ["recherche-locale", "Essayer la recherche sémantique locale"],
      ["publications", "Citer une publication officielle"],
    ],
    example: "Lire l’analyse du bail commercial",
    href: "/demo#verriere/assistant/1",
    image: "/landing/research.webp",
    alt: "Recherche dans les dossiers du cabinet avec les extraits des pièces retrouvées.",
  },
  {
    label: "Analyser",
    icon: Files,
    title: "Quelle version retenir ?",
    description:
      "Imaginez la suite en 2027. Le contrat signé et son avenant indiquent deux préavis différents. Vérifiez la date de notification et le champ de chaque clause avant de retenir un délai.",
    links: [
      ["comparaison", "Comparer le contrat et son avenant"],
      ["negociation", "Négocier une clause dans Word"],
    ],
    example: "Examiner la clause de responsabilité",
    href: "/demo#rivage/assistant/1",
    image: "/landing/analysis.webp",
    alt: "Comparaison des passages du contrat et de son avenant avec les documents sources.",
  },
  {
    label: "Rédiger",
    icon: PenNib,
    title: "Du modèle à l’acte relu.",
    description:
      "Préparez un document Word dans Euro-Office. À partir d’une sélection, vérifiez les termes à envoyer à Judilibre, puis commentez la portée de l’arrêt retenu.",
    links: [
      ["jurisprudence-word", "Insérer une décision commentée"],
      ["signature-simple", "Simuler une signature simple"],
    ],
    example: "Parcourir les modèles juridiques",
    href: "/demo#modeles",
    image: "/landing/templates.webp",
    alt: "Bibliothèque de modèles de rédaction juridique du cabinet.",
  },
  {
    label: "Clients",
    icon: ChatText,
    title: "Demandez les précisions utiles.",
    description:
      "Des tables ont été livrées endommagées. Adaptez les questions aux réponses du restaurant, puis choisissez les faits à reprendre dans le courrier.",
    links: [
      ["questionnaire", "Répondre au questionnaire client"],
      ["connecteurs", "Classer un courriel et vérifier une date"],
    ],
    example: "Consulter le suivi client",
    href: "/demo#brumes/client",
    image: "/landing/questionnaire.webp",
    alt: "Questionnaire du cabinet pour recueillir les informations du client.",
  },
  {
    label: "Automatiser",
    icon: Path,
    title: "À réception des justificatifs.",
    description:
      "Définissez les pièces attendues et le responsable du suivi. Programmez un contrôle local, puis relisez le rapport avant de lancer la procédure interne.",
    links: [
      ["declencheurs", "Déclencher une procédure"],
      ["agents", "Programmer un agent du dossier"],
    ],
    example: "Voir les échéances du cabinet",
    href: "/demo#echeancier",
    image: "/landing/agents.webp",
    alt: "Gestion des automatisations et des contrôles du dossier.",
  },
  {
    label: "Honoraires",
    icon: Receipt,
    title: "Des diligences au règlement.",
    description:
      "Choisissez les lignes à facturer, à offrir ou à reporter. Exportez la préfacture en CSV. Vous émettez la facture dans votre logiciel de facturation, puis suivez le règlement dans Peritumia.",
    links: [
      ["prefacturation", "Préparer les honoraires et imputer un règlement"],
    ],
    example: "Ouvrir le dossier du restaurant",
    href: "/demo#brumes",
    image: "/landing/prebilling.webp",
    alt: "Préfacturation des diligences et suivi des règlements du dossier.",
  },
] as const;
const questions = [
  [
    "Quel est le modèle de Peritumia ?",
    "Peritumia est un projet open source que vous pouvez installer dans votre propre environnement. Le code original est sous licence AGPL-3.0-only. Aucun abonnement à Peritumia n’est prévu. L’infrastructure et les services externes restent à votre charge.",
  ],
  [
    "À qui s’adresse Peritumia ?",
    "Aux avocats, juristes d’entreprise et autres professionnels du droit français qui souhaitent réunir recherche, analyse de pièces et rédaction dans un même espace de travail.",
  ],
  [
    "Faut-il un abonnement à une IA ?",
    "Vous pouvez créer des trames Word sans IA. Avec OpenAI, une clé API engage le budget du projet associé. En local, vous pouvez aussi connecter votre compte ChatGPT pour utiliser le quota ou les crédits de votre forfait éligible. Peritumia ne passe jamais automatiquement d’un mode à l’autre. Dans un cabinet, un administrateur configure les clés partagées. Ollama local peut fonctionner sans clé API. La recherche Openlegi nécessite votre propre connexion MCP.",
  ],
  [
    "Comment sont traités les documents ?",
    "Votre installation conserve les dossiers. Pour l’édition, l’instance Euro-Office configurée reçoit le document complet et conserve un cache de travail. Le service d’IA sollicité reçoit la demande et les extraits inclus. Le mode temporaire évite d’enregistrer la conversation et les nouveaux imports dans Peritumia. Il n’efface ni les documents existants, ni le journal de sécurité, ni les copies éventuelles chez un prestataire.",
  ],
  [
    "Puis-je utiliser Peritumia dès maintenant ?",
    publicSite
      ? "Les parcours utilisent des dossiers fictifs et des analyses préparées à l’avance. La démo ne fournit pas de consultation personnalisée. Elle ne signe aucun document et ne déclenche aucun envoi ni paiement. Le site public ne permet pas de déposer vos documents et il ne propose pas de compte en ligne. Vous pouvez installer Peritumia avec Docker et Docker Compose, sans installer Node.js. Deux modes sont disponibles : sur votre ordinateur ou sur un serveur de cabinet avec vos domaines, HTTPS et votre messagerie. Le projet reste en phase de test."
      : "Cette installation donne accès à l’application en mode test. Ouvrez l’application pour vous connecter ou explorez la démo sans compte. Utilisez uniquement des données fictives.",
  ],
  [
    "Que faut-il prévoir pour un serveur de cabinet ?",
    "Un serveur Linux avec Docker et Compose, deux sous-domaines de votre choix pour l’application et Euro-Office, et un service d’envoi d’e-mails SMTP. Le guide accompagne la configuration DNS, HTTPS et de la messagerie. Aucun domaine ni service de messagerie n’est fourni par Peritumia. Les certificats publics et la réception des e-mails sont à vérifier sur votre serveur.",
  ],
  [
    "Comment inviter les membres et récupérer un compte ?",
    "En mode serveur, le premier compte nécessite le code d’installation et la vérification de son adresse e-mail. Les inscriptions suivantes se font sur invitation. L’administrateur du cabinet invite les membres par e-mail et choisit leur rôle : administrateur, éditeur ou lecteur. Un lien de réinitialisation à usage unique permet de récupérer un compte ; le changement de mot de passe par ce lien ferme les anciennes sessions.",
  ],
  [
    "Comment maintenir mon installation ?",
    "Les guides décrivent les mises à jour, les sauvegardes et leur restauration, ainsi que le passage du mode local au serveur. L’exploitant garde la responsabilité de ces opérations, de la protection du serveur et des sauvegardes.",
  ],
  [
    "Les réponses peuvent-elles être utilisées telles quelles ?",
    "Les réponses sont des supports de travail à relire. Vérifiez les faits, les sources et les règles applicables avant toute utilisation. Vous conservez la maîtrise du raisonnement et de la version finale.",
  ],
];

function Screenshot({
  image,
  alt,
  label,
  hero = false,
}: {
  image: string;
  alt: string;
  label: string;
  hero?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(false);
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <button
        type="button"
        className="lp-screenshot"
        aria-haspopup="dialog"
        aria-label={"Agrandir la capture · " + label}
        onClick={() => {
          setExpanded(true);
          dialog.current?.showModal();
        }}
      >
        <img
          src={image}
          srcSet={`${image.replace(".webp", "-720.webp")} 720w, ${image} 1440w`}
          sizes={
            hero
              ? "(max-width: 1050px) 84vw, 940px"
              : "(max-width: 767px) 88vw, 55vw"
          }
          alt={alt}
          width="1440"
          height="960"
          loading={hero ? "eager" : "lazy"}
        />
        <span>
          <ArrowsOutSimple size={17} aria-hidden="true" />
        </span>
      </button>
      <dialog
        ref={dialog}
        className="lp-viewer"
        aria-label={label}
        onClose={() => {
          setExpanded(false);
          setZoom(false);
          dialog.current?.querySelector(".lp-canvas")?.scrollTo(0, 0);
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
      >
        <div className="lp-viewer-head">
          <strong>{label}</strong>
          <button
            type="button"
            aria-label="Taille réelle"
            aria-pressed={zoom}
            onClick={() => setZoom(!zoom)}
          >
            {zoom ? (
              <MagnifyingGlassMinus size={20} aria-hidden="true" />
            ) : (
              <MagnifyingGlassPlus size={20} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            aria-label="Fermer la capture"
            onClick={() => dialog.current?.close()}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        <div
          className="lp-canvas"
          data-zoom={zoom}
          tabIndex={0}
          role="region"
          aria-label="Capture de l’application"
        >
          {expanded && <img src={image} alt={alt} width="1440" height="960" />}
        </div>
      </dialog>
    </>
  );
}

function WorkspacePreview() {
  return (
    <div className="lp-workspace-preview">
      <Screenshot
        hero
        label="Vue d’ensemble du cabinet"
        image="/landing/workspace.webp"
        alt="Accueil de Peritumia avec les dossiers et les échéances du cabinet fictif."
      />
      <a
        className="lp-preview-bar"
        href="/demo#brumes/assistant/1"
        aria-label="Lire l’analyse de l’article 145 dans la démo du Cabinet des Alizés"
      >
        <span>
          <Scales size={18} aria-hidden="true" /> Comment obtenir une pièce
          détenue par un tiers ?
        </span>
        <span>
          Lire l’analyse <ArrowUpRight size={17} aria-hidden="true" />
        </span>
      </a>
    </div>
  );
}

function ProductTour() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const use = uses[active];
  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % uses.length;
    else if (event.key === "ArrowLeft")
      next = (index + uses.length - 1) % uses.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = uses.length - 1;
    else return;
    event.preventDefault();
    setActive(next);
    tabs.current[next]?.focus();
  }
  return (
    <section
      className="lp-section lp-tour"
      id="fonctionnalites"
      aria-labelledby="tour-title"
    >
      <div className="lp-tour-heading">
        <div>
          <h2 id="tour-title">Tout le fil de votre travail.</h2>
          <p className="lp-intro">
            Explorez les écrans de Peritumia, puis essayez les parcours du
            cabinet sur des dossiers fictifs.
          </p>
        </div>
        <div className="lp-tour-links">
          <a className="lp-text-link" href="/demo#parcours">
            Essayer les 11 parcours <ArrowRight size={17} aria-hidden="true" />
          </a>
          <a className="lp-text-link" href="/fonctionnalites">
            Voir toutes les fonctionnalités{" "}
            <ArrowRight size={17} aria-hidden="true" />
          </a>
        </div>
      </div>
      <div
        className="lp-tabs"
        role="tablist"
        aria-label="Découvrir les fonctionnalités"
      >
        {uses.map((item, index) => (
          <button
            key={item.label}
            ref={(node) => {
              tabs.current[index] = node;
            }}
            role="tab"
            id={`use-tab-${index}`}
            aria-controls="use-panel"
            aria-selected={active === index}
            tabIndex={active === index ? 0 : -1}
            onClick={() => setActive(index)}
            onKeyDown={(event) => moveTab(event, index)}
          >
            <item.icon size={19} aria-hidden="true" />
            {item.label}
          </button>
        ))}
      </div>
      <div
        className="lp-tour-panel"
        role="tabpanel"
        id="use-panel"
        aria-labelledby={`use-tab-${active}`}
        tabIndex={0}
      >
        <div className="lp-tour-copy">
          <h3>{use.title}</h3>
          <p>{use.description}</p>
          <ul aria-label="Essayer dans la démo">
            {use.links.map(([slug, label]) => (
              <li key={slug}>
                <a href={journeyHref(slug)}>
                  {label}
                  <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
          <a className="lp-text-link" href={use.href}>
            {use.example} <ArrowRight size={16} aria-hidden="true" />
          </a>
        </div>
        <figure className="lp-tour-image">
          <Screenshot
            key={use.image}
            image={use.image}
            label={use.label}
            alt={use.alt}
          />
          <figcaption>Capture de l’application · Données fictives</figcaption>
        </figure>
      </div>
    </section>
  );
}

export default function Landing() {
  useInitialAnchor();
  return (
    <div className="lp">
      <SiteShortcuts />
      <SiteHeader />

      <main id="contenu" tabIndex={-1}>
        <section className="lp-hero" aria-labelledby="hero-title">
          <div className="lp-hero-text">
            <p className="lp-eyebrow">
              {publicSite
                ? "Droit français · Projet open source"
                : `Peritumia · Version ${version}`}
            </p>
            <h1 id="hero-title">
              L’IA juridique,
              <br />
              dans votre environnement.
            </h1>
            <div className="lp-hero-aside">
              <p>
                Du premier échange avec le client au suivi des honoraires,
                analysez vos pièces et rédigez vos actes sur votre ordinateur ou
                le serveur de votre cabinet.
              </p>
              <div className="lp-hero-actions">
                <a href={publicSite ? "/demo" : "/app"} className="lp-button">
                  {publicSite ? "Explorer Peritumia" : "Ouvrir l’application"}{" "}
                  <ArrowRight size={18} aria-hidden="true" />
                </a>
                <a
                  href={publicSite ? "#installation" : "/demo"}
                  className="lp-text-link"
                >
                  {publicSite ? "Installer Peritumia" : "Explorer la démo"}
                </a>
              </div>
              <span className="lp-hero-note">
                {publicSite
                  ? "11 parcours interactifs · Dossiers fictifs · Sans compte"
                  : "Version d’essai · Données fictives uniquement"}
              </span>
            </div>
          </div>
          <div className="lp-showcase">
            <img
              className="lp-architecture"
              src="/landing/architecture.webp"
              srcSet="/landing/architecture-720.webp 720w, /landing/architecture.webp 1536w"
              sizes="93vw"
              alt=""
              width="1536"
              height="1024"
              fetchPriority="high"
            />
            <WorkspacePreview />
          </div>
        </section>

        <section
          className="lp-audience"
          aria-label="Les professionnels auxquels s’adresse Peritumia"
        >
          <p>
            À chaque pratique,
            <br />
            le même niveau d’exigence.
          </p>
          <ul>
            <li>Avocats</li>
            <li>Directions juridiques</li>
            <li>Juristes indépendants</li>
            <li>Professionnels du droit</li>
          </ul>
        </section>

        <ProductTour />

        <section
          className="lp-section lp-approach"
          id="approche"
          aria-labelledby="approach-title"
        >
          <div className="lp-approach-heading">
            <p className="lp-eyebrow">Un outil dans votre environnement</p>
            <h2 id="approach-title">
              Votre pratique.
              <br />
              Votre installation.
            </h2>
            <p>
              Peritumia se construit comme un projet open source à héberger
              soi-même. Vous choisissez l’environnement et les services qui
              accompagnent votre travail.
            </p>
          </div>
          <div className="lp-principles">
            <article>
              <h3>Vos dossiers dans votre environnement.</h3>
              <p>
                Sur votre ordinateur ou votre serveur, Peritumia et Euro-Office
                se lancent ensemble avec Docker Compose. Vous gérez les données,
                l’hébergement et les sauvegardes de votre installation.
              </p>
            </article>
            <article>
              <h3>Vos propres connexions.</h3>
              <p>
                La recherche sémantique dans vos pièces reste locale. Openlegi
                et Judilibre reçoivent les critères de recherche que vous leur
                adressez. Le service d’IA choisi reçoit votre demande et les
                extraits inclus.
              </p>
            </article>
            <article>
              <h3>Seul ou au sein d’un cabinet.</h3>
              <p>
                Un compte individuel utilise ses propres accès. Dans un cabinet,
                l’administrateur configure les clés IA et la connexion Openlegi
                communes à ses membres, puis attribue à chacun son rôle.
              </p>
            </article>
            <article>
              <h3>Un accès à distance pour votre équipe.</h3>
              <p>
                Le mode serveur associe vos domaines à HTTPS. Si le cabinet
                active les connecteurs, chaque membre peut autoriser la lecture
                de ses messages IMAP ou Outlook et l’accès en lecture et en
                écriture à son calendrier Outlook.
              </p>
            </article>
          </div>
        </section>

        <section
          className="lp-section lp-providers"
          aria-labelledby="providers-title"
        >
          <h2 id="providers-title">Votre IA. Votre choix.</h2>
          <p className="lp-intro">
            Vous ou l’administrateur du cabinet choisissez le modèle à utiliser.
            Aucun modèle n’est présélectionné. En local, vous pouvez aussi
            connecter votre compte ChatGPT pour utiliser votre forfait éligible.
          </p>
          <ul aria-label="Fournisseurs IA compatibles">
            <li>OpenAI</li>
            <li>Anthropic</li>
            <li>Mistral</li>
            <li>Ollama</li>
            <li>Open WebUI</li>
          </ul>
          <p className="lp-provider-note">
            Pour vos essais, utilisez des données fictives. Ne communiquez à
            l’IA aucune information couverte par le secret professionnel.
            Vérifiez les sources et relisez chaque projet avant utilisation.{" "}
            <a href="/confidentialite#cabinet">Données et services externes</a>
          </p>
          <p className="lp-provider-note">
            Aucun abonnement à Peritumia n’est prévu. L’infrastructure et les
            consommations des services externes restent à votre charge.
          </p>
        </section>

        <section
          className="lp-section lp-install"
          id="installation"
          aria-labelledby="install-title"
        >
          {publicSite ? <PublicInstallation /> : <InstalledWorkspace />}
          <h3 className="lp-onboarding-title">
            Vos premiers pas, accompagnés.
          </h3>
          <ol
            className="lp-install-steps"
            aria-label="Assistant de première utilisation"
          >
            <li>
              <span className="lp-step-number" aria-hidden="true">
                01
              </span>
              <h3>Créez votre espace.</h3>
              <p>
                Choisissez un espace individuel ou un cabinet. En mode serveur,
                le code d’installation protège la création du premier compte,
                puis vous confirmez votre adresse e-mail.
              </p>
            </li>
            <li>
              <span className="lp-step-number" aria-hidden="true">
                02
              </span>
              <h3>Connectez vos services.</h3>
              <p>
                L’assistant vous guide pour connecter OpenAI, Anthropic ou
                Mistral, ou votre serveur Ollama ou Open WebUI, puis votre accès
                Openlegi. En cabinet, l’administrateur configure les accès
                communs aux membres.
              </p>
            </li>
            <li>
              <span className="lp-step-number" aria-hidden="true">
                03
              </span>
              <h3>Ouvrez votre premier document.</h3>
              <p>
                Vérifiez Euro-Office depuis l’assistant, puis créez votre
                première trame Word, même sans clé IA. Retrouvez ensuite vos
                modèles, dossiers et documents dans votre espace de travail.
              </p>
            </li>
          </ol>
          <p className="lp-install-limit">
            Préversion réservée aux essais sur données fictives. Les guides
            couvrent aussi les mises à jour, les sauvegardes et leur
            restauration. Sur un serveur, vérifiez les certificats HTTPS et la
            réception des e-mails avant d’inviter votre équipe.
          </p>
        </section>

        <section
          className="lp-section lp-faq"
          id="questions"
          aria-labelledby="faq-title"
        >
          <h2 id="faq-title">Quelques précisions.</h2>
          <div>
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <Plus size={20} aria-hidden="true" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="lp-section lp-start" aria-labelledby="start-title">
          <h2 id="start-title">
            Votre environnement.
            <br />
            Votre prochain dossier.
          </h2>
          <p>
            {publicSite
              ? "Préparez votre installation et configurez vos propres services."
              : "Connectez-vous pour retrouver vos dossiers et vos documents."}
          </p>
          <a href={publicSite ? "#installation" : "/app"} className="lp-button">
            {publicSite ? "Préparer l’installation" : "Ouvrir l’application"}{" "}
            <ArrowRight size={18} aria-hidden="true" />
          </a>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function InstalledWorkspace() {
  return (
    <div className="lp-install-heading">
      <div>
        <p className="lp-eyebrow">Votre installation</p>
        <h2 id="install-title">Accédez à votre espace de travail.</h2>
        <p className="lp-intro">
          Peritumia est déjà installé. Connectez-vous pour ouvrir votre espace
          ou découvrez les fonctionnalités sur des dossiers fictifs dans la
          démo.
        </p>
        <a href="/app" className="lp-button">
          Ouvrir l’application <ArrowRight size={18} aria-hidden="true" />
        </a>
      </div>
      <aside className="lp-release-note" aria-label="Version et sources">
        <p className="lp-eyebrow">Version installée · {version}</p>
        <h3>Code source et licence</h3>
        <p>Le code original de Peritumia est sous licence AGPL-3.0-only.</p>
        <div className="lp-release-links">
          {import.meta.env.MODE === "production" && (
            <>
              <a
                className="lp-text-link"
                href="/peritumia-sources.zip"
                download
              >
                Sources de cette installation (ZIP)
              </a>
              <a
                className="lp-text-link"
                href="/peritumia-sources.zip.sha256"
                download
              >
                Empreinte SHA-256
              </a>
            </>
          )}
          <a className="lp-text-link" href="/licence">
            Licence et notices
          </a>
        </div>
      </aside>
    </div>
  );
}

// Only the public site advertises the latest downloadable release.
// Its tag can differ from the build that serves a self-hosted workspace.
function PublicInstallation() {
  const [installation, setInstallation] = useState<"local" | "server" | null>(
    null,
  );
  return (
    <>
      <div className="lp-install-heading">
        <div>
          <p className="lp-eyebrow">Prendre en main le projet</p>
          <h2 id="install-title">Installez votre espace de travail.</h2>
          <p className="lp-intro">
            Choisissez où vous souhaitez utiliser Peritumia pour afficher les
            prérequis, les commandes et le guide correspondant.
          </p>
        </div>
        <aside className="lp-release-note" aria-label="Disponibilité du code">
          <p className="lp-eyebrow">Préversion · {releaseTag.slice(1)}</p>
          <h3>Essayez la RC5 sur un dossier fictif</h3>
          <p>
            Installez la RC5 avec le kit Compose ou depuis les sources. Sur une
            copie isolée, vérifiez les accès du lecteur et rouvrez une lettre
            dans Word après restauration. La saisie des versements reste
            réservée au cabinet d’essai. Sans installation,{" "}
            <a href="/demo#parcours">explorez les onze simulations</a>. Le code
            original est sous licence AGPL-3.0-only.
          </p>
          <div className="lp-release-links">
            <a className="lp-text-link" href={`${candidateDocs}/rc5.md`}>
              Guide de la RC5
              <ArrowUpRight size={17} aria-hidden="true" />
            </a>
            <a
              className="lp-text-link"
              href={`https://hub.docker.com/r/xifi1/peritumia/tags?name=${releaseTag.slice(1)}`}
            >
              Image Docker Hub · RC5
              <ArrowUpRight size={17} aria-hidden="true" />
            </a>
            <a
              className="lp-text-link"
              href={`${repositoryUrl}/releases/tag/${releaseTag}`}
            >
              Sources RC5 et empreinte SHA-256
              <ArrowUpRight size={17} aria-hidden="true" />
            </a>
            <a
              className="lp-text-link"
              href={`${candidateDocs}/recette-rc5.md`}
            >
              Fiche d’essai RC5
              <ArrowUpRight size={17} aria-hidden="true" />
            </a>
            <a
              className="lp-text-link"
              href={`${candidateDocs}/rc5.md#passer-de-la-rc4-à-la-rc5`}
            >
              Guide de migration
              <ArrowUpRight size={17} aria-hidden="true" />
            </a>
            <a className="lp-text-link" href={repositoryUrl}>
              Dépôt GitHub
              <ArrowUpRight size={17} aria-hidden="true" />
            </a>
          </div>
        </aside>
      </div>
      <fieldset className="lp-install-choice">
        <legend>Où souhaitez-vous installer Peritumia ?</legend>
        <div>
          <label>
            <input
              type="radio"
              name="installation"
              checked={installation === "local"}
              onChange={() => setInstallation("local")}
            />
            Sur mon ordinateur
          </label>
          <label>
            <input
              type="radio"
              name="installation"
              checked={installation === "server"}
              onChange={() => setInstallation("server")}
            />
            Sur le serveur du cabinet
          </label>
        </div>
      </fieldset>
      {installation && (
        <div className="lp-install-options">
          <p>
            Pour une installation neuve, préparez Docker avec Compose (2.24.4 ou
            plus récent recommandé). Téléchargez le{" "}
            <a className="lp-text-link" href={composeKit}>
              kit Compose RC5
            </a>
            , vérifiez son{" "}
            <a className="lp-text-link" href={`${composeKit}.sha256`}>
              empreinte SHA-256
            </a>{" "}
            puis décompressez-le. Vous pouvez aussi effectuer le{" "}
            <a className="lp-text-link" href={`${repositoryUrl}#lancer`}>
              clonage léger
            </a>{" "}
            de la branche <code>main</code>. Le kit fixe l’empreinte de l’image
            RC5. À la racine du kit ou du dépôt, exécutez une seule fois les
            commandes du profil choisi.
          </p>
          <p>
            Dans l’archive source du tag <code>{releaseTag}</code>, omettez{" "}
            <code>--docker-hub</code> pour construire la RC5. Cette option y
            sélectionne encore la RC4.
          </p>
          {installation === "local" ? (
            <article aria-labelledby="local-install-title">
              <h3 id="local-install-title">Découvrir à votre rythme.</h3>
              <p>
                Prévoyez au moins 6 Go de RAM et 15 Go d’espace libre pour
                Docker. L’accès reste limité à votre machine. Sur Windows,
                utilisez WSL2.
              </p>
              <pre aria-label="Commandes d’installation">
                <code>./scripts/peritumia.sh install --docker-hub</code>
              </pre>
              <p className="lp-install-address">
                Conservez le kit de secours hors ligne, séparément des
                sauvegardes. Ouvrez <code>http://127.0.0.1:8090/app</code>.
              </p>
              <a
                className="lp-text-link"
                href={`${repositoryUrl}/blob/main/docs/installation.md`}
              >
                Guide d’installation locale
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            </article>
          ) : (
            <article aria-labelledby="server-install-title">
              <h3 id="server-install-title">Réunir votre équipe.</h3>
              <p>
                Préparez un serveur Linux, deux sous-domaines et un service
                SMTP. Nous recommandons 10 Go de RAM et 20 Go d’espace libre
                pour ce premier essai avec l’antivirus.
              </p>
              <pre aria-label="Initialisation du serveur">
                <code>./scripts/peritumia-server.sh init --docker-hub</code>
              </pre>
              <p>
                Renseignez vos domaines et les paramètres SMTP dans le fichier
                privé <code>.env.server</code>. Pour le kit de secours, montez
                un support chiffré distinct des sauvegardes. Adaptez le chemin
                ci-dessous pour créer un nouveau fichier sur ce support.
              </p>
              <pre aria-label="Vérification et démarrage du serveur">
                <code>{`./scripts/peritumia-server.sh check
export PERITUMIA_RECOVERY_FILE=/support-prive/installation.recovery.key
./scripts/peritumia-server.sh up --manual`}</code>
              </pre>
              <p>
                Saisissez votre phrase secrète à chaque démarrage. Vérifiez le
                kit de secours et rangez-le hors ligne.
              </p>
              <a
                className="lp-text-link"
                href={`${repositoryUrl}/blob/main/docs/serveur-cabinet.md`}
              >
                Guide serveur
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            </article>
          )}
        </div>
      )}
    </>
  );
}
