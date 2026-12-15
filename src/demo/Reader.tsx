import { normalize } from "../normalizeSearch";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  CaretLeft,
  CaretRight,
  FileText,
  MagnifyingGlass,
  X,
} from "@phosphor-icons/react";
import { journeys, journeyHref } from "./journeys";
import { matters, type DemoMatter } from "./data";

export const formatDay = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export type Reading = {
  matter: DemoMatter;
  kind: "pieces" | "works";
  index: number;
  quote?: string;
};
export type Open = (reading: Reading) => void;

export function Dialog({
  label,
  close,
  children,
  variant,
}: {
  label: string;
  close: () => void;
  children: ReactNode;
  variant: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  // Close the native dialog before React detaches it so focus returns to its opener.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector("input")?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={"visit-dialog " + variant}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div>
        <header>
          <span>{label}</span>
          <button aria-label="Fermer" onClick={close}>
            <X size={19} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Sources({
  matter,
  refs,
  open,
}: {
  matter: DemoMatter;
  refs: number[];
  open: Open;
}) {
  return (
    <div className="visit-sources">
      <h3>Pièces citées</h3>
      {refs.map((n) => (
        <button
          key={n}
          onClick={() => open({ matter, kind: "pieces", index: n - 1 })}
        >
          <FileText size={17} />
          Pièce n° {n} · {matter.pieces[n - 1].title}
          <ArrowUpRight size={14} />
        </button>
      ))}
    </div>
  );
}

export function Reader({
  initial,
  close,
}: {
  initial: Reading;
  close: () => void;
}) {
  const [reading, show] = useState(initial);
  const [work, remember] = useState<Reading>();
  const { matter, kind, index, quote } = reading;
  const list = matter[kind],
    item = list[index];
  const title = useRef<HTMLHeadingElement>(null);
  const excerpt = useRef<HTMLElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    const area = title.current?.closest(".visit-scroll");
    if (area) area.scrollTop = 0;
    excerpt.current?.scrollIntoView({ block: "center" });
  }, [reading]);
  const start = quote ? item.body.indexOf(quote) : -1;
  return (
    <Dialog
      label={kind === "pieces" ? "Lecture de la pièce" : "Lecture du document"}
      variant="visit-reader"
      close={close}
    >
      <div className="visit-scroll">
        <div className="visit-reader-tools">
          {work ? (
            <button
              onClick={() => {
                show(work);
                remember(undefined);
              }}
            >
              <ArrowLeft size={16} />
              Retour au document
            </button>
          ) : (
            <a href={"#" + matter.id} onClick={close}>
              {matter.title}
              <ArrowUpRight size={15} />
            </a>
          )}
          {list.length > 1 && (
            <div>
              <button
                aria-label="Précédent"
                disabled={index === 0}
                onClick={() => show({ matter, kind, index: index - 1 })}
              >
                <CaretLeft size={16} />
              </button>
              {index + 1} / {list.length}
              <button
                aria-label="Suivant"
                disabled={index === list.length - 1}
                onClick={() => show({ matter, kind, index: index + 1 })}
              >
                <CaretRight size={16} />
              </button>
            </div>
          )}
        </div>
        <article>
          <span>
            {kind === "pieces"
              ? "Pièce n° " + (index + 1)
              : "Document de travail"}{" "}
            · {formatDay(item.date)}
          </span>
          <h2 tabIndex={-1} ref={title}>
            {item.title}
          </h2>
          <div className="visit-prose">
            {quote && start >= 0 ? (
              <>
                {item.body.slice(0, start)}
                <mark ref={excerpt}>{quote}</mark>
                {item.body.slice(start + quote.length)}
              </>
            ) : (
              item.body
            )}
          </div>
          {kind === "works" && (
            <Sources
              matter={matter}
              refs={matter.works[index].refs}
              open={(file) => {
                remember(reading);
                show(file);
              }}
            />
          )}
        </article>
      </div>
    </Dialog>
  );
}

type Result = {
  title: string;
  description: string;
  index: string;
  route: string;
  file?: Reading;
};
const searchable: Result[] = matters.flatMap((matter) => {
  const { id, title, reference, area, client, court, docket } = matter;
  const info = [title, reference, area, client, court, docket].join(" ");
  const results: Result[] = [
    {
      title,
      description: "Dossier · " + reference,
      index: normalize(info + " " + matter.summary),
      route: id,
    },
  ];
  for (const kind of ["pieces", "works"] as const) {
    matter[kind].forEach((item, index) =>
      results.push({
        title: item.title,
        description:
          (kind === "pieces" ? "Pièce n° " + (index + 1) : "Document") +
          " · " +
          title,
        index: normalize(
          [
            info,
            kind === "pieces" ? "Pièce n° " + (index + 1) : "Document",
            item.title,
            item.body,
          ].join(" "),
        ),
        route: id,
        file: { matter, kind, index },
      }),
    );
  }
  matter.questions.forEach((q, i) =>
    results.push({
      title: q.question,
      description: "Assistant · " + title,
      index: normalize(
        [
          info,
          q.question,
          q.answer,
          q.action,
          ...q.reasoning.flatMap(({ title, text, source, evidence }) => [
            title,
            text,
            source?.label.replace("art. ", "article "),
            source?.rule,
            evidence?.quote,
          ]),
        ].join(" "),
      ),
      route: id + "/assistant/" + (i + 1),
    }),
  );
  matter.requests.forEach(({ label, provider, received }, i) =>
    results.push({
      title: label,
      description: "Suivi client · " + title,
      index: normalize(
        [info, label, provider, received ? "Reçu" : "En attente"].join(" "),
      ),
      route: id + "/client/" + (i + 1),
    }),
  );
  matter.deadlines.forEach((d, i) =>
    results.push({
      title: d.title,
      description: "Échéance · " + title,
      index: normalize(
        info + " " + d.title + " " + d.detail + " " + d.assignee,
      ),
      route: id + "/echeances/" + (i + 1),
    }),
  );
  return results;
});

for (const item of journeys) {
  const matter = matters.find((m) => m.id === item.matter)!;
  searchable.push({
    title: item.title,
    description: "Parcours · " + matter.title,
    index: normalize(
      [item.title, item.group, item.detail, item.keywords, matter.title].join(
        " ",
      ),
    ),
    route: "parcours/" + item.slug,
  });
}

export function Finder({
  open,
  close,
  pages,
}: {
  open: Open;
  close: () => void;
  pages: readonly (readonly [string, string, unknown])[];
}) {
  const [value, setValue] = useState("");
  const query = normalize(value);
  const words = query.split(" ");
  const destinations = pages.map(([route, title]) => ({
    route,
    title,
    description: "Navigation",
    index: normalize(title),
  }));
  const results = [...searchable, ...destinations].filter((r) =>
    value.trim()
      ? !!query && words.every((w) => r.index.includes(w))
      : r.description.startsWith("Dossier ·"),
  );
  function choose(result: Result) {
    close();
    if (result.file) open(result.file);
    else location.hash = result.route;
  }
  return (
    <Dialog
      label="Recherche dans tout l’espace"
      variant="visit-finder"
      close={close}
    >
      <div
        className="visit-scroll"
        onKeyDown={(event) => {
          if (
            event.nativeEvent.isComposing ||
            event.altKey ||
            event.metaKey ||
            event.ctrlKey ||
            !["ArrowDown", "ArrowUp"].includes(event.key)
          )
            return;
          const elements = [
            ...event.currentTarget.querySelectorAll<HTMLElement>(
              "input,button.visit-result",
            ),
          ];
          const index = elements.indexOf(event.target as HTMLElement);
          if (index < 0 || elements.length < 2) return;
          event.preventDefault();
          elements[
            (index + (event.key === "ArrowDown" ? 1 : -1) + elements.length) %
              elements.length
          ]?.focus();
        }}
      >
        <label className="visit-field">
          <MagnifyingGlass size={19} />
          <input
            type="search"
            autoComplete="off"
            spellCheck={false}
            aria-label="Recherche locale"
            placeholder="Dossier, pièce, article…"
            aria-describedby="finder-guide"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (
                !event.nativeEvent.isComposing &&
                event.key === "Enter" &&
                results[0]
              )
                choose(results[0]);
            }}
          />
        </label>
        <div id="finder-guide">↑ ↓ Parcourir · Entrée pour ouvrir</div>
        <div className="visit-results" key={query}>
          {!value.trim() && (
            <a
              className="visit-link visit-search-demo"
              href={journeyHref("recherche-locale")}
              onClick={close}
            >
              Essayer la recherche sémantique locale <ArrowUpRight size={15} />
            </a>
          )}
          <p role="status">
            {!results.length
              ? "Aucun résultat. Essayez un nom ou une référence."
              : value.trim()
                ? results.length + " résultat" + (results.length > 1 ? "s" : "")
                : "Dossiers du cabinet"}
          </p>
          {results.map((r) => (
            <button
              key={r.route + r.description + r.title}
              className="visit-result"
              onClick={() => choose(r)}
            >
              <span>
                {r.title}
                <small>{r.description}</small>
              </span>
              <ArrowUpRight size={16} />
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
