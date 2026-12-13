import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Modal } from "./components";
import { useInputDraft } from "./inputDrafts";
import { api } from "./api";
import type { RedactionArea, ReviewedRedaction } from "../shared/pdf-redaction";
import type { DeliverySource } from "../shared/matter-delivery";
import "./redact-pdf.css";

type Point = { x: number; y: number };
type Preview = { page: number; total: number; image: string };
const corners = (a: Point, b: Point, page: number): RedactionArea => ({
  page,
  left: Math.min(a.x, b.x),
  right: Math.max(a.x, b.x),
  top: Math.min(a.y, b.y),
  bottom: Math.max(a.y, b.y),
});

export default function RedactPdf({
  matterId,
  base,
  file,
  recipient,
  kind,
  previous,
  onClose,
  onAccept,
}: {
  matterId: string;
  base: string;
  file: DeliverySource;
  recipient: string;
  kind: ReviewedRedaction["kind"];
  previous?: ReviewedRedaction;
  onClose: () => void;
  onAccept: (value: ReviewedRedaction) => void;
}) {
  const path = base + "/pieces/" + file.id + "/redaction";
  const [page, setPage] = useState(1);
  const [preview, setPreview] = useState<Preview>();
  const [areas, setAreas] = useState<RedactionArea[]>(
    previous?.recipient === recipient && previous.kind === kind
      ? previous.areas
      : [],
  );
  const [drag, setDrag] = useState<{ start: Point; end: Point }>();
  const pointer = useRef<number | null>(null);
  const [manual, setManual] = useState(["", "", "", ""]);
  const [candidate, setCandidate] = useState<{ url: string; sha256: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [recipientId, setRecipientId] = useState("");
  useEffect(() => {
    let active = true;
    void crypto.subtle
      .digest("SHA-256", new TextEncoder().encode(recipient))
      .then((hash) => {
        if (active)
          setRecipientId(btoa(String.fromCharCode(...new Uint8Array(hash))));
      });
    return () => {
      active = false;
    };
  }, [recipient]);
  const draft = useInputDraft(
    recipientId
      ? ["redaction", file.id, file.revision, kind, recipientId].join(":")
      : null,
    matterId,
    { areas, manual, page },
    (saved) => {
      setAreas(saved.areas);
      setManual(saved.manual);
      setPage(saved.page);
      setCandidate(undefined);
    },
  );
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setPreview(undefined);
    setDrag(undefined);
    pointer.current = null;
    api<Preview>(
      path + "/page/" + page + "?revision=" + encodeURIComponent(file.revision),
      undefined,
      undefined,
      controller.signal,
    )
      .then((p) => {
        if (!controller.signal.aborted) setPreview(p);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [path, file.revision, page]);
  useEffect(
    () => () => {
      if (candidate) URL.revokeObjectURL(candidate.url);
    },
    [candidate],
  );

  function point(e: PointerEvent<HTMLDivElement>): Point {
    const rect = e.currentTarget.getBoundingClientRect();
    const clamp = (n: number) => Math.min(1, Math.max(0, n));
    return {
      x: clamp((e.clientX - rect.left) / rect.width),
      y: clamp((e.clientY - rect.top) / rect.height),
    };
  }
  function add(area: RedactionArea) {
    if (areas.length >= 500) {
      setError("Limite de 500 zones par copie.");
      return;
    }
    if (area.left >= area.right || area.top >= area.bottom) return;
    setAreas((old) => [...old, area]);
    setError("");
  }
  async function generate() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api" + path, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-peritumia-client": "local",
        },
        body: JSON.stringify({ revision: file.revision, areas }),
      });
      if (!response.ok)
        throw new Error(
          (await response.json()).error || "Création de la copie impossible.",
        );
      const sha256 = response.headers.get("X-Redaction-Sha256");
      if (!sha256) throw new Error("Empreinte de la copie indisponible.");
      setCandidate({ url: URL.createObjectURL(await response.blob()), sha256 });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const numbers = manual.map((value) =>
    value.trim() ? Number(value) / 100 : NaN,
  );
  const valid =
    numbers.every((n) => Number.isFinite(n) && n >= 0 && n <= 1) &&
    numbers[0] < numbers[2] &&
    numbers[1] < numbers[3];
  return (
    <Modal
      title="Préparer une copie expurgée"
      wide
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="piece-form redaction-editor">
        {draft.status}
        <p>
          Pièce n° {file.number} · {file.label} · Destinataire : {recipient}
        </p>
        {candidate ? (
          <>
            <p>
              Relisez toutes les pages du PDF destiné à {recipient} avant de le
              sélectionner.
            </p>
            <a href={candidate.url} download="Copie-expurgee.pdf">
              Télécharger le PDF pour relecture
            </a>
            <iframe src={candidate.url} title="Copie expurgée à relire" />
            <div className="modal-footer">
              <button
                type="button"
                className="secondary"
                onClick={() => setCandidate(undefined)}
              >
                Modifier les zones
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => {
                  void draft.clear();
                  onAccept({
                    recipient,
                    kind,
                    areas,
                    sha256: candidate.sha256,
                  });
                }}
              >
                Utiliser cette copie relue
              </button>
            </div>
          </>
        ) : (
          <>
            <p>
              Tracez un rectangle sur les mentions à masquer. Chaque page
              devient une image. Le texte sélectionnable, les annotations et les
              fichiers incorporés sont retirés de la copie.
            </p>
            {!preview && !error && <p role="status">Chargement de la page…</p>}
            {preview?.page === page && (
              <fieldset disabled={busy || !recipientId || !draft.ready}>
                <div className="delivery-actions redaction-nav">
                  <button
                    type="button"
                    className="secondary"
                    disabled={page === 1}
                    onClick={() => setPage((n) => n - 1)}
                  >
                    Page précédente
                  </button>
                  <span>
                    Page {page} sur {preview.total}
                  </span>
                  <button
                    type="button"
                    className="secondary"
                    disabled={page === preview.total}
                    onClick={() => setPage((n) => n + 1)}
                  >
                    Page suivante
                  </button>
                </div>
                <div
                  className="redaction-page"
                  onPointerDown={(e) => {
                    if (
                      busy ||
                      e.button !== 0 ||
                      !e.isPrimary ||
                      pointer.current !== null
                    )
                      return;
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    pointer.current = e.pointerId;
                    const p = point(e);
                    setDrag({ start: p, end: p });
                  }}
                  onPointerMove={(e) => {
                    if (pointer.current === e.pointerId) {
                      const end = point(e);
                      setDrag((d) => d && { ...d, end });
                    }
                  }}
                  onPointerCancel={() => {
                    pointer.current = null;
                    setDrag(undefined);
                  }}
                  onPointerUp={(e) => {
                    if (drag && pointer.current === e.pointerId)
                      add(corners(drag.start, point(e), page));
                    pointer.current = null;
                    setDrag(undefined);
                  }}
                >
                  <img
                    src={"data:image/png;base64," + preview.image}
                    alt={"Aperçu de la page " + page}
                    draggable={false}
                  />
                  {[
                    ...areas.filter((a) => a.page === page),
                    ...(drag ? [corners(drag.start, drag.end, page)] : []),
                  ].map((a, i) => (
                    <span
                      key={i}
                      style={{
                        left: a.left * 100 + "%",
                        top: a.top * 100 + "%",
                        width: (a.right - a.left) * 100 + "%",
                        height: (a.bottom - a.top) * 100 + "%",
                      }}
                    />
                  ))}
                </div>
                <details>
                  <summary>Saisir une zone au clavier</summary>
                  <div className="redaction-fields">
                    {["Gauche", "Haut", "Droite", "Bas"].map((label, i) => (
                      <label key={label}>
                        {label} (%)
                        <input
                          type="number"
                          step="any"
                          min="0"
                          max="100"
                          value={manual[i]}
                          onChange={(e) =>
                            setManual((old) =>
                              old.map((v, j) => (i === j ? e.target.value : v)),
                            )
                          }
                        />
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="secondary"
                    disabled={!valid}
                    onClick={() => {
                      add(
                        corners(
                          { x: numbers[0], y: numbers[1] },
                          { x: numbers[2], y: numbers[3] },
                          page,
                        ),
                      );
                      setManual(["", "", "", ""]);
                    }}
                  >
                    Ajouter cette zone
                  </button>
                </details>
                {areas.map(
                  (a, i) =>
                    a.page === page && (
                      <button
                        type="button"
                        className="text-button"
                        key={i}
                        onClick={() =>
                          setAreas((old) => old.filter((_, n) => n !== i))
                        }
                      >
                        Retirer la zone {i + 1} de la page {page}
                      </button>
                    ),
                )}
              </fieldset>
            )}
            {error && <p role="alert">{error}</p>}
            <div className="modal-footer">
              <span>
                {areas.length} zone{areas.length !== 1 ? "s" : ""} à masquer
              </span>
              <button
                type="button"
                className="primary"
                disabled={
                  !areas.length ||
                  !preview ||
                  busy ||
                  !recipientId ||
                  !draft.ready
                }
                onClick={() => void generate()}
              >
                {busy ? "Création en cours…" : "Générer le PDF à relire"}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
