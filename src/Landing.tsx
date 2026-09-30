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
      "Partez d’un modèle, validez votre plan et affinez vos arguments. Poursuivez la rédaction dans l’éditeur Word intégré.",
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
    "Peritumia est un projet destiné à être distribué en open source et installé dans votre propre environnement. Le dépôt est encore privé : la publication du code et de sa licence est en préparation. Aucun abonnement à Peritumia n’est prévu. L’infrastructure et les services externes restent à votre charge.",
  ],
  [
    "À qui s’adresse Peritumia ?",
    "Aux avocats, juristes d’entreprise et autres professionnels du droit français qui souhaitent réunir recherche, analyse de pièces et rédaction dans un même espace de travail.",
  ],
  [
    "Faut-il un abonnement à une IA ?",
    "Un compte individuel utilise ses propres clés API et sa connexion Openlegi. Dans un cabinet, un administrateur configure les accès communs pour les membres. Les fournisseurs IA compatibles sont OpenAI, Anthropic et Mistral. Un abonnement à une application de chat ne fournit pas nécessairement un accès API. Les consommations sont facturées directement par le fournisseur choisi. La recherche Openlegi nécessite votre propre connexion MCP, mais pas de clé IA. La création de trames Word ne nécessite aucune clé IA.",
  ],
  [
    "Comment sont traités les documents ?",
    "Dans le pilote, les dossiers sont conservés dans une base locale. Les demandes et les extraits de pièces sélectionnés sont transmis au fournisseur IA choisi. Le mode temporaire évite leur conservation dans la base Peritumia ; Euro-Office conserve toutefois son propre cache de travail.",
  ],
  [
    "Puis-je utiliser Peritumia dès maintenant ?",
    (publicSite
      ? "Ce site présente le projet et les étapes d’installation ; il ne propose pas de compte en ligne. "
      : "Cette installation donne accès au pilote local, en mode test. ") +
      "Si vous avez accès au dépôt, vous pouvez l’installer sur votre machine avec Node.js 24 ou supérieur et Docker. Les comptes individuels et les cabinets se testent sur la même installation. L’accès distant sécurisé reste à préparer avant une utilisation en réseau.",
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
                Un espace de travail à installer chez vous pour rechercher,
                analyser et rédiger. Votre infrastructure, vos accès, l’IA de
                votre choix.
              </p>
              <a href="#installation" className="lp-button">
                Préparer l’installation{" "}
                <ArrowUpRight size={18} aria-hidden="true" />
              </a>
              <span className="lp-hero-note">
                Pilote local · Publication du code en préparation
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
            <img
              className="lp-product"
              src="/landing/workspace.webp"
              srcSet="/landing/workspace-720.webp 720w, /landing/workspace.webp 1440w"
              sizes="(max-width: 767px) 82vw, 77vw"
              alt="L’espace de travail Peritumia : une demande juridique et six outils de recherche, d’analyse et de rédaction."
              width="1440"
              height="960"
              fetchPriority="high"
            />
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
              <h3>Vos dossiers sur votre machine.</h3>
              <p>
                Les dossiers et documents enregistrés restent dans la base de
                votre installation. Vous en assurez l’hébergement et les
                sauvegardes.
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
                communes à ses membres.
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
                Le pilote fonctionne sur votre machine. Prévoyez Node.js 24 ou
                supérieur, Docker et Docker Compose, avec 4 Go de RAM pour
                Docker et au moins 10 Go d’espace libre.
              </p>
            </div>
            <aside
              className="lp-release-note"
              aria-label="Disponibilité du code"
            >
              <h3>Publication en préparation</h3>
              <p>
                Le dépôt est encore privé. Les étapes ci-dessous s’adressent aux
                personnes qui y ont accès, en attendant la publication du code
                et de sa licence.
              </p>
              <a className="lp-text-link" href={repositoryUrl}>
                Dépôt GitHub (accès requis)
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            </aside>
          </div>
          <ol className="lp-install-steps">
            <li>
              <span className="lp-step-number" aria-hidden="true">
                01
              </span>
              <h3>Récupérez le projet.</h3>
              <p>
                Clonez le dépôt ou téléchargez ses sources. Ouvrez un terminal
                dans le dossier Peritumia.
              </p>
              <a className="lp-text-link" href={`${repositoryUrl}#lancer`}>
                Guide du dépôt (accès requis)
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            </li>
            <li>
              <span className="lp-step-number" aria-hidden="true">
                02
              </span>
              <h3>Démarrez le pilote.</h3>
              <p>
                Installez les dépendances, lancez Euro-Office, puis Peritumia.
              </p>
              <pre aria-label="Commandes d’installation">
                <code>{`npm install
npm run office:setup
npm run dev`}</code>
              </pre>
              <p className="lp-install-address">
                Ouvrez ensuite <code>http://127.0.0.1:5173</code>.
              </p>
            </li>
            <li>
              <span className="lp-step-number" aria-hidden="true">
                03
              </span>
              <h3>Connectez vos services.</h3>
              <p>
                Créez votre compte individuel ou votre cabinet. Dans les
                paramètres, ajoutez les clés IA et la connexion Openlegi de cet
                espace, puis commencez votre premier dossier.
              </p>
            </li>
          </ol>
          <p className="lp-install-limit">
            Version de test locale. L’accès distant sécurisé reste à préparer
            avant une utilisation en réseau. Le guide précise la configuration
            d’Euro-Office selon votre environnement Docker.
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

      <footer className="lp-footer">
        <div className="lp-footer-meta">
          <p>© {new Date().getFullYear()} Peritumia</p>
          <p>Projet open source · Installation locale</p>
          <a href="#questions">
            À propos du projet <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
        <span className="lp-footer-brand" aria-hidden="true">
          Peritumia
        </span>
      </footer>
    </div>
  );
}
