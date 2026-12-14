import { useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { useInputDraft } from "./inputDrafts";
import { when } from "./PortalShared";
import {
  questionnaireKinds,
  questionnaireTitles,
  questions,
  reviewSelection,
  type Questionnaire,
  type QuestionnaireRecord,
  type ConflictPreview,
  type Answers,
} from "../shared/questionnaires";
import type { PortalAccess } from "../shared/client-portal";
import type { IntakeDetails } from "../shared/intake";

export function ChooseQuestionnaire({
  value,
  change,
  optional = false,
}: {
  value?: Questionnaire;
  change: (next: Questionnaire | undefined) => void;
  optional?: boolean;
}) {
  return (
    <>
      <label>
        Questionnaire client
        <select
          value={value?.kind ?? ""}
          onChange={(e) =>
            change(
              e.target.value
                ? {
                    kind: e.target.value as Questionnaire["kind"],
                    extra: value?.extra ?? "",
                  }
                : undefined,
            )
          }
        >
          {optional && <option value="">Aucun questionnaire</option>}
          {questionnaireKinds.map((k) => (
            <option key={k} value={k}>
              {questionnaireTitles[k]}
            </option>
          ))}
        </select>
      </label>
      {value && (
        <>
          <small>
            Les réponses déterminent les questions et les justificatifs à
            préparer. Le dépôt de pièces reste à autoriser séparément.
          </small>
          <label>
            Question complémentaire du cabinet (facultatif)
            <input
              value={value.extra}
              maxLength={300}
              onChange={(e) => change({ ...value, extra: e.target.value })}
            />
          </label>
          <details>
            <summary>Aperçu des questions</summary>
            <ol>
              {questions(value, {
                dispute: "Oui",
                partial: "Oui",
                receipt: "Oui",
                draft: "Oui",
              }).fields.map((f) => (
                <li key={f.id}>{f.label}</li>
              ))}
            </ol>
            <small>
              Exemple avec des réponses positives aux questions conditionnelles.
            </small>
          </details>
        </>
      )}
    </>
  );
}

type ReviewProps = {
  item: QuestionnaireRecord;
  path: string;
  matterId?: string;
  fileId?: string;
  readOnly: boolean;
  reload: () => void;
};
export function ReviewQuestionnaire({
  item,
  path,
  matterId,
  fileId,
  readOnly,
  reload,
}: ReviewProps) {
  const [values, setValues] = useState<Answers>({});
  const [pieces, setPieces] = useState<string[]>([]);
  const [checked, setChecked] = useState<ConflictPreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const review = item.outdated && !readOnly ? undefined : item.review;
  function change(next: Answers, requests = pieces) {
    const selection = reviewSelection(
      item.template,
      item.answers!,
      next,
      requests,
    );
    setValues(selection.values);
    setPieces(selection.pieces);
    setChecked(undefined);
  }
  const draft = useInputDraft(
    !review && !!item.answers && !readOnly
      ? (fileId ? "intake-questionnaire:" + fileId + ":" : "questionnaire:") +
          item.id
      : null,
    matterId ?? "",
    { values, pieces },
    (s) => change(s.values, s.pieces),
  );
  const title = questionnaireTitles[item.template.kind];
  if (!item.answers)
    return (
      <p>
        Questionnaire · {title} ·{" "}
        {item.revoked || Date.parse(item.expiresAt) <= Date.now()
          ? "Sans réponse"
          : "En attente de réponse"}
      </p>
    );
  const answers = item.answers;
  const original = questions(item.template, answers).fields;
  const { fields, pieces: suggestions } = questions(item.template, {
    ...answers,
    ...(review?.values ?? values),
  });
  const history = [
    ...original,
    ...fields.filter((f) => !Object.hasOwn(answers, f.id)),
  ];
  async function check() {
    setError("");
    setBusy(true);
    try {
      setChecked(
        await api<ConflictPreview>(path + "/check", {
          counterparty: values.counterparty ?? "",
        }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function approve(e: FormEvent) {
    e.preventDefault();
    if (!checked || busy || readOnly) return;
    setError("");
    setBusy(true);
    try {
      await api(path + "/review", {
        values,
        pieces,
        stamp: checked.stamp,
        confirmed: true,
      });
      await draft.clear();
      reload();
    } catch (e) {
      setError((e as Error).message);
      setChecked(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details open={!review}>
      <summary>
        {title} · {review ? "Réponses validées" : "Réponses à vérifier"}
      </summary>
      {item.submittedAt && (
        <p>
          Reçu le {when(item.submittedAt)}. Les réponses sont les déclarations
          du client.
        </p>
      )}
      {review || readOnly ? (
        <>
          {review && (
            <p role="status">
              {review.draftId
                ? "Projet de courrier ajouté aux documents du dossier."
                : item.outdated || readOnly
                  ? "Sélection antérieure conservée pour consultation."
                  : "Sélection disponible à l’ouverture du dossier."}
            </p>
          )}
          {history.map((f) => (
            <p key={f.id}>
              <strong>{f.short}</strong>
              <br />
              {answers[f.id] ?? "Non demandé au client"}
              {review && (
                <>
                  <br />
                  <small>
                    {review.values[f.id]
                      ? "Retenu · " + review.values[f.id]
                      : "Non retenu"}
                  </small>
                </>
              )}
            </p>
          ))}
          {!!review?.pieces.length && (
            <p>Justificatifs retenus · {review.pieces.join(", ")}</p>
          )}
        </>
      ) : (
        <form className="portal-fields" onSubmit={approve}>
          {draft.status}
          <fieldset className="portal-fields" disabled={busy || !draft.ready}>
            <small>
              Sélectionnez chaque donnée utile et corrigez-la si nécessaire. Les
              réponses initiales sont conservées séparément.
            </small>
            {fields.map((f) => (
              <div key={f.id}>
                <label className="portal-check">
                  <input
                    type="checkbox"
                    checked={Object.hasOwn(values, f.id)}
                    onChange={(e) => {
                      const next = { ...values };
                      if (e.target.checked) next[f.id] = answers[f.id] ?? "";
                      else delete next[f.id];
                      change(next);
                    }}
                  />
                  <span>
                    <strong>{f.short}</strong>
                    <br />
                    {answers[f.id] ?? "Non demandé au client"}
                  </span>
                </label>
                {Object.hasOwn(values, f.id) && (
                  <label>
                    Valeur retenue pour « {f.short} »
                    {f.options ? (
                      <select
                        required
                        value={values[f.id]}
                        onChange={(e) =>
                          change({ ...values, [f.id]: e.target.value })
                        }
                      >
                        <option value="">Choisir une réponse</option>
                        {f.options.map((option) => (
                          <option key={option}>{option}</option>
                        ))}
                      </select>
                    ) : (
                      <textarea
                        required
                        maxLength={f.max ?? 1500}
                        rows={2}
                        value={values[f.id]}
                        onChange={(e) =>
                          change({ ...values, [f.id]: e.target.value })
                        }
                      />
                    )}
                  </label>
                )}
              </div>
            ))}
            {!!suggestions.length && (
              <div>
                <strong>Demandes de pièces à ajouter</strong>
                {suggestions.map((p) => (
                  <label key={p} className="portal-check">
                    <input
                      type="checkbox"
                      checked={pieces.includes(p)}
                      onChange={(e) =>
                        change(
                          values,
                          e.target.checked
                            ? [...pieces, p]
                            : pieces.filter((v) => v !== p),
                        )
                      }
                    />
                    {p}
                  </label>
                ))}
                <small>
                  Les demandes seront ajoutées au suivi sans créer de lien de
                  dépôt.
                </small>
              </div>
            )}
            <button
              type="button"
              className="secondary"
              onClick={() => void check()}
            >
              Contrôler l’autre partie
            </button>
            {checked && (
              <>
                {checked.matches.length ? (
                  <ul>
                    {checked.matches.map((m) => (
                      <li key={m.key}>
                        {m.query} · {m.party} · {m.source}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>Aucun rapprochement visible pour ce nom.</p>
                )}
                <small>
                  Ce contrôle porte sur les fiches accessibles. Si une nouvelle
                  partie est identifiée, reprenez le contrôle des parties avant
                  de poursuivre.
                </small>
                <label className="portal-check">
                  <input type="checkbox" required />
                  J’ai vérifié les conflits éventuels, les données retenues et
                  les demandes de pièces.
                </label>
                <button
                  className="primary"
                  disabled={!Object.keys(values).length}
                >
                  {fileId
                    ? "Valider pour l’ouverture du dossier"
                    : "Créer le projet de courrier"}
                </button>
                <small>
                  {fileId
                    ? "À la création du dossier, choisissez la sélection à reprendre."
                    : "Seules les valeurs retenues alimentent le projet. Aucun envoi au client."}
                </small>
              </>
            )}
          </fieldset>
          {error && <p role="alert">{error}</p>}
        </form>
      )}
    </details>
  );
}
const contactPath = (id: string) =>
  "/matters/contacts/" + id + "/questionnaire";
function useContactRecords(id: string) {
  const [all, setAll] = useState<QuestionnaireRecord[]>([]);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    api<QuestionnaireRecord[]>(contactPath(id), undefined, "GET", c.signal)
      .then((items) => {
        if (!c.signal.aborted) {
          setAll(items);
          setError("");
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message);
      });
    return () => c.abort();
  }, [id, version]);
  return { all, error, setError, reload: () => setVersion((v) => v + 1) };
}
export function TransferQuestionnaire({
  fileId,
  value,
  choose,
}: {
  fileId: string;
  value: string;
  choose: (id: string) => void;
}) {
  const { all, error } = useContactRecords(fileId);
  const eligible = all.filter(
    (i) => i.openingCheck && i.review && !i.review.draftId,
  );
  const current = eligible.find((i) => i.id === value);
  if (error) return <p role="alert">{error}</p>;
  if (!eligible.length && !value) return null;
  return (
    <div className="intake-party-fields portal-fields">
      <label>
        Courrier à préparer à l’ouverture
        <select value={value} onChange={(e) => choose(e.target.value)}>
          <option value="">Sans reprise de questionnaire</option>
          {value && !current && (
            <option value={value} disabled>
              Sélection indisponible · choisir à nouveau
            </option>
          )}
          {eligible.map((q) => (
            <option key={q.id} value={q.id}>
              {questionnaireTitles[q.template.kind]} · {when(q.review!.at)}
            </option>
          ))}
        </select>
      </label>
      {current?.review && (
        <>
          <input
            type="hidden"
            name="questionnaireStamp"
            value={current.openingCheck?.stamp}
          />
          {!!current.openingCheck?.matches.length && (
            <>
              <strong>Rapprochements liés au questionnaire</strong>
              <ul>
                {current.openingCheck.matches.map((m) => (
                  <li key={m.key}>
                    {m.query} · {m.party} · {m.source}
                  </li>
                ))}
              </ul>
              <label className="portal-check">
                <input type="checkbox" required />
                J’ai réexaminé ces rapprochements.
              </label>
            </>
          )}
          <p>
            Un projet de courrier et les demandes de pièces choisies seront
            ajoutés au dossier. Ils seront accessibles aux personnes autorisées
            à le consulter.
          </p>
          <details>
            <summary>Vérifier la sélection</summary>
            {questions(current.template, {
              ...current.answers,
              ...current.review.values,
            }).fields.map(
              (f) =>
                current.review?.values[f.id] && (
                  <p key={f.id}>
                    {f.short} · {current.review.values[f.id]}
                  </p>
                ),
            )}
            {current.review.pieces.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </details>
        </>
      )}
    </div>
  );
}
export function ContactQuestionnaires({ file }: { file: IntakeDetails }) {
  const { all, error, setError, reload } = useContactRecords(file.id);
  const clear =
    !file.matterId &&
    file.decisions.find((d) => d.revision === file.revision)?.outcome ===
      "cleared";
  const [form, setForm] = useState<{ template: Questionnaire; days: string }>({
    template: { kind: "unpaid", extra: "" },
    days: "7",
  });
  const [access, setAccess] = useState<PortalAccess>();
  const [busy, setBusy] = useState(false);
  const draft = useInputDraft(
    clear ? "intake-questionnaire:" + file.id + ":publish" : null,
    "",
    form,
    setForm,
  );
  async function publish(e: FormEvent) {
    e.preventDefault();
    if (!clear || busy || !draft.ready) return;
    setBusy(true);
    setError("");
    try {
      setAccess(
        await api<PortalAccess>(contactPath(file.id), {
          template: form.template,
          days: Number(form.days),
          confirmed: true,
        }),
      );
      await draft.clear();
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function revoke(id: string) {
    if (
      !window.confirm("Révoquer ce lien et supprimer son éventuel brouillon ?")
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api(contactPath(file.id) + "/" + id + "/revoke", {});
      if (access?.id === id) setAccess(undefined);
      reload();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (file.matterId && !all.length && !error) return null;
  return (
    <section className="portal-manager portal-fields">
      <div className="portal-line">
        <h3>Questionnaires</h3>
        <button type="button" onClick={reload} className="text-button">
          Actualiser les réponses
        </button>
      </div>
      {file.matterId ? (
        <small>
          Réponses de votre premier contact. Seuls les éléments retenus à
          l’ouverture ont été repris dans le dossier.
        </small>
      ) : !clear ? (
        <p>
          Pour recueillir des informations complémentaires, vérifiez les parties
          et consignez la décision « Intervention retenue ».
        </p>
      ) : access ? (
        <div className="portal-fields">
          <p>
            Transmettez le lien et le code par deux canaux différents. Ils ne
            seront plus affichés après fermeture.
          </p>
          <label>
            Lien du questionnaire
            <input
              readOnly
              value={window.location.origin + "/depot#espace/" + access.token}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <label>
            Code du questionnaire
            <input
              readOnly
              value={access.code}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <button
            type="button"
            className="secondary"
            onClick={() => setAccess(undefined)}
          >
            Masquer le lien et le code
          </button>
        </div>
      ) : (
        <details>
          <summary>Proposer un questionnaire</summary>
          <form className="portal-fields" onSubmit={publish}>
            {draft.status}
            <fieldset className="portal-fields" disabled={busy || !draft.ready}>
              <ChooseQuestionnaire
                value={form.template}
                change={(template) => {
                  if (template) setForm({ ...form, template });
                }}
              />
              <label>
                Durée de l’accès en jours
                <input
                  type="number"
                  min={1}
                  max={30}
                  required
                  value={form.days}
                  onChange={(e) => setForm({ ...form, days: e.target.value })}
                />
              </label>
              <label className="portal-check">
                <input type="checkbox" required />
                J’ai vérifié les questions et le destinataire.
              </label>
              <button className="primary">
                Créer le lien du questionnaire
              </button>
            </fieldset>
          </form>
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      {all.map((item) => (
        <div
          key={item.id + ":" + item.contactRevision}
          className="portal-section"
        >
          <div className="portal-line">
            <small>
              {item.revoked
                ? "Révoqué"
                : "Expiration le " + when(item.expiresAt)}
            </small>
            {!item.revoked && Date.parse(item.expiresAt) > Date.now() && (
              <button
                className="text-button"
                type="button"
                disabled={busy}
                onClick={() => void revoke(item.id)}
              >
                Révoquer le lien
              </button>
            )}
          </div>
          {item.outdated && (
            <small>
              {item.answers
                ? "Cette réponse n’a pas de sélection valide pour les parties actuelles."
                : "Les parties ont été modifiées depuis cette publication."}
              {item.answers &&
                !file.matterId &&
                (clear
                  ? " Vérifiez à nouveau les réponses et les justificatifs pour ces parties."
                  : " Consignez votre décision pour les parties actuelles avant de reprendre les réponses.")}
            </small>
          )}
          <ReviewQuestionnaire
            item={item}
            path={contactPath(file.id) + "/" + item.id}
            fileId={file.id}
            readOnly={!clear}
            reload={reload}
          />
        </div>
      ))}
    </section>
  );
}
