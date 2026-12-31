import { normalize } from "../normalizeSearch";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CaretRight,
  CheckCircle,
  ClockCounterClockwise,
  FileText,
  Files,
  FolderOpen,
  ListBullets,
  MagnifyingGlass,
  Scales,
  Sparkle,
} from "@phosphor-icons/react";
import { journeyHref } from "./journeys";
import { RelatedJourneys } from "./JourneyBrowser";
import { MatterBrief } from "../MatterBrief";
import {
  matters,
  type DemoMatter,
  type DemoIssue,
  type DemoQuestion,
} from "./data";
import { Dialog, Sources, formatDay, type Open } from "./Reader";

type Props = { matter: DemoMatter; open: Open };
const sections = [
  ["apercu", "Vue d’ensemble"],
  ["pieces", "Pièces"],
  ["travaux", "Travaux"],
  ["analyse", "Analyse"],
  ["echeances", "Échéances"],
  ["client", "Suivi client"],
  ["chronologie", "Chronologie"],
] as const;

function Excerpts({ matter, issue, open }: Props & { issue: DemoIssue }) {
  return (
    <div className="visit-excerpts">
      {[issue.left, issue.right].map(({ piece, quote }) => (
        <button
          key={piece}
          onClick={() =>
            open({ matter, kind: "pieces", index: piece - 1, quote })
          }
        >
          <span>
            <FileText size={16} />
            Pièce n° {piece} · {matter.pieces[piece - 1].title}
            <ArrowUpRight size={14} />
          </span>
          <q>
            {quote
              .split(/(\d{1,2} novembre 2026|\d{1,2} \d{3} (?:€|euros))/g)
              .map((text, i) => (i % 2 ? <mark key={i}>{text}</mark> : text))}
          </q>
        </button>
      ))}
    </div>
  );
}

function Analysis({ matter, open, row }: Props & { row: number }) {
  const selected = matter.issues[row - 1] ? row - 1 : 0;
  const issue = matter.issues[selected];
  return (
    <section className="visit-analysis">
      <h2>Questions de droit</h2>
      <div className="visit-questions">
        {matter.questions.map(({ question }, i) => (
          <a key={question} href={"#" + matter.id + "/assistant/" + (i + 1)}>
            <Sparkle size={16} />
            {question}
            <ArrowRight size={16} />
          </a>
        ))}
      </div>
      <h2>Comparaison des pièces</h2>
      <div className="visit-issues" data-selected={!!matter.issues[row - 1]}>
        <div role="group" aria-label="Écarts à examiner">
          <h3>
            Écarts à examiner <small>{matter.issues.length}</small>
          </h3>
          {matter.issues.map((item, i) => (
            <button
              key={item.title}
              aria-pressed={i === selected}
              onClick={() => {
                location.hash = matter.id + "/analyse/" + (i + 1);
              }}
            >
              {item.title.split(" · ")[0]}
              <CaretRight size={15} />
            </button>
          ))}
        </div>
        <article aria-live="polite">
          <h3>{issue.title}</h3>
          <Excerpts matter={matter} issue={issue} open={open} />
          <p>{issue.comment}</p>
        </article>
      </div>
    </section>
  );
}

export function Documents({
  matter,
  kind,
  open,
}: {
  matter?: DemoMatter;
  kind: ReadingKind;
  open: Open;
}) {
  const [query, filter] = useState("");
  const terms = normalize(query).split(" ");
  const documents = (matter ? [matter] : matters)
    .flatMap((m) => m[kind].map((doc, index) => ({ doc, m, index })))
    .filter(({ doc, m, index }) => {
      const search = normalize(
        [
          m.title,
          kind === "pieces" ? "Pièce n° " + (index + 1) : "",
          doc.title,
          doc.body,
        ].join(" "),
      );
      return terms.every((term) => search.includes(term));
    });
  if (!matter) documents.sort((a, b) => b.doc.date.localeCompare(a.doc.date));
  const Heading = matter ? "h2" : "h1";
  return (
    <>
      <div className="visit-heading">
        <Heading>
          {matter
            ? kind === "pieces"
              ? "Pièces du dossier"
              : "Travaux du dossier"
            : "Mes documents"}
        </Heading>
        <label className="visit-field">
          <MagnifyingGlass size={18} />
          <input
            autoComplete="off"
            spellCheck={false}
            type="search"
            aria-label="Filtrer par titre ou contenu"
            placeholder="Titre ou contenu…"
            value={query}
            onChange={(event) => filter(event.target.value)}
          />
        </label>
      </div>
      <div className="visit-list">
        {documents.map(({ doc, m, index }) => (
          <button
            key={m.id + index}
            className="brief-row"
            onClick={() => open({ matter: m, kind, index })}
          >
            {kind === "pieces" ? <Files size={20} /> : <FileText size={20} />}
            <span>
              {kind === "pieces" && "Pièce n° " + (index + 1) + " · "}
              {doc.title}
              <small>
                {!matter && m.title + " · "}
                {formatDay(doc.date)}
              </small>
            </span>
            <CaretRight size={15} />
          </button>
        ))}
        {!documents.length && (
          <p role="status">
            Aucun résultat.{" "}
            <button className="visit-link" onClick={() => filter("")}>
              Effacer la recherche
            </button>
          </p>
        )}
      </div>
    </>
  );
}
type ReadingKind = "pieces" | "works";

export const calendar = matters
  .flatMap((m) => m.deadlines.map((d, i) => ({ ...d, m, number: i + 1 })))
  .sort((a, b) => a.date.localeCompare(b.date));
export function DateTile({ date }: { date: string }) {
  return (
    <time className="visit-date" dateTime={date}>
      <strong>{Number(date.slice(8))}</strong>
      {new Date(date + "T12:00:00").toLocaleDateString("fr-FR", {
        month: "short",
      })}
    </time>
  );
}
export function Schedule({
  matter,
  row,
}: {
  matter?: DemoMatter;
  row?: number;
}) {
  const items = calendar.filter((d) => !matter || d.m === matter);
  return (
    <>
      {matter ? (
        <h2>Échéances du dossier</h2>
      ) : (
        <div className="visit-heading">
          <h1>Échéancier</h1>
          <a className="visit-link" href={journeyHref("connecteurs")}>
            Examiner une date Outlook <ArrowUpRight size={16} />
          </a>
        </div>
      )}
      <div className="visit-list">
        {items.map(({ m, number, title, date, assignee, detail }) => (
          <article
            className="visit-line"
            data-selected={matter && row === number}
            key={m.id + number}
          >
            <DateTile date={date} />
            <div>
              <h3>{title}</h3>
              <p>{detail}</p>
              <small>
                {formatDay(date)} · {assignee}
              </small>
              {!matter && (
                <a
                  className="visit-link"
                  href={"#" + m.id + "/echeances/" + number}
                >
                  {m.title}
                  <ArrowUpRight size={14} />
                </a>
              )}
            </div>
          </article>
        ))}
        {!items.length && <p>Ce dossier n’a plus d’échéance en cours.</p>}
      </div>
    </>
  );
}

function Followup({ matter, row }: { matter: DemoMatter; row: number }) {
  return (
    <>
      <h2>Suivi client</h2>
      <div className="visit-list">
        {matter.requests.map(({ label, provider, received }, i) => (
          <article
            className="visit-line"
            data-selected={row === i + 1}
            key={label}
          >
            {received ? (
              <CheckCircle size={20} />
            ) : (
              <ClockCounterClockwise size={20} />
            )}
            <div>
              <h3>{label}</h3>
              <small>
                {provider} · {received ? "Reçu" : "En attente"}
              </small>
            </div>
          </article>
        ))}
        {!matter.requests.length && <p>Aucune demande en attente.</p>}
      </div>
    </>
  );
}

function Overview({ matter, open }: Props) {
  return (
    <>
      <div className="visit-summary">
        <p>{matter.summary}</p>
        <button
          className="visit-action"
          onClick={() => {
            location.hash = matter.id + "/analyse";
          }}
        >
          Voir les analyses
          <ArrowRight size={16} />
        </button>
      </div>
      <MatterBrief
        today="2026-12-12"
        dates={matter.deadlines.map((d, i) => ({
          id: String(i + 1),
          title: d.title,
          dueDate: d.date,
          assigneeName: d.assignee,
        }))}
        pending={matter.requests.flatMap((r, i) =>
          r.received ? [] : [{ ...r, id: String(i + 1) }],
        )}
        pieces={matter.pieces.map((p, i) => ({
          id: String(i + 1),
          number: i + 1,
          name: p.title,
          createdAt: p.date,
        }))}
        onPiece={(piece) =>
          open({ matter, kind: "pieces", index: piece.number - 1 })
        }
        works={matter.works.map((w, index) => ({
          id: String(index),
          title: w.title,
          kind: "Document",
          updatedAt: w.date,
          open: () => open({ matter, kind: "works", index }),
        }))}
        onSelect={(section, row) => {
          location.hash = matter.id + "/" + section + (row ? "/" + row : "");
        }}
      />
    </>
  );
}

function Timeline({ matter, open }: Props) {
  const entries = (["pieces", "works"] as const)
    .flatMap((kind) =>
      matter[kind].map((item, index) => ({ item, kind, index })),
    )
    .sort((a, b) => a.item.date.localeCompare(b.item.date));
  return (
    <>
      <h2>Chronologie du dossier</h2>
      <div className="visit-list">
        {entries.map(({ item, kind, index }) => (
          <button
            className="brief-row"
            onClick={() => open({ matter, kind, index })}
            key={kind + index}
          >
            <DateTile date={item.date} />
            <span>
              {item.title}
              <small>
                {kind === "pieces"
                  ? "Pièce n° " + (index + 1)
                  : "Document de travail"}{" "}
                · {formatDay(item.date)}
              </small>
            </span>
            <CaretRight size={15} />
          </button>
        ))}
      </div>
    </>
  );
}

export function MatterPage({
  matter,
  open,
  section,
  row,
}: Props & { section: string; row: number }) {
  const [menu, setMenu] = useState(false);
  const tab = sections.find(([key]) => key === section)?.[0] ?? "apercu";
  const active = ["apercu", "pieces", "analyse"].includes(tab)
    ? "analyse"
    : tab;
  function go(id: string) {
    setMenu(false);
    location.hash = matter.id + (id === "apercu" ? "" : "/" + id);
  }
  return (
    <div
      className="standard-content matter-journey matter-space"
      data-overview={tab === "apercu"}
    >
      <div className="matter-trail">
        <a
          className="visit-link"
          href={matter.closedAt ? "#dossiers/clos" : "#dossiers"}
        >
          <ArrowLeft size={16} />
          Tous les dossiers
        </a>
        <span>{matter.reference}</span>
        {matter.closedAt && <strong>Dossier clos</strong>}
      </div>
      <div className="matter-title">
        <span className="matter-symbol">
          <FolderOpen size={22} />
        </span>
        <div>
          <h1>{matter.title}</h1>
          <p>
            {[
              matter.client,
              matter.area,
              matter.court,
              matter.docket && "RG " + matter.docket,
            ]
              .filter(Boolean)
              .map((text) => (
                <span key={text}>{text}</span>
              ))}
          </p>
        </div>
      </div>
      <nav className="matter-tabs" aria-label="Dans ce dossier">
        {sections.map(([key, label]) => (
          <button
            key={key}
            aria-current={tab === key ? "page" : undefined}
            data-compact={["apercu", "pieces", active].includes(key)}
            onClick={() => go(key)}
          >
            <span className="full-label">{label}</span>
            <span className="compact-label">
              {key === "apercu"
                ? "Aperçu"
                : key === "echeances"
                  ? "Délais"
                  : key === "client"
                    ? "Client"
                    : key === "chronologie"
                      ? "Dates"
                      : label}
            </span>
            {key === "pieces" && <small>{matter.pieces.length}</small>}
          </button>
        ))}
        <button
          className="brief-index"
          aria-label="Toutes les rubriques du dossier"
          aria-haspopup="dialog"
          onClick={() => setMenu(true)}
        >
          <ListBullets size={19} />
        </button>
      </nav>
      {menu && (
        <Dialog
          variant="visit-sections"
          label="Rubriques du dossier"
          close={() => setMenu(false)}
        >
          {sections.map(([key, label]) => (
            <button
              className="visit-result"
              key={key}
              aria-current={tab === key ? "page" : undefined}
              onClick={() => go(key)}
            >
              {label}
              <CaretRight size={15} />
            </button>
          ))}
          <a className="visit-result" href={"#" + matter.id + "/assistant"}>
            Assistant juridique
            <ArrowUpRight size={16} />
          </a>
        </Dialog>
      )}
      <RelatedJourneys matter={matter.id} section={tab} />
      <div className="matter-body">
        {tab === "apercu" && <Overview matter={matter} open={open} />}
        {tab === "analyse" && (
          <Analysis matter={matter} open={open} row={row} />
        )}
        {(tab === "pieces" || tab === "travaux") && (
          <Documents
            matter={matter}
            kind={tab === "pieces" ? "pieces" : "works"}
            open={open}
          />
        )}
        {tab === "echeances" && <Schedule matter={matter} row={row} />}
        {tab === "client" && <Followup matter={matter} row={row} />}
        {tab === "chronologie" && <Timeline matter={matter} open={open} />}
      </div>
    </div>
  );
}

type Authority = NonNullable<DemoQuestion["reasoning"][number]["source"]>;

export function LawReference({
  source,
  disabled = false,
}: {
  source: Authority;
  disabled?: boolean;
}) {
  const [visible, show] = useState(false);
  const publisher = source.url.startsWith("https://eur-lex.europa.eu/")
    ? "EUR-Lex"
    : "Légifrance";
  return (
    <>
      <button
        aria-haspopup="dialog"
        disabled={disabled}
        onClick={() => show(true)}
      >
        {source.url.includes("/juri/") ? (
          <Scales size={15} />
        ) : (
          <BookOpen size={15} />
        )}
        {source.label}
      </button>
      {visible && (
        <Dialog
          label="Source juridique"
          variant="visit-law"
          close={() => show(false)}
        >
          <div className="visit-scroll">
            <h2>{source.label}</h2>
            <p>{source.rule}</p>
            <a
              className="visit-link"
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              Lire sur {publisher} <ArrowUpRight size={15} />
            </a>
          </div>
        </Dialog>
      )}
    </>
  );
}

export function Assistant({ matter, open, row }: Props & { row: number }) {
  const index = matter.questions[row - 1] ? row - 1 : 0;
  const item = matter.questions[index];
  return (
    <>
      <h1>Assistant juridique</h1>
      <p className="visit-introduction">
        Dossiers fictifs et analyses préparées à l’avance. Aucun service d’IA
        n’est sollicité.
      </p>
      <div className="visit-chat">
        <div className="visit-prompts">
          <label>
            Dossier
            <select
              value={matter.id}
              onChange={(event) => {
                location.hash = event.target.value + "/assistant";
              }}
            >
              {matters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </label>
          <label className="visit-select-question">
            Question de droit
            <select
              value={index}
              onChange={(event) => {
                location.hash =
                  matter.id + "/assistant/" + (Number(event.target.value) + 1);
              }}
            >
              {matter.questions.map(({ question }, i) => (
                <option key={question} value={i}>
                  {question}
                </option>
              ))}
            </select>
          </label>
          {matter.questions.map(({ question }, i) => (
            <a
              key={question}
              aria-current={i === index ? "page" : undefined}
              href={"#" + matter.id + "/assistant/" + (i + 1)}
            >
              {question}
            </a>
          ))}
        </div>
        <article key={item.question}>
          <h2>{item.question}</h2>
          <div className="visit-answer-label">
            <Sparkle size={19} />
            Réponse enregistrée
          </div>
          <p className="visit-answer">{item.answer}</p>
          {item.reasoning.map(({ title, text, evidence, source }) => (
            <section className="visit-point" key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
              <div className="visit-citations">
                {source && <LawReference source={source} />}
                {evidence && (
                  <button
                    className="visit-proof"
                    aria-haspopup="dialog"
                    title={matter.pieces[evidence.piece - 1].title}
                    onClick={() =>
                      open({
                        matter,
                        kind: "pieces",
                        index: evidence.piece - 1,
                        quote: evidence.quote,
                      })
                    }
                  >
                    <FileText size={15} />
                    Pièce n° {evidence.piece}
                  </button>
                )}
              </div>
            </section>
          ))}
          <section className="visit-next">
            <h3>Suite à donner</h3>
            <p>{item.action}</p>
          </section>
        </article>
        <div className="visit-context">
          <div className="visit-sources">
            <h3>Document associé</h3>
            <button
              onClick={() =>
                open({ matter, kind: "works", index: item.work - 1 })
              }
            >
              <FileText size={17} />
              {matter.works[item.work - 1].title}
              <ArrowUpRight size={15} />
            </button>
          </div>
          <Sources matter={matter} refs={item.refs} open={open} />
          <a className="visit-link" href={"#" + matter.id}>
            Ouvrir le dossier
            <ArrowRight size={16} />
          </a>
        </div>
      </div>
    </>
  );
}
