import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Plus,
  List,
  X,
  Check,
  BookOpen,
  Files,
  PenNib,
} from "@phosphor-icons/react";
import "./landing.css";
import SiteFooter from "./SiteFooter";
import { ComparisonPreview } from "./ContractDemo";

const repositoryUrl = "https://github.com/xifi1/Peritumia";
const publicSite = import.meta.env.MODE === "public-site";

const uses = [
  {
    label: "Rechercher",
    icon: BookOpen,
    title: "Remontez à la source.",
    description:
      "Explorez les textes et la jurisprudence avec Openlegi. Retrouvez les références pour étayer votre raisonnement.",
    points: [
      "Recherche en droit français",
      "Liens vers les sources juridiques",
      "Citations reliées aux pièces du dossier",
    ],
    image: "/landing/research.webp",
    alt: "L’atelier de recherche juridique Peritumia avec son champ de question et ses suggestions.",
  },
  {
    label: "Analyser",
    icon: Files,
    title: "Faites parler vos pièces.",
    description:
      "Examinez un contrat, comparez deux versions ou reconstituez les faits. Gardez les éléments du dossier à portée de main.",
    points: [
      "Analyse des risques contractuels",
      "Comparaison de versions A et B",
      "Synthèse et chronologie du dossier",
    ],
    image: "/landing/analysis.webp",
    alt: "Les modèles Peritumia pour la rédaction, l’analyse des risques et la comparaison de contrats.",
  },
  {
    label: "Rédiger",
    icon: PenNib,
    title: "Du premier plan à l’acte.",
    description:
      "Partez d’un modèle, validez votre plan et affinez vos arguments. Poursuivez la rédaction dans Euro-Office, l’éditeur Word intégré.",
    points: [
      "Contrats, assignations et conclusions",
      "Édition et historique des versions",
      "Export Word et PDF",
    ],
    image: "/landing/templates.webp",
    alt: "La bibliothèque de modèles juridiques Peritumia : assignation, défense, réponse aux conclusions et mise en demeure.",
  },
];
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
    "Un compte individuel utilise ses propres clés API et sa connexion Openlegi. Dans un cabinet, un administrateur configure les accès communs pour les membres. Les fournisseurs IA compatibles sont OpenAI, Anthropic, Mistral, Ollama et Open WebUI. Ollama local peut fonctionner sans clé API. Un abonnement à une application de chat ne fournit pas nécessairement un accès API. Les services IA distants peuvent facturer les consommations ; les modèles locaux utilisent les ressources de votre machine. La recherche Openlegi nécessite votre propre connexion MCP, mais pas de clé IA. La création de trames Word ne nécessite aucune clé IA.",
  ],
  [
    "Comment sont traités les documents ?",
    "Les dossiers sont conservés dans la base de votre installation, sur votre ordinateur ou votre serveur. Les demandes et les extraits de pièces sélectionnés sont transmis au fournisseur IA choisi. Le mode temporaire évite leur conservation dans la base Peritumia ; Euro-Office conserve toutefois son propre cache de travail. Vous gérez l’hébergement et les sauvegardes.",
  ],
  [
    "Puis-je utiliser Peritumia dès maintenant ?",
    (publicSite
      ? "Ce site présente le projet et les étapes d’installation ; il ne propose pas de compte en ligne. "
      : "Cette installation donne accès à l’application en mode test. ") +
      "Vous pouvez installer Peritumia avec Docker et Docker Compose, sans installer Node.js. Deux modes sont disponibles : sur votre ordinateur ou sur un serveur de cabinet avec vos domaines, HTTPS et votre messagerie. Le projet reste en phase de test.",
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
    "Les guides décrivent les mises à jour, les sauvegardes et leur restauration, ainsi que le passage du mode local au serveur. L’exploitant garde la responsabilité de ces opérations, de la protection du serveur et des sauvegardes. Le projet dispose de tests automatiques ; la validation métier avec des appels réels aux services IA reste à réaliser.",
  ],
  [
    "Les réponses peuvent-elles être utilisées telles quelles ?",
    "Les réponses sont des supports de travail à relire. Vérifiez les faits, les sources et les règles applicables avant toute utilisation. Vous conservez la maîtrise du raisonnement et de la version finale.",
  ],
];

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
      <h2 id="tour-title">Tout le fil de votre travail.</h2>
      <p className="lp-intro">
        Une question, des pièces, un document à produire. Un seul espace pour
        avancer.
      </p>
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
          <ul>
            {use.points.map((point) => (
              <li key={point}>
                <Check size={16} aria-hidden="true" />
                {point}
              </li>
            ))}
          </ul>
        </div>
        <figure className="lp-tour-image">
          <img
            src={use.image}
            srcSet={`${use.image.replace(".webp", "-720.webp")} 720w, ${use.image} 1440w`}
            sizes="(max-width: 767px) 88vw, 55vw"
            alt={use.alt}
            width="1440"
            height="960"
            loading="lazy"
          />
          <figcaption>Aperçu du pilote Peritumia</figcaption>
        </figure>
      </div>
    </section>
  );
}

export default function Landing() {
  const [installation, setInstallation] = useState<"local" | "server" | null>(
    null,
  );
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash) return;
    let active = true;
    // Direct links and Vercel redirects arrive before React mounts the anchor.
    // Wait for fonts as well, so the section's final position is available.
    void document.fonts.ready.then(() => {
      if (active && window.location.hash === hash)
        document.getElementById(hash.slice(1))?.scrollIntoView();
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <div
      className="lp"
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuOpen) {
          setMenuOpen(false);
          menuButton.current?.focus();
        }
      }}
    >
      <a className="lp-skip" href="#contenu">
        Aller au contenu
      </a>
      <header className="lp-header">
        <a className="lp-wordmark" href="/" aria-label="Peritumia, accueil">
          Peritumia
        </a>
        <button
          ref={menuButton}
          className="lp-menu-toggle"
          aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"}
          aria-expanded={menuOpen}
          aria-controls="landing-navigation"
          onClick={() => setMenuOpen(!menuOpen)}
        >
          {menuOpen ? <X size={24} /> : <List size={24} />}
        </button>
        <nav
          className={`lp-nav${menuOpen ? " is-open" : ""}`}
          id="landing-navigation"
          aria-label="Navigation du site"
          onClick={() => setMenuOpen(false)}
        >
          <a href="#fonctionnalites">La plateforme</a>
          <a href="#installation">Installation</a>
          <a href="#questions">Questions fréquentes</a>
          <a
            href={publicSite ? "#installation" : "/app"}
            className="lp-button lp-nav-cta"
          >
            {publicSite ? "Installer Peritumia" : "Ouvrir l’application"}{" "}
            <ArrowUpRight size={17} aria-hidden="true" />
          </a>
        </nav>
      </header>

      <main id="contenu">
        <section className="lp-hero" aria-labelledby="hero-title">
          <div className="lp-hero-text">
            <p className="lp-eyebrow">Droit français · Projet open source</p>
            <h1 id="hero-title">
              L’IA juridique,
              <br />
              dans votre environnement.
            </h1>
            <div className="lp-hero-aside">
              <p>
                Un espace de travail à installer sur votre ordinateur ou le
                serveur de votre cabinet pour rechercher, analyser et rédiger.
                Vos accès, l’IA de votre choix.
              </p>
              <div className="lp-hero-actions">
                <a href="/demo" className="lp-button">
                  Explorer le dossier démo{" "}
                  <ArrowRight size={18} aria-hidden="true" />
                </a>
                <a href="#installation" className="lp-text-link">
                  Installer Peritumia
                </a>
              </div>
              <span className="lp-hero-note">
                Dossier fictif en accès libre, sans compte.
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
            <ComparisonPreview />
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
                Reliez votre fournisseur IA et votre accès MCP Openlegi. Les
                demandes et extraits utiles sont transmis aux services choisis
                lors de leur utilisation.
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
                Le mode serveur associe vos domaines à HTTPS. Votre messagerie
                prend en charge la vérification des adresses, les invitations et
                la récupération de compte par lien à usage unique.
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
            Connectez les clés de votre espace individuel ou de votre cabinet.
            Choisissez le fournisseur qui convient à votre pratique.
          </p>
          <ul aria-label="Fournisseurs IA compatibles">
            <li>OpenAI</li>
            <li>Anthropic</li>
            <li>Mistral</li>
            <li>Ollama</li>
            <li>Open WebUI</li>
          </ul>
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
          <div className="lp-install-heading">
            <div>
              <p className="lp-eyebrow">Prendre en main le projet</p>
              <h2 id="install-title">Installez votre espace de travail.</h2>
              <p className="lp-intro">
                Choisissez où vous souhaitez utiliser Peritumia pour afficher
                les prérequis, les commandes et le guide correspondant.
              </p>
            </div>
            <aside
              className="lp-release-note"
              aria-label="Disponibilité du code"
            >
              <h3>Accéder au code source</h3>
              <p>
                Le dépôt public contient les sources de Peritumia et les scripts
                d’installation. Le code original est sous licence AGPL-3.0-only.
              </p>
              <a className="lp-text-link" href={repositoryUrl}>
                Dépôt GitHub
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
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
                Prévoyez Docker avec Docker Compose, au moins 6 Go de RAM et 15
                Go d’espace libre pour Peritumia et Euro-Office.
              </p>
              {installation === "local" ? (
                <article aria-labelledby="local-install-title">
                  <h3 id="local-install-title">Découvrir à votre rythme.</h3>
                  <p>
                    Récupérez le dépôt, puis lancez ces commandes depuis son
                    dossier. L’accès reste limité à votre machine. Sur Windows,
                    utilisez WSL2.
                  </p>
                  <pre aria-label="Commandes d’installation">
                    <code>{`./scripts/peritumia.sh init
./scripts/peritumia.sh up`}</code>
                  </pre>
                  <p className="lp-install-address">
                    Ouvrez <code>http://127.0.0.1:8090/app</code>.
                  </p>
                  <a className="lp-text-link" href={`${repositoryUrl}#lancer`}>
                    Guide d’installation locale
                    <ArrowUpRight size={17} aria-hidden="true" />
                  </a>
                </article>
              ) : (
                <article aria-labelledby="server-install-title">
                  <h3 id="server-install-title">Réunir votre équipe.</h3>
                  <p>
                    Préparez un serveur Linux, deux sous-domaines et votre
                    service SMTP. Initialisez la configuration avec la commande
                    suivante.
                  </p>
                  <pre aria-label="Initialisation du serveur">
                    <code>./scripts/peritumia-server.sh init</code>
                  </pre>
                  <p>
                    Renseignez vos domaines et votre messagerie dans le fichier
                    privé
                    <code> .env.server</code>, puis vérifiez et démarrez les
                    services.
                  </p>
                  <pre aria-label="Vérification et démarrage du serveur">
                    <code>{`./scripts/peritumia-server.sh check
./scripts/peritumia-server.sh up`}</code>
                  </pre>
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
            Projet en phase de test. Les guides couvrent aussi les mises à jour,
            les sauvegardes et leur restauration. Sur un serveur, vérifiez les
            certificats HTTPS et la réception des e-mails avant d’inviter votre
            équipe.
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
          <p>Préparez votre installation et configurez vos propres services.</p>
          <a href="#installation" className="lp-button">
            Préparer l’installation <ArrowRight size={18} aria-hidden="true" />
          </a>
          {!publicSite && (
            <p className="lp-installed">
              Déjà sur votre installation ?{" "}
              <a className="lp-text-link" href="/app">
                Ouvrir l’application
              </a>
            </p>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
