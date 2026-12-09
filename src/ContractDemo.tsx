import { useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  FileText,
} from "@phosphor-icons/react";
import SiteFooter from "./SiteFooter";
import "./contract-demo.css";

// Prepared excerpts from the fictional comparison in tests/fixtures/qualification.
const changes = [
  {
    label: "Prix",
    title: "Le prix annuel augmente de 20 %.",
    prefix: "Prix annuel forfaitaire : ",
    a: "12 000 euros HT",
    b: "14 400 euros HT",
    suffix: ".",
  },
  {
    label: "Paiement",
    title: "Le délai de paiement double.",
    prefix: "Le paiement intervient ",
    a: "trente jours",
    b: "soixante jours",
    suffix: " après l’émission de la facture.",
  },
  {
    label: "Assistance",
    title: "Le délai d’intervention passe de 8 à 48 heures ouvrées.",
    prefix: "Le prestataire intervient sous ",
    a: "huit heures ouvrées",
    b: "quarante-huit heures ouvrées",
    suffix: " après signalement d’un incident bloquant.",
  },
  {
    label: "Responsabilité",
    title: "Le plafond de responsabilité baisse de 90 %.",
    prefix: "Le plafond global de responsabilité du prestataire est fixé à ",
    a: "12 000 euros",
    b: "1 440 euros",
    suffix: ".",
  },
  {
    label: "Fin du contrat",
    title: "Le préavis passe de 30 à 90 jours.",
    prefix:
      "Le client peut mettre fin au contrat à son échéance moyennant un préavis de ",
    a: "trente jours",
    b: "quatre-vingt-dix jours",
    suffix: ".",
  },
  {
    label: "Réversibilité",
    title: "La clause de restitution des données disparaît.",
    prefix: "",
    a: "À la fin du contrat, le prestataire remet gratuitement un export CSV des données dans les dix jours suivant la demande du client.",
    b: null,
    suffix: "",
  },
];

export function ComparisonPreview() {
  return (
    <a
      className="comparison-preview"
      href="/demo"
      aria-label="Explorer le dossier démo de comparaison de contrats"
    >
      <div className="preview-toolbar">
        <span>
          <FileText size={18} aria-hidden="true" />
          Dossier de démonstration
        </span>
        <ArrowUpRight size={19} aria-hidden="true" />
      </div>
      <div className="preview-sheet">
        <p className="lp-eyebrow">Contrat de prestation · Clause 1</p>
        <h2>Comparaison du prix annuel</h2>
        <div className="preview-prices">
          <div>
            <p>Version A · Référence</p>
            <strong>12 000 €</strong>
            <small> HT</small>
          </div>
          <div>
            <p>Version B · Proposition</p>
            <strong>14 400 €</strong>
            <small> HT</small>
          </div>
        </div>
      </div>
    </a>
  );
}

export default function ContractDemo() {
  const publicSite = import.meta.env.MODE === "public-site";
  const [index, setIndex] = useState(0);
  const change = changes[index];
  const heading = useRef<HTMLHeadingElement>(null);
  function openStep(next: number) {
    setIndex(next);
    requestAnimationFrame(() => heading.current?.focus());
  }
  return (
    <div className="lp demo">
      <a className="lp-skip" href="#dossier">
        Aller au dossier
      </a>
      <header className="lp-header">
        <a className="lp-wordmark" href="/" aria-label="Peritumia, accueil">
          Peritumia
        </a>
        <a className="lp-text-link" href="/">
          <ArrowLeft size={16} aria-hidden="true" /> Retour à l’accueil
        </a>
      </header>
      <main id="dossier" className="demo-main">
        <div className="demo-intro">
          <p className="lp-eyebrow">Dossier fictif · Démo guidée</p>
          <h1>Comparer deux contrats.</h1>
          <p>
            Un prestataire vous adresse une nouvelle version de son contrat.
            Parcourez les six changements et vérifiez chacun dans le texte des
            deux projets.
          </p>
        </div>
        <div className="demo-workspace">
          <aside className="demo-index" aria-label="Choisir une clause">
            <h2>Clauses modifiées</h2>
            <ol>
              {changes.map((item, i) => (
                <li key={item.label}>
                  <button
                    aria-pressed={i === index}
                    aria-controls="comparison"
                    onClick={() => setIndex(i)}
                  >
                    <span>{i + 1}.</span> {item.label}
                  </button>
                </li>
              ))}
            </ol>
            <select
              aria-label="Clause à comparer"
              aria-controls="comparison"
              value={index}
              onChange={(event) => setIndex(Number(event.target.value))}
            >
              {changes.map((item, i) => (
                <option value={i} key={item.label}>
                  {i + 1}. {item.label}
                </option>
              ))}
            </select>
          </aside>
          <section
            className="demo-reader"
            id="comparison"
            aria-labelledby="change-title"
          >
            <div>
              <p className="lp-eyebrow">
                Clause {index + 1} sur {changes.length} · {change.label}
              </p>
              <h2 id="change-title" ref={heading} tabIndex={-1} aria-live="polite">
                {change.title}
              </h2>
              <div className="demo-excerpts">
                {(["a", "b"] as const).map((version) => (
                  <article key={version}>
                    <h3>
                      {version === "a"
                        ? "Version A · Référence"
                        : "Version B · Proposition"}
                    </h3>
                    <p className="demo-date">
                      {version === "a"
                        ? "Projet du 1ᵉʳ juin 2026"
                        : "Projet du 15 juin 2026"}
                    </p>
                    {change[version] ? (
                      <blockquote>
                        {change.prefix}
                        <mark>{change[version]}</mark>
                        {change.suffix}
                      </blockquote>
                    ) : (
                      <p className="demo-absent">
                        Clause absente de la version B. Le texte passe de la
                        clause 5 à la clause 7.
                      </p>
                    )}
                  </article>
                ))}
              </div>
            </div>
            <div className="demo-controls">
              <button
                disabled={index === 0}
                onClick={() => openStep(index - 1)}
              >
                <ArrowLeft size={16} aria-hidden="true" /> Précédente
              </button>
              {index < changes.length - 1 ? (
                <button
                  className="lp-button"
                  onClick={() => openStep(index + 1)}
                >
                  Clause suivante <ArrowRight size={16} aria-hidden="true" />
                </button>
              ) : (
                <a className="lp-button" href={publicSite ? "/#installation" : "/app"}>
                  {publicSite ? "Installer Peritumia" : "Ouvrir l’application"}{" "}
                  <ArrowUpRight size={16} aria-hidden="true" />
                </a>
              )}
            </div>
          </section>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
