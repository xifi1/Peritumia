import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, MagnifyingGlass } from "@phosphor-icons/react";
import {
  officialCitation,
  officialCollections,
  officialLink,
  officialQuery,
  type OfficialCollection,
  type OfficialRecord,
  type OfficialResults,
} from "../shared/official-sources";
import { api } from "./api";
import { Busy, focusRow, Modal } from "./components";
import { useInputDraft } from "./inputDrafts";
import type { Matter } from "./types";
import "./judilibre.css";

// Keep the preview and the date in the exported citation in the same zone.
const consulted = (timestamp: string) =>
  new Date(timestamp).toLocaleString("fr-FR", { timeZone: "Europe/Paris" }) +
  " (Paris)";

type Props = {
  matterId: string;
  matters: Matter[];
  temporary: boolean;
  create?: (content: string, title: string, mid: string) => Promise<boolean>;
};

export default function OfficialSources({
  matterId,
  matters,
  temporary,
  create,
}: Props) {
  const [values, set] = useState({
    collection: "bofip" as OfficialCollection,
    query: "",
  });
  const [reviewed, confirm] = useState(false);
  const [results, list] = useState<OfficialResults>();
  const [error, fail] = useState("");
  const [working, work] = useState(false);
  const [record, open] = useState<OfficialRecord>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  function edit(next: typeof values) {
    active.current?.abort();
    work(false);
    set(next);
    confirm(false);
    list(undefined);
    open(undefined);
    fail("");
  }
  const autosave = useInputDraft(
    temporary || !create ? null : "search:official",
    matterId,
    values,
    edit,
  );
  const info = officialCollections[values.collection];
  const parsed = officialQuery.safeParse({ ...values, reviewed: true });
  const valid = parsed.success;
  const query = useRef<HTMLInputElement>(null);
  async function search() {
    if (!reviewed || working || !valid || !autosave.ready) return;
    confirm(false);
    fail("");
    list(undefined);
    work(true);
    const c = new AbortController();
    active.current = c;
    try {
      const data = await api<OfficialResults>(
        "/official-sources/search",
        { ...values, reviewed: true },
        "POST",
        c.signal,
      );
      if (c.signal.aborted) return;
      if (
        data.collection !== values.collection ||
        data.query !== parsed.data.query ||
        data.records.some((r) => officialLink(data.collection, r.url) !== r.url)
      )
        throw new Error(
          "La source reçue ne correspond pas au portail demandé.",
        );
      list(data);
    } catch (e) {
      if (!c.signal.aborted) fail((e as Error).message);
    } finally {
      if (!c.signal.aborted) work(false);
    }
  }
  return (
    <section className="judi-search" aria-label="Publications officielles">
      <form
        className="source-search"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <fieldset disabled={working || !autosave.ready}>
          <legend className="judi-hidden">
            Recherche de publication officielle
          </legend>
          <div className="judi-credentials">
            <label>
              Fonds documentaire
              <select
                value={values.collection}
                onChange={(e) => {
                  edit({
                    collection: e.target.value as OfficialCollection,
                    query: "",
                  });
                  query.current?.focus();
                }}
              >
                {Object.entries(officialCollections).map(([v, d]) => (
                  <option key={v} value={v}>
                    {d.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {info.label}
              <input
                ref={query}
                maxLength={128}
                placeholder={info.example}
                value={values.query}
                onChange={(e) => edit({ ...values, query: e.target.value })}
              />
            </label>
          </div>
          <div className="judi-line">
            <p className="judi-hint">{info.hint}</p>
            <a
              className="judi-link"
              target="_blank"
              rel="noopener noreferrer"
              href={info.portal}
            >
              Ouvrir {info.title}
              <ArrowUpRight size={14} />
            </a>
          </div>
          {!!values.query.trim() && !valid && (
            <p className="judi-hint">
              Format attendu, par exemple {info.example}.
            </p>
          )}
          <div className="judi-line official-query">
            <label className="search-toggle">
              <input
                type="checkbox"
                checked={reviewed}
                onChange={(e) => confirm(e.target.checked)}
              />
              La requête à transmettre à {info.title} ne contient aucune donnée
              confidentielle.
            </label>
            <button
              type="submit"
              className="primary"
              disabled={!valid || !reviewed}
            >
              <MagnifyingGlass size={16} />
              Rechercher
            </button>
          </div>
          {autosave.status}
        </fieldset>
      </form>
      {working && <Busy text={"Consultation de " + info.title + "…"} />}
      {error && (
        <p role="alert" className="judi-alert" ref={focusRow} tabIndex={-1}>
          {error}
        </p>
      )}
      {results && (
        <>
          <p className="judi-meta" role="status" ref={focusRow} tabIndex={-1}>
            {results.records.length
              ? results.records.length +
                " publication" +
                (results.records.length > 1 ? "s" : "")
              : "Aucune publication trouvée"}{" "}
            · {info.title} · {consulted(results.checkedAt)}
          </p>
          {results.records.map((source) => (
            <article className="judi-hit" key={source.url}>
              <h4>
                <button type="button" onClick={() => open(source)}>
                  {source.title}
                </button>
              </h4>
              {source.date && <p className="judi-meta">{source.date}</p>}
              {source.snippet && <p>{source.snippet}</p>}
              <div className="judi-actions">
                <button
                  type="button"
                  className="secondary"
                  onClick={() => open(source)}
                >
                  {source.text ? "Lire et citer" : "Consulter la référence"}
                </button>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="judi-link"
                >
                  Source officielle <ArrowUpRight size={14} />
                </a>
              </div>
            </article>
          ))}
          {record && (
            <OfficialReader
              {...{ results, record, matterId, matters, create, temporary }}
              close={() => open(undefined)}
            />
          )}
        </>
      )}
    </section>
  );
}

function OfficialReader({
  results,
  record,
  matterId,
  matters,
  create,
  temporary,
  close,
}: Props & {
  results: OfficialResults;
  record: OfficialRecord;
  close: () => void;
}) {
  const [mid, target] = useState(matterId);
  const [selection, select] = useState("");
  const body = useRef<HTMLTextAreaElement>(null);
  const link = useRef<HTMLAnchorElement>(null);
  const [verified, confirm] = useState(false);
  const [working, work] = useState(false);
  const [error, fail] = useState("");
  useEffect(() => {
    const field = body.current;
    (field ?? link.current)?.focus();
    if (!field) return;
    const update = () => {
      if (document.activeElement !== field) return;
      select(
        field.value.slice(field.selectionStart, field.selectionEnd).trim(),
      );
    };
    field.addEventListener("select", update);
    field.addEventListener("selectionchange", update);
    return () => {
      field.removeEventListener("select", update);
      field.removeEventListener("selectionchange", update);
    };
  }, []);
  // Blurring a read-only textarea can emit another selection event for
  // the same range. Only a change of excerpt invalidates the review.
  useEffect(() => {
    confirm(false);
    fail("");
  }, [selection]);
  const info = officialCollections[results.collection];
  const citation = officialCitation(results, record, selection);
  const allowed = !mid || matters.some((m) => m.id === mid);
  async function save() {
    if (!citation || !verified || !create || working || !allowed) return;
    work(true);
    fail("");
    try {
      if (
        await create(
          citation,
          (info.title + " — " + record.title).slice(0, 120),
          mid,
        )
      )
        close();
      else
        fail(
          "La création n’a pas abouti. Vérifiez le dossier de destination avant de réessayer.",
        );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      work(false);
    }
  }
  return (
    <Modal
      title={"Référence " + info.title}
      wide
      closeDisabled={working}
      onClose={() => {
        if (!working) close();
      }}
    >
      <div className="judi-reader">
        <header>
          <h3>{record.title}</h3>
          <p className="judi-meta">
            {record.date && record.date + " · "}Consulté le{" "}
            {consulted(results.checkedAt)}
          </p>
        </header>
        <a
          ref={link}
          target="_blank"
          rel="noopener noreferrer"
          href={record.url}
          className="judi-link"
        >
          Lire la publication officielle <ArrowUpRight size={14} />
        </a>
        {record.text ? (
          <>
            <p className="judi-hint">
              Aperçu en texte simple, sans les tableaux ni la mise en page.{" "}
              {record.truncated && "Texte tronqué. "}Vérifiez la version et le
              contexte sur le portail.
              {create &&
                " Sélectionnez un passage pour l’inclure dans la citation."}
            </p>
            <textarea
              readOnly
              disabled={working}
              className={
                record.text.length < 240
                  ? "judi-decision judi-short"
                  : "judi-decision"
              }
              aria-label="Paragraphes de la publication"
              value={record.text}
              ref={body}
            />
            {selection && create && (
              <p className="judi-notice" role="status">
                {selection.length > 1500
                  ? "Réduisez la sélection à 1 500 caractères maximum."
                  : "Extrait choisi · « " + selection + " »"}
              </p>
            )}
          </>
        ) : (
          <>
            {record.snippet && <p>{record.snippet}</p>}
            <p className="judi-hint">
              Le portail fournit une notice. Seules la référence, les dates et
              l’adresse officielle seront reprises.
            </p>
          </>
        )}
        {create && (
          <>
            <label>
              Dossier de destination
              <select
                value={mid}
                disabled={working}
                onChange={(e) => {
                  target(e.target.value);
                  confirm(false);
                  fail("");
                }}
              >
                <option value="">Sans dossier</option>
                {matters.map((m) => (
                  <option value={m.id} key={m.id}>
                    {m.title}
                  </option>
                ))}
              </select>
            </label>
            {!allowed && <p role="alert">Sélectionnez un dossier ouvert.</p>}
            {temporary && (
              <p className="judi-notice">
                Le document restera temporaire jusqu’à son enregistrement.
              </p>
            )}
            <label className="search-toggle">
              <input
                type="checkbox"
                disabled={working}
                checked={verified}
                onChange={(e) => confirm(e.target.checked)}
              />
              J’ai vérifié la référence et sa version sur le portail officiel.
            </label>
            {error && (
              <p
                role="alert"
                className="judi-alert"
                tabIndex={-1}
                ref={focusRow}
              >
                {error}
              </p>
            )}
            <div className="judi-actions">
              <button
                className="primary"
                disabled={!citation || !verified || working || !allowed}
                onClick={() => void save()}
              >
                Créer un document de citation
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
