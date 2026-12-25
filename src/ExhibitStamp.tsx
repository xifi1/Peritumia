import { useInputDraft } from "./inputDrafts";
import { useState, useEffect } from "react";
import type {
  DeliveryOverview,
  DeliverySource,
} from "../shared/matter-delivery";
import { stampPositions, type Stamp } from "../shared/exhibit-stamp";
import { Modal } from "./components";
import { api, uploadForm } from "./api";
import { downloadCaseFile } from "./CaseExport";
import "./litigation.css";

type Preview = { page: number; total: number; image: string };
const available = (f: DeliverySource) =>
  f.state === "attached" || f.state === "barreau";
export default function ExhibitStamp({
  matterId,
  readOnly,
  onClose,
}: {
  matterId: string;
  readOnly: boolean;
  onClose: () => void;
}) {
  const [stamp, setStamp] = useState<Stamp>({
    office: "",
    allPages: false,
    opacity: 80,
    position: stampPositions[0],
  });
  const [files, setFiles] = useState<DeliverySource[]>([]);
  const [selected, select] = useState<string[]>([]);
  const [preview, setPreview] = useState<Preview>();
  const [focus, setFocus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const path = "/matters/" + matterId;
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    api<DeliveryOverview>(path + "/delivery")
      .then((data) => {
        if (!active) return;
        const pdfs = data.sources.filter(
          (f) =>
            f.kind === "piece" &&
            !f.opponentNumber &&
            f.number &&
            /\.pdf$/i.test(f.name),
        );
        setFiles(pdfs);
        setLoaded(true);
        const ready = pdfs.filter(available).map((f) => f.id);
        select((previous) =>
          reload ? previous.filter((id) => ready.includes(id)) : [],
        );
        if (!reload) setFocus(ready.length === 1 ? ready[0] : "");
        setPreview(undefined);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [path, reload]);
  const autosave = useInputDraft(
    loaded ? "exhibit-stamp" : null,
    matterId,
    { stamp, selected, focus },
    (saved) => {
      setStamp(saved.stamp);
      select(
        saved.selected.filter((id) =>
          files.some((file) => file.id === id && available(file)),
        ),
      );
      setFocus(saved.focus);
      setPreview(undefined);
    },
  );
  function change(patch: Partial<Stamp>) {
    setStamp({ ...stamp, ...patch });
    setPreview(undefined);
  }
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const picked = files.filter((f) => selected.includes(f.id));
  const ready = files.filter(available);
  const previewId = picked.find((f) => f.id === focus)?.id ?? picked[0]?.id;
  const body = (ids: string[]) => ({
    files: files
      .filter((f) => ids.includes(f.id))
      .map(({ id, revision }) => ({ id, revision })),
    stamp,
  });
  function view(page: number) {
    void run(async () =>
      setPreview(
        await api<Preview>(path + "/stamp", {
          ...body([previewId]),
          previewPage: page,
        }),
      ),
    );
  }
  return (
    <Modal
      title="Tamponner les pièces PDF"
      wide
      workspace
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <div className="piece-form case-stamp">
        {autosave.status}
        <p>
          Les copies reprennent les numéros du bordereau. Les originaux et leurs
          signatures restent intacts. Vérifiez que le tampon ne recouvre aucun
          texte. Avant communication, finalisez le projet de bordereau et
          vérifiez les intitulés, le cachet, la date et la signature.
        </p>
        <fieldset disabled={busy}>
          <legend>PDF du cabinet · 30 fichiers et 50 Mo par lot</legend>
          {ready.length > 1 && (
            <button
              type="button"
              className="text-button"
              onClick={() => {
                const ids = selected.length
                  ? []
                  : ready.slice(0, 30).map((f) => f.id);
                select(ids);
                setPreview(undefined);
                setFocus(ids[0] ?? "");
              }}
            >
              {selected.length
                ? "Tout désélectionner"
                : ready.length > 30
                  ? "Sélectionner les 30 premiers PDF"
                  : "Tout sélectionner"}
            </button>
          )}
          {files.map((file) => (
            <div key={file.id} className="case-pdf">
              <label>
                <input
                  type="checkbox"
                  checked={selected.includes(file.id)}
                  disabled={!available(file)}
                  onChange={(e) => {
                    const next = e.target.checked
                      ? [...selected, file.id]
                      : selected.filter((id) => id !== file.id);
                    select(next);
                    if (!next.includes(focus)) {
                      setFocus(next[0] ?? "");
                      setPreview(undefined);
                    }
                  }}
                />
                <span>
                  N° {file.number} · {file.label} · Bordereau sous «{" "}
                  {file.exportLabel} »
                </span>
              </label>
              {file.state === "missing" &&
                (readOnly ? (
                  <small>Original à rattacher</small>
                ) : (
                  <label>
                    Rattacher le PDF original de la pièce n° {file.number}
                    <input
                      type="file"
                      accept=".pdf"
                      onChange={(e) => {
                        const upload = e.target.files?.[0];
                        e.target.value = "";
                        if (upload)
                          void run(async () => {
                            await uploadForm(
                              "/api" +
                                path +
                                "/delivery/pieces/" +
                                file.id +
                                "/original",
                              upload,
                              {},
                            );
                            select((previous) => [...previous, file.id]);
                            setFocus(file.id);
                            setReload((r) => r + 1);
                          });
                      }}
                    />
                  </label>
                ))}
              {file.state === "legacy" && (
                <small>
                  Empreinte absente. Réimportez cette pièce pour contrôler
                  l’original.
                </small>
              )}
            </div>
          ))}
          {!files.length && !busy && <p>Aucune pièce PDF du cabinet.</p>}
        </fieldset>
        <fieldset disabled={busy} className="litigation-controls">
          <legend>Tampon</legend>
          <label>
            Mention facultative
            <input
              placeholder="Nom du cabinet"
              maxLength={55}
              value={stamp.office}
              onChange={(e) => change({ office: e.target.value })}
            />
          </label>
          <label>
            Emplacement
            <select
              value={stamp.position}
              onChange={(e) =>
                change({ position: e.target.value as Stamp["position"] })
              }
            >
              {stampPositions.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Opacité · {stamp.opacity} %
            <input
              type="range"
              min={20}
              max={100}
              value={stamp.opacity}
              onChange={(e) => change({ opacity: Number(e.target.value) })}
            />
          </label>
          <label>
            Pages à tamponner
            <select
              value={stamp.allPages ? "all" : "first"}
              onChange={(e) => change({ allPages: e.target.value === "all" })}
            >
              <option value="first">Première page</option>
              <option value="all">Toutes les pages</option>
            </select>
          </label>
        </fieldset>
        {picked.length > 0 && (
          <div className="litigation-controls">
            <label>
              Pièce à prévisualiser
              <select
                disabled={busy}
                value={previewId}
                onChange={(e) => {
                  setFocus(e.target.value);
                  setPreview(undefined);
                }}
              >
                {picked.map((f) => (
                  <option value={f.id} key={f.id}>
                    N° {f.number} · {f.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => view(1)}
            >
              Voir le tampon
            </button>
            {preview && (
              <>
                <button
                  className="text-button"
                  disabled={busy || preview.page === 1}
                  onClick={() => view(preview.page - 1)}
                >
                  Précédente
                </button>
                <span>
                  Page {preview.page} sur {preview.total}
                </span>
                <button
                  className="text-button"
                  disabled={busy || preview.page === preview.total}
                  onClick={() => view(preview.page + 1)}
                >
                  Suivante
                </button>
              </>
            )}
          </div>
        )}
        {preview && (
          <img
            src={"data:image/png;base64," + preview.image}
            alt={"Aperçu de la page " + preview.page + " après tamponnage"}
          />
        )}
        {error && (
          <p role="alert">
            {error}{" "}
            <button
              className="text-button"
              onClick={() => setReload((r) => r + 1)}
            >
              Actualiser le bordereau
            </button>
          </p>
        )}
        {picked.length > 30 && (
          <p role="alert">Limitez la sélection à 30 PDF par lot.</p>
        )}
        {busy && <p role="status">Préparation des pièces…</p>}
        <div className="modal-footer">
          <button className="secondary" disabled={busy} onClick={onClose}>
            Fermer l’aperçu
          </button>
          <button
            className="primary"
            disabled={busy || !picked.length || picked.length > 30}
            onClick={() =>
              void run(async () => {
                await downloadCaseFile(
                  path + "/stamp",
                  body(selected),
                  "Pieces-tamponnees.zip",
                );
                await autosave.clear();
              })
            }
          >
            Télécharger le ZIP avec bordereau ({picked.length})
          </button>
        </div>
      </div>
    </Modal>
  );
}
