import { useInputDraft, useResumeInput } from "./inputDrafts";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "./api";
import { Modal } from "./components";
import { downloadBlob } from "./download";
import { feeDate } from "../shared/matter-fees";
import {
  resolutionOptions,
  type ResolutionKind,
  type ResolutionOption,
  type SavedSheet,
} from "../shared/matter-practice";

export default function ResolutionSheetPanel({
  matterId,
  readOnly,
}: {
  matterId: string;
  readOnly: boolean;
}) {
  const base = "/matters/" + matterId + "/options";
  const [sheet, setSheet] = useState<SavedSheet>();
  const [form, setForm] = useState<SavedSheet>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [stale, setStale] = useState(false);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setSheet(undefined);
    setError("");
    api<SavedSheet>(base)
      .then((s) => {
        if (active) setSheet(s);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [base, version]);
  const autosave = useInputDraft(
    form && !readOnly ? "resolution" : null,
    matterId,
    { form },
    (saved) => setForm(saved.form),
  );
  const reviewOnly =
    stale || Boolean(form && sheet && form.revision !== sheet.revision);
  async function open() {
    if (busy || readOnly) return;
    setBusy(true);
    setError("");
    try {
      const current = await api<SavedSheet>(base);
      setSheet(current);
      setForm(structuredClone(current));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useResumeInput(matterId, (key) => {
    if (key === "resolution" && sheet && !form && !readOnly && !busy && !error)
      void open();
  });
  function close() {
    if (busy) return;
    setForm(undefined);
    setError("");
    if (reviewOnly) {
      setStale(false);
      setVersion((v) => v + 1);
    }
  }
  function changeOption(
    kind: ResolutionKind,
    patch: Partial<ResolutionOption>,
  ) {
    setForm(
      (f) =>
        f && {
          ...f,
          options: f.options.map((o) =>
            o.kind === kind ? { ...o, ...patch } : o,
          ),
        },
    );
  }
  function toggle(kind: ResolutionKind, include: boolean) {
    setForm(
      (f) =>
        f && {
          ...f,
          choice: !include && f.choice === kind ? "" : f.choice,
          options: include
            ? [...f.options, { kind, description: "", cost: "", duration: "" }]
            : f.options.filter((o) => o.kind !== kind),
        },
    );
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!form || busy || reviewOnly || !autosave.ready || readOnly) return;
    const { revision, ...content } = form;
    if (!content.options.length) {
      setError("Sélectionnez au moins une option à présenter au client.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      setSheet(await api<SavedSheet>(base, { expected: revision, content }));
      await autosave.clear();
      setForm(undefined);
    } catch (e) {
      setError((e as Error).message);
      setStale((e as { status?: number }).status === 409);
    } finally {
      setBusy(false);
    }
  }
  async function exportPdf() {
    if (!sheet?.revision) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(
        "/api" + base + ".pdf?revision=" + sheet.revision,
        {
          headers: { "x-peritumia-client": "local" },
        },
      );
      if (!response.ok)
        throw new Error(
          (await response.json()).error || "Téléchargement impossible.",
        );
      downloadBlob(await response.blob(), "fiche-rendez-vous.pdf");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id="dossier-options"
      className="matter-notebook"
      aria-label="Premier rendez-vous"
    >
      <div className="section-heading piece-heading">
        <h2>Premier rendez-vous</h2>
        <div className="matter-work-actions">
          {sheet && !readOnly && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() => void open()}
            >
              {sheet.revision ? "Modifier la fiche" : "Comparer les options"}
            </button>
          )}
          {!!sheet?.revision && (
            <button className="secondary" disabled={busy} onClick={exportPdf}>
              Télécharger la fiche client (PDF)
            </button>
          )}
        </div>
      </div>
      {error && !form && (
        <p role="alert">
          {error}{" "}
          <button
            className="text-button"
            onClick={() => setVersion((v) => v + 1)}
          >
            Actualiser la fiche
          </button>
        </p>
      )}
      {!sheet && !error && <p role="status">Chargement de la fiche…</p>}
      {sheet &&
        (sheet.revision ? (
          <>
            <p>
              <strong>Objectif du client</strong> · {sheet.objective}
            </p>
            <ul className="practice-options">
              {sheet.options.map((o) => (
                <li key={o.kind}>
                  <strong>{resolutionOptions[o.kind]}</strong>
                  {o.description && <p>{o.description}</p>}
                  <p>
                    Coût estimé · {o.cost || "À préciser"}
                    <br />
                    Délai estimé · {o.duration || "À préciser"}
                  </p>
                </li>
              ))}
            </ul>
            <p>
              Choix du client ·{" "}
              {sheet.choice ? resolutionOptions[sheet.choice] : "En réflexion"}
            </p>
            {(sheet.nextAction || sheet.reviewOn) && (
              <p>
                Prochaine démarche · {sheet.nextAction}
                {sheet.reviewOn && " · " + feeDate(sheet.reviewOn)}
              </p>
            )}
          </>
        ) : (
          <p>
            Aucune comparaison des options amiables et contentieuses
            enregistrée.
          </p>
        ))}
      {form && (
        <Modal wide title="Options à présenter au client" onClose={close}>
          <form className="modal-form" onSubmit={save}>
            {autosave.status}
            {reviewOnly && (
              <p role="alert">
                La fiche a changé depuis le début de la saisie. Votre brouillon
                est affiché en lecture seule. Vous pouvez en copier les passages
                à reprendre avant de l’effacer.
              </p>
            )}
            <fieldset
              disabled={busy || !autosave.ready || readOnly}
              className="workflow-fields"
            >
              <label>
                Objectif du client
                <textarea
                  readOnly={reviewOnly}
                  required
                  maxLength={320}
                  value={form.objective}
                  onChange={(e) =>
                    setForm({ ...form, objective: e.target.value })
                  }
                />
              </label>
              <fieldset className="practice-choices">
                <legend>Options à comparer</legend>
                {Object.entries(resolutionOptions).map(([id, label]) => {
                  const kind = id as ResolutionKind;
                  const active = form.options.some((o) => o.kind === kind);
                  return (
                    <label key={id}>
                      <input
                        disabled={reviewOnly}
                        type="checkbox"
                        checked={active}
                        onChange={(e) => toggle(kind, e.target.checked)}
                      />
                      {label}
                    </label>
                  );
                })}
              </fieldset>
              {form.options.map((o) => (
                <fieldset className="template-field" key={o.kind}>
                  <legend>{resolutionOptions[o.kind]}</legend>
                  <label>
                    Déroulement proposé
                    <textarea
                      readOnly={reviewOnly}
                      maxLength={180}
                      value={o.description}
                      onChange={(e) =>
                        changeOption(o.kind, { description: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Coût estimé
                    <input
                      readOnly={reviewOnly}
                      maxLength={80}
                      value={o.cost}
                      onChange={(e) =>
                        changeOption(o.kind, { cost: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    Délai estimé
                    <input
                      readOnly={reviewOnly}
                      maxLength={80}
                      value={o.duration}
                      onChange={(e) =>
                        changeOption(o.kind, { duration: e.target.value })
                      }
                    />
                  </label>
                </fieldset>
              ))}
              <label>
                Choix du client
                <select
                  disabled={reviewOnly}
                  value={form.choice}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      choice: e.target.value as SavedSheet["choice"],
                    })
                  }
                >
                  <option value="">En réflexion</option>
                  {form.options.map((o) => (
                    <option key={o.kind} value={o.kind}>
                      {resolutionOptions[o.kind]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Prochaine démarche
                <input
                  readOnly={reviewOnly}
                  maxLength={240}
                  value={form.nextAction}
                  onChange={(e) =>
                    setForm({ ...form, nextAction: e.target.value })
                  }
                />
              </label>
              <label>
                Date prévue
                <input
                  readOnly={reviewOnly}
                  type="date"
                  value={form.reviewOn}
                  onChange={(e) =>
                    setForm({ ...form, reviewOn: e.target.value })
                  }
                />
              </label>
            </fieldset>
            {error && <p role="alert">{error}</p>}
            <div className="modal-footer">
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={close}
              >
                {reviewOnly ? "Recharger la fiche" : "Annuler"}
              </button>
              <button
                className="primary"
                disabled={busy || reviewOnly || !autosave.ready || readOnly}
              >
                Enregistrer la fiche
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
