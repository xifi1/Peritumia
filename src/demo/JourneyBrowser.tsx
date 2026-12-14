import { lazy, Suspense, useState, useRef } from "react";
import {
  ArrowClockwise,
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CaretRight,
  FolderOpen,
  Path,
} from "@phosphor-icons/react";
import { matters } from "./data";
import { journeyHref, journeys, type DemoJourney } from "./journeys";

const Journey = lazy(() => import("./Journey"));
const groups = [...new Set(journeys.map((item) => item.group))];

export function RelatedJourneys({
  matter,
  section,
}: {
  matter: string;
  section: string;
}) {
  const related = journeys.filter(
    (item) =>
      item.matter === matter &&
      (section === "apercu" ||
        (section === "client" && item.group === "Échanges avec le client") ||
        (section === "analyse" && item.group === "Contrats et avenants") ||
        (section === "echeances" && item.slug === "connecteurs") ||
        (section === "pieces" &&
          ["recherche-locale", "declencheurs"].includes(item.slug)) ||
        (section === "travaux" &&
          [
            "jurisprudence-word",
            "publications",
            "prefacturation",
            "agents",
          ].includes(item.slug))),
  );
  if (!related.length) return null;
  return (
    <nav className="visit-related" aria-label="Parcours du dossier">
      <span>
        <Path size={17} /> À essayer
      </span>
      {related.map((item) => (
        <a key={item.slug} href={journeyHref(item.slug)}>
          {item.title}
          <ArrowUpRight size={14} />
        </a>
      ))}
    </nav>
  );
}

function JourneyIndex() {
  return (
    <div className="visit-index">
      <h1>Parcours du cabinet</h1>
      <p className="visit-introduction">
        Essayez les {journeys.length} parcours sur les dossiers fictifs du
        Cabinet des Alizés. Le bouton « Recommencer » réinitialise vos choix.
        Utilisez uniquement des données fictives.
      </p>
      <div className="visit-index-groups">
        {groups.map((group) => (
          <section key={group}>
            <h2>{group}</h2>
            <div>
              {journeys
                .filter((item) => item.group === group)
                .map((item) => (
                  <a key={item.slug} href={journeyHref(item.slug)}>
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.detail}</small>
                    </span>
                    <CaretRight size={16} aria-hidden="true" />
                  </a>
                ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function OpenJourney({ item }: { item: DemoJourney }) {
  const [reset, restart] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const matter = matters.find((m) => m.id === item.matter)!;
  const index = journeys.indexOf(item);
  const next = journeys[index + 1];
  return (
    <div className="visit-run">
      <div className="visit-trail">
        <a className="visit-link" href="#parcours">
          <ArrowLeft size={16} />
          Tous les parcours
        </a>
        <span>
          {index + 1} / {journeys.length}
        </span>
        <button
          className="visit-link"
          onClick={() => {
            restart((n) => n + 1);
            title.current?.focus();
          }}
        >
          <ArrowClockwise size={16} />
          Recommencer
        </button>
      </div>
      <h1 ref={title} tabIndex={-1}>
        {item.title}
      </h1>
      <div className="visit-run-context">
        <a className="visit-link" href={"#" + matter.id}>
          <FolderOpen size={16} />
          {matter.title}
          <ArrowUpRight size={14} />
        </a>
        <span>
          Simulation locale · Utilisez uniquement des données fictives
        </span>
      </div>
      <Suspense fallback={<p role="status">Ouverture du parcours…</p>}>
        <Journey key={reset} slug={item.slug} />
      </Suspense>
      <div className="visit-trail visit-continue">
        <a
          href={"/fonctionnalites#exemple/" + item.slug}
          className="visit-link"
        >
          Exemple du catalogue <ArrowUpRight size={15} />
        </a>
        <a
          href={next ? journeyHref(next.slug) : "#parcours"}
          className="visit-link"
        >
          {next ? <>Suite · {next.title}</> : "Revoir les parcours"}
          <ArrowRight size={16} />
        </a>
      </div>
    </div>
  );
}

export function JourneyBrowser({ slug }: { slug: string }) {
  const item = journeys.find((entry) => entry.slug === slug);
  return item ? <OpenJourney key={item.slug} item={item} /> : <JourneyIndex />;
}
