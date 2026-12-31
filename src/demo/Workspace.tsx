import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ArrowRight,
  ArrowUpRight,
  Buildings,
  CalendarBlank,
  ChartBar,
  CaretLeft,
  CaretRight,
  FileText,
  Files,
  FolderOpen,
  House,
  List,
  BookOpen,
  LockSimple,
  MagnifyingGlass,
  PlayCircle,
  Path,
  Scales,
  SidebarSimple,
  Sparkle,
} from "@phosphor-icons/react";
import { MatterList } from "../MatterList";
import { matters } from "./data";
import { Practice, SourcesDirectory } from "./CabinetViews";
import { journeys, journeyHref } from "./journeys";
import { JourneyBrowser } from "./JourneyBrowser";
import {
  Assistant,
  calendar,
  DateTile,
  Documents,
  LawReference,
  MatterPage,
  Schedule,
} from "./Matter";
import { Dialog, Finder, Reader, type Open, type Reading } from "./Reader";

const Library = lazy(() => import("./Library"));
const active = matters.filter((m) => !m.closedAt);
const pieces = matters.flatMap((m) => m.pieces.map(() => ({ matterId: m.id })));
const pages = [
  ["accueil", "Vue d’ensemble", House],
  ["parcours", "Parcours du cabinet", Path],
  ["pilotage", "Pilotage", ChartBar],
  ["assistant", "Assistant juridique", Sparkle],
  ["modeles", "Modèles juridiques", Files],
  ["dossiers", "Mes dossiers", FolderOpen],
  ["documents", "Mes documents", FileText],
  ["sources", "Sources juridiques", BookOpen],
  ["echeancier", "Échéancier", CalendarBlank],
] as const;
const hash = () => location.hash.slice(1);
function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

function Home({ open, ready }: { open: Open; ready: boolean }) {
  const [index, select] = useState(0);
  const matter = matters[index];
  const item = matter.questions[0];
  const sources = item.reasoning.flatMap(({ source }) =>
    source ? [source] : [],
  );
  const decision = sources.find((s) => s.url.includes("/juri/"));
  const law = sources.find((s) => s !== decision);
  return (
    <div className="home-content">
      <div className="home-intro">
        <div>
          <h1>Votre espace de travail</h1>
          <p className="home-introduction">
            Explorez les dossiers fictifs du Cabinet des Alizés au 12 décembre
            2026. Les analyses sont préparées à l’avance et ne constituent pas
            une consultation personnalisée.
          </p>
        </div>
        <a className="visit-action" href="#parcours">
          <Path size={18} /> Essayer les {journeys.length} parcours{" "}
          <ArrowRight size={16} />
        </a>
      </div>
      <section className="visit-feature" aria-label="Analyse du dossier">
        <div className="visit-meta">
          <span>
            <Scales size={17} />
            Question de droit
          </span>
          <a href={"#" + matter.id}>
            {matter.title}
            <ArrowUpRight size={14} />
          </a>
        </div>
        <div aria-live="polite">
          <h2>{item.question}</h2>
          <p>{item.answer}</p>
          <div className="visit-citations">
            {law && <LawReference source={law} disabled={!ready} />}
            {decision && <LawReference source={decision} disabled={!ready} />}
          </div>
        </div>
        <div className="visit-feature-actions">
          <a className="visit-action" href={"#" + matter.id + "/assistant/1"}>
            Lire l’analyse
            <ArrowRight size={16} />
          </a>
          <button
            disabled={!ready}
            className="visit-link"
            onClick={() =>
              open({ matter, kind: "works", index: item.work - 1 })
            }
          >
            <FileText size={16} />
            {matter.works[item.work - 1].title}
            <ArrowUpRight size={15} />
          </button>
          <div>
            <button
              disabled={!ready}
              aria-label="Question précédente"
              onClick={() =>
                select((index + matters.length - 1) % matters.length)
              }
            >
              <CaretLeft size={16} />
            </button>
            {index + 1} / {matters.length}
            <button
              disabled={!ready}
              aria-label="Question suivante"
              onClick={() => select((index + 1) % matters.length)}
            >
              <CaretRight size={16} />
            </button>
          </div>
        </div>
      </section>
      <div className="home-bottom">
        <section className="recent-section">
          <div className="section-heading">
            <h2>Vos dossiers récents</h2>
            <a href="#dossiers" className="text-button">
              Voir les dossiers
              <ArrowRight size={15} />
            </a>
          </div>
          {active.map((m) => (
            <a key={m.id} href={"#" + m.id} className="recent-row">
              <span className="folder-tile">
                <FolderOpen size={20} />
              </span>
              <span>
                <strong>{m.title}</strong>
                <small>
                  {m.area} · {m.pieces.length} pièces
                </small>
              </span>
              <CaretRight size={15} />
            </a>
          ))}
        </section>
        <section>
          <div className="section-heading">
            <h2>Prochaines échéances</h2>
            <a
              href="#echeancier"
              aria-label="Voir l’échéancier"
              className="text-button"
            >
              <ArrowRight size={17} />
            </a>
          </div>
          {calendar.slice(0, 3).map((d) => (
            <a
              key={d.m.id + d.number}
              className="brief-row"
              href={"#" + d.m.id + "/echeances/" + d.number}
            >
              <DateTile date={d.date} />
              <span>
                {d.title}
                <small>{d.m.client}</small>
              </span>
              <CaretRight size={15} />
            </a>
          ))}
        </section>
      </div>
    </div>
  );
}

function Directory({ closed }: { closed: boolean }) {
  const [filter, setFilter] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="matter-directory">
      <div className="directory-heading">
        <h1>Mes dossiers</h1>
        <a className="visit-link" href={journeyHref("connecteurs")}>
          Classer un message <ArrowUpRight size={16} />
        </a>
      </div>
      <MatterList
        matters={matters}
        pieces={pieces}
        readOnly
        showClosed={closed}
        setShowClosed={(v) => {
          location.hash = v ? "dossiers/clos" : "dossiers";
        }}
        filter={filter}
        setFilter={setFilter}
        searchRef={ref}
        onMatter={(id) => {
          location.hash = id;
        }}
      />
    </div>
  );
}

export default function DemoWorkspace() {
  // Only navigation tokens live in the fragment. Search and previews stay in memory.
  const path = useSyncExternalStore(subscribe, hash, () => "");
  const [id, section = "", number] = path.split("/");
  const matter = matters.find((m) => m.id === id);
  const [page, title] =
    pages.find(
      ([key]) =>
        key ===
        (matter ? (section === "assistant" ? "assistant" : "dossiers") : id),
    ) ?? pages[0];
  const [menu, setMenu] = useState(false);
  const [collapsed, collapse] = useState(false);
  const [finder, search] = useState(false);
  const [ready, setReady] = useState(false);
  const shortcut =
    ready && (/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K");
  const [reading, open] = useState<Reading>();
  const main = useRef<HTMLElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector("dialog[open]")) search(true);
      }
    }
    window.addEventListener("keydown", onKey);
    // Keep native links usable in the static page. Enable buttons and show
    // the shortcut only once React and the keyboard listener are ready.
    setReady(true);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    setMenu(false);
    search(false);
    const kind =
      section === "pieces"
        ? "pieces"
        : section === "travaux"
          ? "works"
          : undefined;
    const index = Number(number) - 1;
    if (matter && kind && matter[kind][index]) {
      open({ matter, kind, index });
      return;
    }
    open(undefined);
    const frame = requestAnimationFrame(() => {
      if (!main.current) return;
      // Changing a filter, question or point of comparison keeps keyboard
      // focus on that same control when it survives the route change.
      if (
        main.current.contains(document.activeElement) &&
        document.activeElement?.matches(
          ".visit-prompts select, .visit-prompts a, .visit-issues button[aria-pressed], .segmented button, .visit-lab *",
        )
      )
        return;
      window.scrollTo({ top: 0, behavior: "instant" });
      if (path) main.current.focus({ preventScroll: true });
      main.current
        .querySelector('[data-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
    });
    return () => cancelAnimationFrame(frame);
  }, [path, matter, section, number]);

  const sidebar = (
    <div className="visit-side">
      <a className="visit-brand" href="#accueil" onClick={() => setMenu(false)}>
        Peritumia<small>Démo</small>
      </a>
      <div className="visit-cabinet">
        <Buildings size={20} />
        <span>
          Cabinet des Alizés<small>Données fictives</small>
        </span>
      </div>
      <nav aria-label="Navigation principale" onClick={() => setMenu(false)}>
        <p>Espace de travail</p>
        {pages.map(([key, label, Icon]) => (
          <a
            href={
              "#" +
              (key === "assistant" && matter ? matter.id + "/assistant" : key)
            }
            key={key}
            aria-current={key === page ? "page" : undefined}
            aria-label={label}
          >
            <Icon size={19} />
            {label}
            {key === "dossiers" && <small>{active.length}</small>}
          </a>
        ))}
        <p>Dossiers récents</p>
        {active.map((m) => (
          <a
            href={"#" + m.id}
            key={m.id}
            aria-current={m === matter ? "location" : undefined}
          >
            <FolderOpen size={17} />
            <span>{m.title.split(/ · | c\. /)[0]}</span>
          </a>
        ))}
      </nav>
      <div className="visit-exit">
        <a href="/fonctionnalites#sommaire">
          <PlayCircle size={18} />
          Fonctionnalités
        </a>
        <a href="/#installation">
          <ArrowUpRight size={18} />
          {import.meta.env.MODE === "public-site"
            ? "Installer Peritumia"
            : "Votre installation"}
        </a>
        <a href="/licence">
          <BookOpen size={18} />
          Licence et sources
        </a>
        <a href="/confidentialite#demo">
          <LockSimple size={18} />
          Confidentialité
        </a>
        <a href="/" className="visit-mobile">
          <ArrowUpRight size={18} />
          Retour au site
        </a>
      </div>
    </div>
  );

  return (
    <div className={"visit desk" + (collapsed ? " visit-collapsed" : "")}>
      <a
        href="#visit-main"
        className="visit-skip"
        onClick={(e) => {
          e.preventDefault();
          main.current?.focus();
        }}
      >
        Aller au contenu
      </a>
      <aside aria-label="Espace de démonstration">{sidebar}</aside>
      {menu && (
        <Dialog variant="visit-menu" label="Menu" close={() => setMenu(false)}>
          {sidebar}
        </Dialog>
      )}
      <main className="main" id="visit-main" ref={main} tabIndex={-1}>
        <header className="visit-top">
          <button
            disabled={!ready}
            className="visit-desktop"
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Développer le menu" : "Réduire le menu"}
            onClick={() => collapse(!collapsed)}
          >
            <SidebarSimple size={20} />
          </button>
          <button
            disabled={!ready}
            className="visit-mobile"
            aria-label="Ouvrir le menu"
            aria-haspopup="dialog"
            onClick={() => setMenu(true)}
          >
            <List size={21} />
          </button>
          <span className="visit-page">{title}</span>
          <a className="visit-mobile" href="#accueil">
            Peritumia<small>Démo</small>
          </a>
          <button
            disabled={!ready}
            className="visit-search"
            aria-label="Recherche dans tout l’espace"
            title={shortcut ? `Rechercher · ${shortcut}` : "Rechercher"}
            aria-haspopup="dialog"
            onClick={() => search(true)}
          >
            <MagnifyingGlass size={17} />
            <span>Tout l’espace</span>
            <kbd>{shortcut}</kbd>
          </button>
          <span className="visit-mode">
            {page === "parcours" ? (
              <>
                <Path size={15} />
                Simulation
              </>
            ) : (
              <>
                <LockSimple size={15} />
                Lecture seule
              </>
            )}
          </span>
          <a className="visit-return" href="/">
            Retour au site
            <ArrowUpRight size={15} />
          </a>
        </header>
        {page === "accueil" ? (
          <Home open={open} ready={ready} />
        ) : matter && page === "dossiers" ? (
          <MatterPage
            key={matter.id + "/" + section}
            matter={matter}
            section={section}
            row={Number(number)}
            open={open}
          />
        ) : (
          <div className="matter-journey">
            {page === "pilotage" && <Practice />}
            {page === "sources" && <SourcesDirectory />}
            {page === "parcours" && <JourneyBrowser slug={section} />}
            {page === "dossiers" && <Directory closed={section === "clos"} />}
            {page === "documents" && <Documents kind="works" open={open} />}
            {page === "echeancier" && <Schedule />}
            {page === "assistant" && (
              <Assistant
                matter={matter ?? active[0]}
                row={Number(number)}
                open={open}
              />
            )}
            {page === "modeles" && (
              <Suspense fallback={<p role="status">Chargement des modèles…</p>}>
                <Library id={section} />
              </Suspense>
            )}
          </div>
        )}
      </main>
      {finder && (
        <Finder pages={pages} close={() => search(false)} open={open} />
      )}
      {reading && (
        <Reader
          key={path}
          initial={reading}
          close={() => {
            open(undefined);
            if (
              matter &&
              number &&
              (section === "pieces" || section === "travaux")
            )
              location.replace("#" + matter.id + "/" + section);
          }}
        />
      )}
    </div>
  );
}
