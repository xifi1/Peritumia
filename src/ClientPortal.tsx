import { useInputDraft, useResumeInput } from "./inputDrafts";
import { useState, useEffect, type FormEvent } from "react";
import { api } from "./api";
import type { Matter } from "./types";
import { Modal } from "./components";
import {
  eventLabels,
  type PortalOverview,
  type PortalInspection,
  type PortalAccess,
} from "../shared/client-portal";
import { when, titleOf, FeeLines } from "./PortalShared";
import { ChooseQuestionnaire, ReviewQuestionnaire } from "./Questionnaires";
import type { Questionnaire } from "../shared/questionnaires";
import { RequestSignature, SignatureVerifier } from "./PortalSignature";

type Props = {
  matter: Matter;
  readOnly: boolean;
  onChange: (draftCreated?: boolean) => void;
};
export function ClientPortal(props: Props) {
  const [open, setOpen] = useState<{ resumeKey?: string }>();
  useResumeInput(props.matter.id, (key) => {
    if (
      (key === "client-portal" || key.startsWith("questionnaire:")) &&
      !props.readOnly &&
      !open
    )
      setOpen({ resumeKey: key });
  });
  return (
    <>
      <button
        type="button"
        className="text-button portal-launch"
        onClick={() => setOpen({})}
      >
        Espace client
      </button>
      {open && (
        <PortalManager
          {...props}
          resumeKey={open.resumeKey}
          close={() => setOpen(undefined)}
        />
      )}
    </>
  );
}
function PortalManager({
  matter,
  readOnly,
  onChange,
  resumeKey,
  close,
}: Props & { resumeKey?: string; close: () => void }) {
  const path = "/matters/" + matter.id + "/client/portal";
  const [overview, setData] = useState<PortalOverview>();
  const [handoff, setHandoff] = useState<PortalAccess>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState("");
  const [documents, setDocuments] = useState<Record<string, boolean>>({});
  const [checks, setChecks] = useState<
    Record<string, PortalInspection | undefined>
  >({});
  const [authorised, setAuthorised] = useState<Record<string, boolean>>({});
  const [confirmed, setConfirmed] = useState(false);
  async function inspect(id: string) {
    setConfirmed(false);
    setBusy(true);
    setError("");
    setAuthorised((old) => ({ ...old, [id]: false }));
    try {
      const result = await api<PortalInspection>(path + "/inspect", { id });
      setChecks((old) => ({ ...old, [id]: result }));
    } catch (e) {
      setChecks((old) => ({ ...old, [id]: undefined }));
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const [requests, setRequests] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const initialFields = {
    recipient: matter.client,
    days: "7",
    next: "",
    instruction: "",
    questionnaire: undefined as Questionnaire | undefined,
    fees: false,
  };
  const [fields, setFields] = useState(initialFields);
  const autosave = useInputDraft(
    creating && overview && !readOnly ? "client-portal" : null,
    matter.id,
    { fields, documents, requests },
    (saved) => {
      setConfirmed(false);
      setAuthorised({});
      setFields(saved.fields);
      setDocuments(
        Object.fromEntries(
          Object.entries(saved.documents).filter(([id]) =>
            overview?.documents.some((d) => d.id === id && d.available),
          ),
        ),
      );
      setRequests(
        saved.requests.filter((id) =>
          overview?.requests.some((r) => r.id === id),
        ),
      );
    },
  );
  useEffect(() => {
    const c = new AbortController();
    setBusy(true);
    api<PortalOverview>(path, undefined, "GET", c.signal)
      .then((data) => {
        if (!c.signal.aborted) {
          setData(data);
          setError("");
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false);
      });
    return () => c.abort();
  }, [path, refresh]);
  useResumeInput(matter.id, (key) => {
    if (
      key === "client-portal" &&
      overview?.publishable &&
      !readOnly &&
      !busy &&
      !handoff &&
      !creating
    )
      setCreating(true);
  });
  function reload() {
    setConfirmed(false);
    setRefresh((n) => n + 1);
    setFields(initialFields);
    setCreating(false);
    setDocuments({});
    setChecks({});
    setAuthorised({});
    setRequests([]);
  }
  const canPublish =
    !!overview &&
    !busy &&
    autosave.ready &&
    confirmed &&
    Object.entries(documents).every(
      ([id, final]) =>
        final || !checks[id]?.annotations.length || authorised[id],
    );
  async function publish(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!overview || !canPublish) return;
    const data = new FormData(e.currentTarget);
    setConfirmed(false);
    setError("");
    setBusy(true);
    try {
      const result = await api<PortalAccess>(path, {
        recipient: data.get("recipient"),
        days: Number(data.get("days")),
        next: data.get("next"),
        instruction: data.get("instruction"),
        questionnaire: fields.questionnaire,
        fees: data.has("fees") ? overview.fees.revision : null,
        documents: Object.entries(documents).map(([id, final]) => ({
          id,
          final,
          annotations:
            !final && authorised[id] && checks[id]?.annotations.length
              ? {
                  confirmed: true,
                  sha256: checks[id]?.sha256,
                  recipient: fields.recipient,
                }
              : undefined,
        })),
        requests: overview.requests
          .filter((r) => requests.includes(r.id))
          .map(({ id, revision }) => ({ id, revision })),
        confirmed: data.has("confirmed"),
      });
      await autosave.clear();
      setHandoff(result);
      setCopied("");
      onChange();
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    if (
      !window.confirm(
        "Fermer immédiatement cet espace et le dépôt associé ? Les fichiers déjà téléchargés resteront accessibles à leur destinataire.",
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api(path + "/" + id + "/revoke", {});
      setNotice("Accès révoqué.");
      onChange();
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label + " copié.");
    } catch {
      setCopied("Sélectionnez le champ pour le copier manuellement.");
    }
  }
  const url = handoff
    ? window.location.origin + "/depot#espace/" + handoff.token
    : "";
  const provider = overview?.requests.find((r) =>
    requests.includes(r.id),
  )?.provider;
  const alert = error && (
    <p role="alert" className="workflow-error">
      {error}
    </p>
  );
  function dismiss() {
    if (
      !busy &&
      (!handoff ||
        window.confirm(
          "Le lien et le code ne seront plus affichés. Les avez-vous conservés ?",
        ))
    )
      close();
  }
  return (
    <Modal title="Espace client" wide onClose={dismiss}>
      <div className="modal-form portal-manager">
        {handoff ? (
          <>
            <h3>Accès créé jusqu’au {when(handoff.expiresAt)}</h3>
            <p>
              Conservez ces deux éléments maintenant. Transmettez-les séparément
              au destinataire, par exemple le lien par courriel et le code par
              téléphone. Peritumia n’envoie aucun message.
            </p>
            {["Lien", "Code"].map((label, i) => {
              const value = i ? handoff.code : url;
              return (
                <div key={label} className="portal-line">
                  <label>
                    {label} de l’espace client
                    <input
                      readOnly
                      value={value}
                      onFocus={(e) => e.target.select()}
                    />
                  </label>
                  <button
                    className="secondary"
                    onClick={() => void copy(label, value)}
                  >
                    Copier le {label.toLowerCase()}
                  </button>
                </div>
              );
            })}
            {/^localhost$|^127\.|^\[::1\]$/.test(location.hostname) && (
              <p>
                Cet accès local fonctionne uniquement sur cette machine. Pour
                une consultation distante, utilisez une installation du cabinet
                accessible en HTTPS.
              </p>
            )}
            <p role="status">{copied}</p>
            <button className="primary" onClick={() => setHandoff(undefined)}>
              J’ai conservé le lien et le code
            </button>
          </>
        ) : !creating ? (
          <>
            <p>
              Un accès par destinataire. Seules les versions et informations que
              vous choisissez seront visibles. Pour modifier la sélection,
              révoquez l’accès puis créez-en un nouveau.
            </p>
            <div className="matter-work-actions">
              {overview?.publishable && !readOnly && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => {
                    setNotice("");
                    setCreating(true);
                  }}
                >
                  Créer un accès client
                </button>
              )}
              <button className="secondary" disabled={busy} onClick={reload}>
                Actualiser les échanges
              </button>
            </div>
            {alert}
            {busy && <p role="status">Actualisation…</p>}
            {notice && <p role="status">{notice}</p>}
            {overview && !overview.publishable && (
              <p>
                La publication est réservée aux rédacteurs habilités à exporter
                un dossier ouvert.
              </p>
            )}
            {overview?.history.length === 0 && (
              <p>Aucun accès créé pour ce dossier.</p>
            )}
            {overview?.publishable && !readOnly && (
              <p>
                Pour demander une signature, publiez une version définitive puis
                vérifiez son PDF dans cet espace.
              </p>
            )}
            {overview && (
              <SignatureVerifier
                signatures={overview.history.flatMap(
                  (row) => row.signatures ?? [],
                )}
              />
            )}
            {overview?.history.map((row) => {
              const expired = Date.parse(row.expiresAt) <= Date.now();
              const p = row.publication;
              return (
                <section className="portal-section" key={row.id}>
                  <div className="portal-line">
                    <div>
                      <h3>{row.recipient}</h3>
                      <small>
                        {row.revoked ? "Révoqué" : expired ? "Expiré" : "Actif"}{" "}
                        · du {when(row.publishedAt)} au {when(row.expiresAt)}
                      </small>
                    </div>
                    {!readOnly && !row.revoked && !expired && (
                      <button
                        className="secondary"
                        disabled={busy}
                        onClick={() => void revoke(row.id)}
                      >
                        Révoquer l’accès
                      </button>
                    )}
                  </div>
                  <details>
                    <summary>Contenu publié</summary>
                    {p.next && <p>Étapes · {p.next}</p>}
                    {p.instruction && <p>Instruction · {p.instruction}</p>}
                    {p.documents.map((d) => (
                      <p key={d.id}>{titleOf(d)}</p>
                    ))}
                    {p.labels.map((label, i) => (
                      <p key={i}>Justificatif · {label}</p>
                    ))}
                    {p.fees && <FeeLines fees={p.fees} />}
                  </details>
                  {row.questionnaire && (
                    <ReviewQuestionnaire
                      item={row.questionnaire}
                      resume={
                        resumeKey === "questionnaire:" + row.questionnaire.id
                      }
                      path={path + "/" + row.id}
                      matterId={matter.id}
                      readOnly={readOnly || Boolean(matter.closedAt)}
                      reload={() => {
                        setNotice(
                          "Projet de courrier ajouté aux documents du dossier. Aucun message envoyé.",
                        );
                        onChange(true);
                        reload();
                      }}
                    />
                  )}
                  {p.documents
                    .filter((d) => d.final)
                    .map((doc) => (
                      <RequestSignature
                        key={doc.id}
                        doc={doc}
                        active={
                          overview.publishable &&
                          !readOnly &&
                          !row.revoked &&
                          !expired
                        }
                        disabled={busy || !overview.canExport}
                        canTrack={overview.publishable && !readOnly}
                        state={row.signatures?.find(
                          (s) => s.version === doc.id,
                        )}
                        path={path + "/" + row.id}
                        reload={() => {
                          onChange();
                          reload();
                        }}
                      />
                    ))}
                  <details open>
                    <summary>Historique · {row.events.length}</summary>
                    <ol className="portal-log">
                      {row.events.map((ev, i) => {
                        const doc = p.documents.find(
                          (d) => d.id === ev.documentId,
                        );
                        return (
                          <li key={i}>
                            <small>{when(ev.at)}</small>{" "}
                            <strong>{eventLabels[ev.kind]}</strong>
                            {doc && <div>{titleOf(doc)}</div>}
                            {ev.text && <p>{ev.text}</p>}
                          </li>
                        );
                      })}
                    </ol>
                  </details>
                </section>
              );
            })}
          </>
        ) : (
          overview && (
            <form
              onSubmit={publish}
              onChange={(e) => {
                if (
                  e.target !== e.currentTarget.elements.namedItem("confirmed")
                )
                  setConfirmed(false);
              }}
            >
              {autosave.status}
              <fieldset
                disabled={busy || !autosave.ready}
                className="portal-fields"
              >
                <div className="portal-line">
                  <label>
                    Destinataire du partage
                    <input
                      name="recipient"
                      maxLength={130}
                      value={fields.recipient}
                      onChange={(e) => {
                        setAuthorised({});
                        setFields({ ...fields, recipient: e.target.value });
                      }}
                      required
                    />
                  </label>
                  <label>
                    Validité en jours
                    <input
                      name="days"
                      type="number"
                      min={1}
                      max={30}
                      value={fields.days}
                      onChange={(e) =>
                        setFields({ ...fields, days: e.target.value })
                      }
                      required
                    />
                  </label>
                </div>
                <label>
                  Prochaines étapes
                  <textarea
                    name="next"
                    value={fields.next}
                    onChange={(e) =>
                      setFields({ ...fields, next: e.target.value })
                    }
                    maxLength={2000}
                    rows={3}
                    placeholder="Décrivez les étapes à communiquer au client."
                  />
                </label>
                <label>
                  Instruction à faire confirmer
                  <textarea
                    name="instruction"
                    value={fields.instruction}
                    onChange={(e) =>
                      setFields({ ...fields, instruction: e.target.value })
                    }
                    maxLength={1500}
                    rows={2}
                    placeholder="Ex. Vous me demandez de solliciter un renvoi."
                  />
                </label>
                <ChooseQuestionnaire
                  optional
                  value={fields.questionnaire}
                  change={(questionnaire) =>
                    setFields({ ...fields, questionnaire })
                  }
                />
                <h3>Documents Word à transmettre</h3>
                <p>
                  Chaque fichier est contrôlé à la publication. Vérifiez aussi
                  son contenu et ses métadonnées. Les notes internes sont
                  exclues. Une version définitive doit être nettoyée puis visée
                  si nécessaire. Pour partager des annotations Word en relecture
                  externe, inspectez le projet.
                </p>
                {!overview.documents.length && (
                  <small>Aucune version enregistrée au dossier.</small>
                )}
                {overview.documents.map((d) => (
                  <div key={d.id}>
                    <div className="portal-line">
                      <label className="portal-check">
                        <input
                          type="checkbox"
                          disabled={!d.available}
                          checked={d.id in documents}
                          onChange={(e) => {
                            const next = { ...documents };
                            if (e.target.checked) next[d.id] = false;
                            else delete next[d.id];
                            setAuthorised((old) => ({ ...old, [d.id]: false }));
                            setDocuments(next);
                          }}
                        />
                        {d.title} · v{d.number} · {when(d.createdAt)}
                        {!d.available && " · Indisponible"}
                      </label>
                      {d.id in documents && (
                        <select
                          aria-label={"Statut de " + d.title + " v" + d.number}
                          value={documents[d.id] ? "final" : "project"}
                          onChange={(e) => {
                            setAuthorised((old) => ({ ...old, [d.id]: false }));
                            setDocuments({
                              ...documents,
                              [d.id]: e.target.value === "final",
                            });
                          }}
                        >
                          <option value="project">Projet</option>
                          <option value="final">Définitif</option>
                        </select>
                      )}
                    </div>
                    {d.id in documents && (
                      <div>
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => void inspect(d.id)}
                        >
                          Inspecter le Word · {d.title} v{d.number}
                        </button>
                        {checks[d.id] && (
                          <div role="status">
                            {checks[d.id]?.hidden ? (
                              <p>
                                Texte masqué détecté. Préparez une copie
                                nettoyée.
                              </p>
                            ) : checks[d.id]?.annotations.length ? (
                              <>
                                <p>
                                  Présence de{" "}
                                  {checks[d.id]?.annotations.join(", ")}.
                                </p>
                                {documents[d.id] ? (
                                  <p>
                                    Préparez une copie nettoyée et vérifiez ses
                                    visas.
                                  </p>
                                ) : (
                                  <label className="portal-check">
                                    <input
                                      type="checkbox"
                                      required
                                      checked={!!authorised[d.id]}
                                      onChange={(e) =>
                                        setAuthorised({
                                          ...authorised,
                                          [d.id]: e.target.checked,
                                        })
                                      }
                                    />
                                    J’ai relu ces annotations et autorise leur
                                    transmission à{" "}
                                    {fields.recipient || "ce destinataire"} pour
                                    relecture externe. Cette décision sera
                                    enregistrée.
                                  </label>
                                )}
                              </>
                            ) : (
                              <p>
                                Aucun commentaire, suivi de modification ou
                                texte masqué détecté.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                {!!overview.requests.length && (
                  <>
                    <h3>Justificatifs à demander</h3>
                    <small>
                      Choisissez les demandes d’un même destinataire.
                    </small>
                    {overview.requests.map((r) => (
                      <label key={r.id} className="portal-check">
                        <input
                          type="checkbox"
                          disabled={!!provider && r.provider !== provider}
                          checked={requests.includes(r.id)}
                          onChange={(e) =>
                            setRequests(
                              e.target.checked
                                ? [...requests, r.id]
                                : requests.filter((id) => id !== r.id),
                            )
                          }
                        />
                        {r.label} · {r.provider}
                      </label>
                    ))}
                  </>
                )}
                {overview.fees.lines.length > 0 && (
                  <>
                    <h3>Honoraires</h3>
                    <FeeLines fees={overview.fees} />
                    <label className="portal-check">
                      <input
                        type="checkbox"
                        name="fees"
                        checked={fields.fees}
                        onChange={(e) =>
                          setFields({ ...fields, fees: e.target.checked })
                        }
                      />
                      Partager ces lignes du relevé
                    </label>
                  </>
                )}
                <label className="portal-check">
                  <input
                    name="confirmed"
                    required
                    type="checkbox"
                    checked={confirmed}
                    onChange={(e) => setConfirmed(e.target.checked)}
                  />
                  J’ai contrôlé le destinataire, les documents et les
                  informations que je publie.
                </label>
                {alert}
                <div className="modal-footer">
                  <button type="button" className="secondary" onClick={reload}>
                    Annuler
                  </button>
                  <button
                    type="submit"
                    className="primary"
                    disabled={!canPublish}
                  >
                    Publier la sélection
                  </button>
                </div>
              </fieldset>
            </form>
          )
        )}
      </div>
    </Modal>
  );
}
