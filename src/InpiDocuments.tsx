import { useEffect, useRef, useState } from "react";
import type {
  PDFDocumentProxy,
  PDFDocumentLoadingTask,
  RenderTask,
} from "pdfjs-dist";
import { Busy, Modal } from "./components";
import { api } from "./api";
import { useInpiStatus, inpiEnvironments } from "./InpiSettings";
import type {
  InpiDocument,
  InpiDocumentsResult,
  InpiImportedPiece,
  InpiEnvironment,
  InpiImportResult,
} from "../shared/inpi";
import "./company-search.css";

type Props = {
  matterId: string;
  siren: string;
  readOnly: boolean;
  onChange: (piece: InpiImportResult["piece"]) => void;
  onSettings: () => void;
};
type Preview = {
  doc: InpiDocument;
  environment: InpiEnvironment;
  stored?: string;
};
const kinds = { act: "Acte", accounts: "Comptes annuels" };
const stamp = (doc: InpiDocument) =>
  (doc.date || doc.closingDate || doc.updatedAt || "").slice(0, 10);
const date = (v: string) => v.slice(0, 10).split("-").reverse().join("/");
const same = (a: InpiDocument, b: InpiDocument) =>
  a.id === b.id && a.kind === b.kind;
const requestBody = ({ doc, environment }: Preview) => ({
  id: doc.id,
  kind: doc.kind,
  environment,
  consent: true,
});
const normalize = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export default function InpiDocuments(props: Props) {
  return (
    <CompanyDocuments key={props.matterId + "/" + props.siren} {...props} />
  );
}

function CompanyDocuments({
  matterId,
  siren,
  readOnly,
  onChange,
  onSettings,
}: Props) {
  const { status, placeholder } = useInpiStatus();
  const base =
    "/matters/" +
    encodeURIComponent(matterId) +
    "/companies/" +
    encodeURIComponent(siren) +
    "/inpi";
  const [list, setList] = useState<InpiDocumentsResult>();
  const [archive, setArchive] = useState<InpiImportedPiece[]>([]);
  const [revision, refresh] = useState(0);
  const [archiveError, setArchiveError] = useState("");
  const [kind, setKind] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [query, setQuery] = useState("");
  const [preview, setPreview] = useState<Preview>();
  const [pending, setPending] = useState<Preview>();
  const [busy, setBusy] = useState<"search" | "import">();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const invalidDates = !!from && !!to && from > to;
  const visible =
    list?.documents.filter((doc) => {
      const value = stamp(doc);
      return (
        (!kind || doc.kind === kind) &&
        (!from || value >= from) &&
        (!to || (!!value && value <= to)) &&
        normalize([doc.title, doc.id, kinds[doc.kind]].join(" ")).includes(
          normalize(query),
        )
      );
    }) ?? [];
  const load = useRef<AbortController | null>(null);
  useEffect(() => () => load.current?.abort(), []);
  useEffect(() => {
    const c = new AbortController();
    setArchiveError("");
    api<InpiImportedPiece[]>(base + "/pieces", undefined, "GET", c.signal)
      .then((items) => {
        if (!c.signal.aborted) setArchive(items);
      })
      .catch((e) => {
        if (!c.signal.aborted) setArchiveError(e.message);
      });
    return () => c.abort();
  }, [base, revision]);
  function clearFilters() {
    setFrom("");
    setTo("");
    setKind("");
    setQuery("");
  }
  async function consult() {
    if (!status?.configured || busy) return;
    setBusy("search");
    setError("");
    setNotice("");
    setList(undefined);
    clearFilters();
    const c = new AbortController();
    load.current = c;
    try {
      const response = await api<InpiDocumentsResult>(
        base + "/documents",
        { environment: status.environment, consent: true },
        "POST",
        c.signal,
      );
      if (c.signal.aborted) return;
      if (
        response.environment !== status.environment ||
        response.documents.some((d) => d.siren !== siren)
      )
        throw new Error(
          "La liste reçue ne correspond pas à cette entreprise ou à cet environnement.",
        );
      setList(response);
    } catch (e) {
      if (!c.signal.aborted) setError((e as Error).message);
    } finally {
      load.current = null;
      setBusy(undefined);
    }
  }
  function confirmImport(item: Preview) {
    setPreview(undefined);
    setError("");
    setNotice("");
    setPending(item);
  }
  async function file() {
    if (!pending || busy || readOnly) return;
    setBusy("import");
    setError("");
    try {
      const { piece, duplicate } = await api<InpiImportResult>(
        base + "/import",
        requestBody(pending),
      );
      setList(
        (old) =>
          old && {
            ...old,
            documents: old.documents.map((doc) =>
              same(doc, pending.doc) ? { ...doc, pieceId: piece.id } : doc,
            ),
          },
      );
      setPending(undefined);
      setNotice(
        (duplicate
          ? "Cette pièce figure déjà dans le dossier."
          : "Pièce importée dans le dossier.") +
          " " +
          (piece.number ? "N° " + piece.number + " · " : "") +
          piece.name +
          (piece.pages.some((p) => p.text.trim())
            ? ""
            : " · Aucun texte reconnu. Consultez le PDF conservé."),
      );
      refresh((n) => n + 1);
      onChange(piece);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(undefined);
    }
  }
  return (
    <section className="inpi-documents" aria-label={"Documents INPI " + siren}>
      <header className="company-line">
        <h3>Actes et comptes INPI</h3>
        <button type="button" className="text-button" onClick={onSettings}>
          Paramètres INPI
        </button>
      </header>
      {archiveError && (
        <p role="alert" className="company-error">
          Pièces conservées indisponibles. {archiveError}{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => refresh((n) => n + 1)}
          >
            Réessayer
          </button>
        </p>
      )}
      {archive.length > 0 && (
        <details className="inpi-archive">
          <summary>PDF conservés au dossier · {archive.length}</summary>
          <p className="company-help">
            Lecture locale, sans nouvelle consultation de l’INPI.
          </p>
          {archive.map((doc) => (
            <div
              key={[doc.environment, doc.kind, doc.id, doc.pieceId].join("/")}
              className="company-line"
            >
              <span>
                {doc.number && "N° " + doc.number + " · "}
                {doc.title}
                <small>
                  {inpiEnvironments[doc.environment]} · Importé le{" "}
                  {date(doc.importedAt)}
                </small>
              </span>
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setPreview({
                    doc,
                    environment: doc.environment,
                    stored: doc.pieceId,
                  })
                }
              >
                Relire le PDF conservé
              </button>
            </div>
          ))}
        </details>
      )}
      {list &&
        archive.some(
          (saved) =>
            saved.environment === list.environment &&
            !list.documents.some((doc) => same(doc, saved)),
        ) && (
          <p className="company-caution">
            Une référence conservée ne figure plus dans la liste publique.
            Vérifiez son statut auprès de l’INPI avant toute diffusion.
          </p>
        )}
      {!status ? (
        placeholder
      ) : !status.configured ? (
        <p className="company-help">
          L’accès aux documents publics nécessite une connexion INPI configurée
          dans les paramètres de cet espace.
        </p>
      ) : (
        <>
          <p className="company-help">
            La consultation transmet le SIREN {siren} à l’INPI. L’aperçu et
            l’import demandent le PDF choisi. Seuls les documents publics sont
            proposés.
          </p>
          {status.environment === "sandbox" && (
            <p className="company-caution">
              Préproduction INPI · Documents d’essai uniquement.
            </p>
          )}
          <button
            type="button"
            className="secondary"
            disabled={!!busy}
            onClick={() => void consult()}
          >
            {list
              ? "Actualiser les documents INPI"
              : "Consulter les documents INPI"}
          </button>
          {busy === "search" && (
            <Busy text="Consultation des documents INPI…" />
          )}
        </>
      )}
      {error && !pending && (
        <p role="alert" className="company-error">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      {list &&
        (list.documents.length === 0 ? (
          <p role="status">
            Aucun document public trouvé pour cette entreprise.
          </p>
        ) : (
          <>
            <div className="inpi-filters">
              <label>
                Type de document
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="">Tous les types</option>
                  <option value="act">Actes</option>
                  <option value="accounts">Comptes annuels</option>
                </select>
              </label>
              <label>
                Filtrer les documents INPI
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Titre ou référence"
                />
              </label>
              <label>
                Du
                <input
                  type="date"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                />
              </label>
              <label>
                Au
                <input
                  type="date"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                />
              </label>
            </div>
            <div className="company-line">
              <span className="company-help">
                {visible.length} / {list.documents.length} documents · Date du
                document ou, à défaut, de clôture ou de mise à jour
              </span>
              <button
                type="button"
                className="text-button"
                onClick={clearFilters}
              >
                Effacer les filtres
              </button>
            </div>
            {invalidDates ? (
              <p className="company-error" role="alert">
                La date de début est postérieure à la date de fin.
              </p>
            ) : !visible.length ? (
              <p>Aucun document ne correspond à ces filtres.</p>
            ) : (
              <div className="inpi-list">
                {visible.map((doc) => {
                  const item = { doc, environment: list.environment };
                  return (
                    <article key={doc.kind + "/" + doc.id}>
                      <strong>{doc.title}</strong>
                      <p className="company-help">
                        {kinds[doc.kind]}
                        {doc.date && " · Document du " + date(doc.date)}
                        {doc.closingDate &&
                          " · Clôture le " + date(doc.closingDate)}
                        {doc.updatedAt &&
                          " · Mis à jour le " + date(doc.updatedAt)}
                      </p>
                      <div className="company-controls">
                        {doc.pieceId ? (
                          <>
                            <span>Déjà au dossier</span>
                            <button
                              type="button"
                              className="secondary"
                              aria-label={"Relire le PDF de " + doc.title}
                              onClick={() =>
                                setPreview({ ...item, stored: doc.pieceId })
                              }
                            >
                              Relire le PDF
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="secondary"
                              aria-label={"Aperçu de " + doc.title}
                              onClick={() => setPreview(item)}
                            >
                              Aperçu
                            </button>
                            {!readOnly && (
                              <button
                                type="button"
                                className="primary"
                                aria-label={"Importer " + doc.title}
                                onClick={() => confirmImport(item)}
                              >
                                Importer
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        ))}
      {preview && (
        <PdfPreview
          item={preview}
          base={base}
          onClose={() => setPreview(undefined)}
          onImport={
            readOnly || preview.stored
              ? undefined
              : () => confirmImport(preview)
          }
        />
      )}
      {pending && (
        <Modal
          title="Importer une pièce INPI"
          onClose={() => {
            if (!busy) {
              setPending(undefined);
              setError("");
            }
          }}
        >
          <div className="inpi-modal">
            <strong>{pending.doc.title}</strong>
            {pending.environment === "sandbox" && (
              <p className="company-caution">
                Préproduction INPI · Vous allez ajouter un document d’essai au
                dossier.
              </p>
            )}
            <p>
              Le PDF de l’entreprise {siren} sera demandé à l’INPI, puis
              conservé avec le texte extrait dans les pièces de ce dossier. Les
              personnes autorisées à consulter le dossier y auront accès.
            </p>
            {error && (
              <p role="alert" className="company-error">
                {error}
              </p>
            )}
            <div className="company-controls">
              <button
                type="button"
                className="secondary"
                disabled={!!busy}
                onClick={() => {
                  setPending(undefined);
                  setError("");
                }}
              >
                Annuler
              </button>
              <button
                type="button"
                className="primary"
                disabled={!!busy || readOnly}
                onClick={() => void file()}
              >
                {busy ? "Import en cours…" : "Confirmer l’import"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

function PdfPreview({
  item,
  base,
  onClose,
  onImport,
}: {
  item: Preview;
  base: string;
  onClose: () => void;
  onImport?: () => void;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [error, setError] = useState("");
  const [drawing, setDrawing] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = new AbortController();
    let task: PDFDocumentLoadingTask | undefined;
    async function load() {
      const url =
        "/api" +
        base +
        (item.stored
          ? "/pieces/" + encodeURIComponent(item.stored)
          : "/preview");
      const response = await fetch(url, {
        method: item.stored ? "GET" : "POST",
        headers: {
          "x-peritumia-client": "local",
          ...(!item.stored ? { "Content-Type": "application/json" } : {}),
        },
        body: item.stored ? undefined : JSON.stringify(requestBody(item)),
        signal: c.signal,
      });
      if (!response.ok)
        throw new Error(
          (await response.json()).error || "La lecture de ce PDF a échoué.",
        );
      if (
        !response.headers
          .get("content-type")
          ?.toLowerCase()
          .startsWith("application/pdf")
      )
        throw new Error("Le document reçu n’est pas un PDF.");
      const [binary, reader, worker] = await Promise.all([
        response.arrayBuffer(),
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
      ]);
      if (c.signal.aborted) return;
      reader.GlobalWorkerOptions.workerSrc = worker.default;
      task = reader.getDocument({
        data: new Uint8Array(binary),
        useWorkerFetch: false,
        stopAtErrors: true,
      });
      const file = await task.promise;
      if (!c.signal.aborted) setPdf(file);
    }
    void load().catch((e) => {
      if (!c.signal.aborted)
        setError(task ? "Ce fichier PDF ne peut pas être affiché." : e.message);
    });
    return () => {
      c.abort();
      void task?.destroy().catch(() => {});
    };
  }, [item, base]);
  useEffect(() => {
    if (!pdf) return;
    let current = true;
    let render: RenderTask | undefined;
    setDrawing(true);
    void pdf
      .getPage(page)
      .then(async (sheet) => {
        const node = canvas.current;
        if (!current || !node) return;
        const natural = sheet.getViewport({ scale: 1 });
        const viewport = sheet.getViewport({
          scale: 2300 / Math.max(natural.width, natural.height),
        });
        node.width = Math.ceil(viewport.width);
        node.height = Math.ceil(viewport.height);
        render = sheet.render({ canvas: node, viewport });
        await render.promise;
        if (current) setDrawing(false);
      })
      .catch(() => {
        if (current) setError("Cette page du PDF ne peut pas être affichée.");
      });
    return () => {
      current = false;
      render?.cancel();
    };
  }, [pdf, page]);
  return (
    <Modal title="Aperçu du document INPI" wide onClose={onClose}>
      <div className="inpi-modal">
        <strong>
          {item.doc.title} · {inpiEnvironments[item.environment]}
        </strong>
        {item.stored && (
          <p className="company-help">PDF conservé dans le dossier</p>
        )}
        {error ? (
          <p className="company-error" role="alert">
            {error}
          </p>
        ) : !pdf ? (
          <Busy text="Ouverture du PDF…" />
        ) : (
          <>
            <div className="company-line">
              <div className="company-controls">
                <button
                  type="button"
                  className="secondary"
                  disabled={page <= 1 || drawing}
                  onClick={() => setPage(page - 1)}
                >
                  Précédente
                </button>
                <span>
                  {page} / {pdf.numPages}
                </span>
                <button
                  type="button"
                  className="secondary"
                  disabled={page >= pdf.numPages || drawing}
                  onClick={() => setPage(page + 1)}
                >
                  Suivante
                </button>
              </div>
              <label>
                Zoom
                <select
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                >
                  <option value={1}>Largeur de page</option>
                  <option value={1.5}>150 %</option>
                  <option value={2}>200 %</option>
                </select>
              </label>
            </div>
            <div className="inpi-sheet" key={page} aria-busy={drawing}>
              {drawing && <Busy text="Affichage de la page…" />}
              <canvas
                ref={canvas}
                hidden={drawing}
                aria-label={"Page " + page + " du PDF INPI"}
                style={{ width: zoom * 100 + "%" }}
              />
            </div>
          </>
        )}
        <div className="company-controls">
          <button type="button" className="secondary" onClick={onClose}>
            Fermer l’aperçu
          </button>
          {!error && onImport && pdf && (
            <button type="button" className="primary" onClick={onImport}>
              Importer ce document
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
