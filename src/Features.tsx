import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUp,
  MagnifyingGlass,
  PlayCircle,
  X,
} from "@phosphor-icons/react";
import SiteFooter from "./SiteFooter";
import SiteHeader, { SiteShortcuts } from "./SiteHeader";
import { normalize } from "./normalizeSearch";
import { featureCatalog, type Feature } from "./featureCatalog";
import { journeys } from "./demo/journeys";
import { useInitialAnchor } from "./useInitialAnchor";
import "./features.css";

const Viewer = lazy(() => import("./demo/ExampleViewer"));

type Group = { id: string; title: string; features: Feature[] };
const catalog = featureCatalog.flatMap<Feature>((group) => group.features);
const fragment = "#exemple/";
const journeyById = new Map<string, (typeof journeys)[number]>(
  journeys.map((journey) => [journey.slug, journey]),
);

function Contents({
  groups,
  query,
  filter,
  recentOnly,
  setRecentOnly,
}: {
  groups: Group[];
  query: string;
  filter: (q: string) => void;
  recentOnly: boolean;
  setRecentOnly: (next: boolean) => void;
}) {
  const [current, setCurrent] = useState<string>(featureCatalog[0].id);
  const input = useRef<HTMLInputElement>(null);
  const count = groups.reduce((sum, group) => sum + group.features.length, 0);
  function updateSearch(value: string, recent = recentOnly) {
    const directory = input.current?.closest(".features-directory");
    if (directory && directory.getBoundingClientRect().top < 0)
      directory.scrollIntoView({ block: "start" });
    filter(value);
    setRecentOnly(recent);
  }
  useEffect(() => {
    if (!groups.length) return;
    const headings = groups
      .map(({ id }) => document.getElementById(id)!)
      .reverse();
    function trackSection() {
      if (
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 1
      ) {
        // Several headings can share the last reachable scroll position.
        const linkedHeading = headings.find(
          (heading) => heading.id === window.location.hash.slice(1),
        );
        const top = linkedHeading?.getBoundingClientRect().top ?? -1;
        setCurrent(
          linkedHeading && top >= 0 && top < window.innerHeight
            ? linkedHeading.id
            : headings[0].id,
        );
        return;
      }
      const currentHeading = headings.find(
        (heading) =>
          heading.getBoundingClientRect().top <= window.innerHeight * 0.25,
      );
      setCurrent(currentHeading?.id ?? groups[0].id);
    }
    trackSection();
    window.addEventListener("scroll", trackSection, { passive: true });
    window.addEventListener("resize", trackSection);
    window.addEventListener("hashchange", trackSection);
    return () => {
      window.removeEventListener("scroll", trackSection);
      window.removeEventListener("resize", trackSection);
      window.removeEventListener("hashchange", trackSection);
    };
  }, [groups]);

  return (
    <nav
      id="sommaire"
      tabIndex={-1}
      className="features-contents"
      aria-label="Sommaire des fonctionnalités"
    >
      <div className="features-filter">
        <MagnifyingGlass size={18} />
        <input
          ref={input}
          id="catalogue-recherche"
          type="search"
          autoComplete="off"
          spellCheck={false}
          placeholder="Rechercher…"
          aria-label="Rechercher une fonctionnalité"
          value={query}
          onChange={(e) => updateSearch(e.target.value)}
        />
        {query && (
          <button
            aria-label="Effacer la recherche"
            onClick={() => {
              updateSearch("");
              input.current?.focus();
            }}
          >
            <X size={16} />
          </button>
        )}
      </div>
      <label className="features-recent">
        <input
          type="checkbox"
          checked={recentOnly}
          onChange={(e) => updateSearch(query, e.target.checked)}
        />
        Les {journeys.length} nouveautés de la bêta 10
      </label>
      <p role="status">
        {count} {count === 1 ? "démonstration" : "démonstrations"}
      </p>
      <ul>
        {groups.map(({ id, title, features }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={current === id ? "location" : undefined}
            >
              {title}
              <span aria-hidden="true">{features.length}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function Features() {
  useInitialAnchor();
  const [query, filter] = useState("");
  const [recentOnly, setRecentOnly] = useState(false);
  const [hash, setHash] = useState("");
  const fromCatalog = useRef(false);
  useEffect(() => {
    const changed = () => {
      setHash(location.hash);
      if (!location.hash.startsWith(fragment)) fromCatalog.current = false;
    };
    changed();
    window.addEventListener("hashchange", changed);
    return () => window.removeEventListener("hashchange", changed);
  }, []);
  const groups = useMemo(() => {
    const words = normalize(query).split(" ");
    return featureCatalog
      .map(({ id, title, features }) => ({
        id,
        title,
        features: features.filter((feature) => {
          const journey = journeyById.get(feature.id);
          if (recentOnly && !journey) return false;
          const description = normalize(
            [
              title,
              feature.title,
              feature.description,
              feature.preview,
              feature.id,
              journey?.title,
              journey?.keywords,
              "keywords" in feature ? feature.keywords : "",
            ].join(" "),
          );
          return words.every((word) => description.includes(word));
        }),
      }))
      .filter((group) => group.features.length);
  }, [query, recentOnly]);
  const selected = catalog.find((feature) => hash === fragment + feature.id);
  const matches = groups.flatMap((group) => group.features);
  const sequence = selected && !matches.includes(selected) ? catalog : matches;
  const openExample = () => {
    fromCatalog.current = true;
  };
  function closeExample() {
    if (fromCatalog.current) history.back();
    else if (selected) location.replace("#fonction-" + selected.id);
  }
  return (
    <div className="lp features-page">
      <SiteShortcuts />
      <SiteHeader onFeaturesPage />
      <main id="contenu" className="features-main" tabIndex={-1}>
        <div className="features-intro">
          <div>
            <h1>Les fonctionnalités de Peritumia</h1>
            <p>
              Explorez les {catalog.length} fonctionnalités sur des dossiers
              fictifs. Essayez un questionnaire client, comparez deux clauses ou
              vérifiez la portée d’un arrêt avant de le citer dans Word.
            </p>
            <a href="/demo" className="lp-text-link">
              Explorer Peritumia sans compte{" "}
              <ArrowRight size={17} aria-hidden="true" />
            </a>
          </div>
          <a
            className="features-preview"
            href="#exemple/comparaison"
            aria-haspopup="dialog"
            onClick={openExample}
          >
            <img
              className="features-backdrop"
              src="/landing/architecture-720.webp"
              alt=""
              width="720"
              height="480"
            />
            <img
              className="features-screen"
              src="/landing/analysis.webp"
              srcSet="/landing/analysis-720.webp 720w, /landing/analysis.webp 1440w"
              sizes="(max-width: 720px) 84vw, 40vw"
              width="1440"
              height="960"
              alt=""
            />
            <span>
              <PlayCircle size={20} /> Comparer un contrat et son avenant
            </span>
          </a>
        </div>
        <div className="features-directory">
          <Contents
            groups={groups}
            query={query}
            filter={filter}
            recentOnly={recentOnly}
            setRecentOnly={setRecentOnly}
          />
          <div className="features-groups">
            {!groups.length && (
              <div className="features-empty">
                <h2>Aucun résultat</h2>
                <p>Essayez « contrat », « audience » ou « veille ».</p>
                <button
                  className="lp-text-link"
                  onClick={() => {
                    filter("");
                    setRecentOnly(false);
                    document.getElementById("catalogue-recherche")?.focus();
                  }}
                >
                  Afficher toutes les fonctionnalités
                </button>
              </div>
            )}
            {groups.map(({ id, title, features }) => (
              <section key={id} aria-labelledby={id}>
                <div className="features-group-heading">
                  <h2 id={id} tabIndex={-1}>
                    {title}
                  </h2>
                  <a href="#sommaire" className="features-back">
                    <ArrowUp size={14} aria-hidden="true" /> Sommaire
                  </a>
                </div>
                <ul className="features-list">
                  {features.map((feature) => (
                    <li key={feature.id} id={"fonction-" + feature.id}>
                      <h3>{feature.title}</h3>
                      <p>{feature.description}</p>
                      <a
                        className="feature-demo"
                        aria-haspopup="dialog"
                        href={fragment + feature.id}
                        onClick={openExample}
                      >
                        <PlayCircle size={19} />
                        {feature.preview}
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />
      {selected && (
        <Suspense
          fallback={
            <p className="features-loading" role="status">
              Ouverture de la démonstration…
            </p>
          }
        >
          <Viewer
            feature={selected}
            sequence={sequence}
            close={closeExample}
            go={(id) => location.replace(fragment + id)}
          />
        </Suspense>
      )}
    </div>
  );
}
