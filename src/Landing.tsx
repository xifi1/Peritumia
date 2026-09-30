import { useRef, useState, type KeyboardEvent } from "react";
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
    "Peritumia sera distribué en open source pour vous permettre de l’installer sur votre propre infrastructure. Aucun abonnement à Peritumia n’est prévu. Les coûts éventuels d’hébergement et des services externes, notamment les API IA, restent distincts.",
  ],
  [
    "À qui s’adresse Peritumia ?",
    "Aux avocats, juristes d’entreprise et autres professionnels du droit français qui souhaitent réunir recherche, analyse de pièces et rédaction dans un même espace de travail.",
  ],
  [
    "Faut-il un abonnement à une IA ?",
    "Le pilote utilise votre propre clé API OpenAI, Anthropic ou Mistral. Un abonnement à une application de chat ne fournit pas nécessairement un accès API. Les consommations sont facturées directement par le fournisseur choisi. La recherche Openlegi nécessite votre propre connexion MCP, mais pas de clé IA. La création de trames Word ne nécessite aucune clé IA.",
  ],
  [
    "Comment sont traités les documents ?",
    "Dans le pilote, les dossiers sont conservés dans une base locale. Les demandes et les extraits de pièces sélectionnés sont transmis au fournisseur IA choisi. Le mode temporaire évite leur conservation dans la base Peritumia ; Euro-Office conserve toutefois son propre cache de travail.",
  ],
  [
    "Puis-je utiliser Peritumia dès maintenant ?",
    "Oui, cette installation donne accès au pilote local, en mode test. La publication open source, la documentation d’auto-hébergement et l’accès distant font partie des prochaines étapes. Les comptes individuels et les cabinets peuvent être testés localement.",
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
          <a href="#approche">Notre approche</a>
          <a href="#questions">Questions fréquentes</a>
          <a href="/app" className="lp-button lp-nav-cta">
            Ouvrir l’application <ArrowUpRight size={17} aria-hidden="true" />
          </a>
        </nav>
      </header>

      <main id="contenu">
        <section className="lp-hero" aria-labelledby="hero-title">
          <div className="lp-hero-text">
            <p className="lp-eyebrow">L’IA pour le droit français</p>
            <h1 id="hero-title">
              Votre expertise,
              <br />
              une nouvelle dimension.
            </h1>
            <div className="lp-hero-aside">
              <p>
                Recherchez, analysez et rédigez dans un même espace. Votre
                pratique juridique, avec l’IA de votre choix.
              </p>
              <a href="/app" className="lp-button">
                Ouvrir l’application{" "}
                <ArrowUpRight size={18} aria-hidden="true" />
              </a>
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
            <p className="lp-eyebrow">Votre méthode reste la référence</p>
            <h2 id="approach-title">
              L’intelligence artificielle.
              <br />
              Le discernement humain.
            </h2>
            <p>
              Peritumia prépare le terrain. Vous choisissez les sources,
              orientez le raisonnement et validez chaque document.
            </p>
          </div>
          <div className="lp-principles">
            <article>
              <h3>Le contexte avant la réponse.</h3>
              <p>
                Rassemblez les pièces utiles, précisez les faits et définissez
                l’objectif. Le travail commence par votre dossier.
              </p>
            </article>
            <article>
              <h3>Des références à examiner.</h3>
              <p>
                Consultez les sources juridiques et retrouvez les passages cités
                dans vos pièces pour vérifier chaque argument.
              </p>
            </article>
            <article>
              <h3>La version finale vous appartient.</h3>
              <p>
                Révisez dans Euro-Office, retrouvez vos versions précédentes et
                exportez le document au format Word ou PDF.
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
            Connectez votre clé API et utilisez le fournisseur qui convient à
            votre pratique.
          </p>
          <ul aria-label="Fournisseurs IA compatibles">
            <li>OpenAI</li>
            <li>Anthropic</li>
            <li>Mistral</li>
          </ul>
          <p className="lp-provider-note">
            Les consommations IA sont facturées directement par votre
            fournisseur.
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
            Votre prochain dossier
            <br />
            commence ici.
          </h2>
          <p>Découvrez Peritumia dans le pilote local.</p>
          <a href="/app" className="lp-button">
            Ouvrir l’application <ArrowRight size={18} aria-hidden="true" />
          </a>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-footer-meta">
          <p>© {new Date().getFullYear()} Peritumia</p>
          <p>Droit français. Version de test locale.</p>
          <a href="#questions">
            À propos du pilote <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </div>
        <span className="lp-footer-brand" aria-hidden="true">
          Peritumia
        </span>
      </footer>
    </div>
  );
}
