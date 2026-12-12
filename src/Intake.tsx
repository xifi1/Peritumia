import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import {
  protectedCompanyName,
  type CompanySnapshot,
} from "../shared/matter-companies";
import { api } from "./api";
import { Modal } from "./components";
import type { Matter } from "./types";
import {
  decisionLabels,
  initialParty,
  partyRoleLabels,
  partyRoles,
  type DecisionKind,
  type IntakeDetails,
  type IntakeMatch,
  type IntakeParty,
  type IntakeRegistry,
  type IntakeSummary,
  type PartyRole,
} from "../shared/intake";
import "./intake.css";

const CompanySearch = lazy(() => import("./CompanySearch"));
type PartyInput = {
  name: string;
  role: PartyRole;
  aliases: string;
  company?: CompanySnapshot & { sourceToken?: string };
};
const areas = [
  "Droit civil",
  "Droit commercial",
  "Droit social",
  "Droit pénal",
  "Droit administratif",
  "Droit immobilier",
  "Droit de la famille",
  "Autre",
];
type EditorProps = {
  mode: "matter" | "contact" | "parties";
  team?: boolean;
  file?: IntakeSummary | undefined;
  matter?: Matter;
  onClose: () => void;
  onMatter?: (m: Matter) => void | Promise<void>;
  onSaved?: (f: IntakeSummary) => void;
};
export function IntakeEditor({
  mode,
  team,
  file,
  matter,
  onClose,
  onMatter,
  onSaved,
}: EditorProps) {
  const opening = mode === "matter";
  const [values, setValues] = useState<PartyInput[]>(() =>
    (file?.parties ?? [initialParty(matter?.client)]).map((p) => ({
      ...p,
      aliases: p.aliases.join("\n"),
    })),
  );
  const [matches, setMatches] = useState<IntakeMatch[]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());
  function change(parties: PartyInput[]) {
    setValues(parties);
    setMatches(undefined);
    setError("");
  }
  function update(i: number, value: Partial<PartyInput>) {
    change(values.map((p, n) => (n === i ? { ...p, ...value } : p)));
  }
  function confirmRemoval(p: PartyInput) {
    return (
      !p.company ||
      !file?.matterId ||
      !file.parties.some((old) => old.company?.siren === p.company?.siren) ||
      window.confirm(
        "Dissocier cette entreprise à l’enregistrement ? La veille BODACC et son historique seront supprimés. Les pièces INPI resteront dans le dossier.",
      )
    );
  }
  function parties() {
    return values.map((p) => ({
      role: p.role,
      company: p.company && {
        siren: p.company.siren,
        sourceToken: p.company.sourceToken,
      },
      name: p.name.trim(),
      aliases: p.aliases
        .split("\n")
        .map((n) => n.trim())
        .filter(Boolean),
    }));
  }
  async function check() {
    return await api<IntakeMatch[]>("/intake/preview", {
      parties: parties(),
      fileId: file?.id,
      matterId: matter?.id,
    });
  }
  async function verify() {
    setBusy(true);
    setError("");
    try {
      setMatches(await check());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      let reviewed = matches;
      if (opening && !reviewed) {
        const found = await check();
        reviewed = found;
        setMatches(found);
        if (found.length) {
          setError(
            "Consultez les rapprochements avant de confirmer l’ouverture du dossier.",
          );
          return;
        }
      }
      const payload = parties();
      if (opening) {
        const created = await api<Matter>("/matters", {
          ...Object.fromEntries(fields),
          client: payload[0].name,
          intake: {
            parties: payload,
            contactId: file?.id,
            expected: file?.revision,
            reviewed: reviewed?.map((m) => m.key),
          },
        });
        await onMatter?.(created);
      } else if (mode === "contact") {
        onSaved?.(
          await api<IntakeSummary>("/intake/contacts", {
            id: requestId,
            parties: payload,
          }),
        );
      } else {
        const path = file
          ? "/intake/files/" + file.id + "/parties"
          : "/intake/matters/" + matter!.id;
        onSaved?.(
          await api<IntakeSummary>(path, {
            expected: file?.revision ?? 0,
            parties: payload,
            removedCompanies: file?.parties.flatMap((p) =>
              p.company &&
              !payload.some((n) => n.company?.siren === p.company?.siren)
                ? [p.company.siren]
                : [],
            ),
          }),
        );
      }
    } catch (e) {
      if ((e as { status?: number }).status === 409) setMatches(undefined);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      title={
        opening
          ? "Nouveau dossier"
          : mode === "contact"
            ? "Nouveau premier contact"
            : "Parties à vérifier"
      }
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form className="modal-form intake-form" onSubmit={save}>
        {opening && (
          <label>
            Intitulé du dossier
            <input
              name="title"
              autoFocus
              required
              maxLength={200}
              placeholder="Ex. Litige commercial — Société Martin"
            />
          </label>
        )}
        <fieldset disabled={busy} className="intake-party-fields">
          <legend>Parties et premiers contacts</legend>
          {values.map((p, i) => (
            <div className="intake-person" key={i}>
              <label>
                {i === 0
                  ? "Client ou organisation"
                  : "Nom de la partie " + (i + 1)}
                <input
                  autoFocus={!opening && i === 0}
                  required
                  maxLength={200}
                  value={p.name}
                  readOnly={Boolean(matter || file?.matterId) && i === 0}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
              </label>
              {p.company && (
                <div className="intake-company">
                  <strong>
                    {p.company.name} · SIREN {p.company.siren}
                  </strong>
                  <span>{p.company.address}</span>
                  {p.company.leaders.length > 0 && (
                    <span>
                      Dirigeants déclarés · {p.company.leaders.join(", ")}
                    </span>
                  )}
                  {p.name !== p.company.name && (
                    <p>
                      Vérifiez que « {p.name} » correspond à cette entreprise
                      avant l’enregistrement.
                    </p>
                  )}
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      if (confirmRemoval(p)) update(i, { company: undefined });
                    }}
                  >
                    Dissocier l’entreprise
                  </button>
                </div>
              )}
              <Suspense fallback={<span>Ouverture du répertoire…</span>}>
                <CompanySearch
                  onSelect={(company) => {
                    if (
                      p.company &&
                      company.siren !== p.company.siren &&
                      !confirmRemoval(p)
                    )
                      return;
                    const locked = Boolean(matter || file?.matterId) && i === 0;
                    if (
                      locked &&
                      p.name !== company.name &&
                      !window.confirm(
                        "Rattacher « " +
                          company.name +
                          " » au client « " +
                          p.name +
                          " » ? Le nom du client au dossier restera inchangé.",
                      )
                    )
                      return;
                    const displayName =
                      company.name === protectedCompanyName
                        ? ((!p.company || p.company.siren === company.siren) &&
                            p.name.trim()) ||
                          "Entreprise · SIREN " + company.siren
                        : company.name;
                    update(i, {
                      company,
                      name: locked ? p.name : displayName.slice(0, 200),
                    });
                  }}
                />
              </Suspense>
              {i > 0 && (
                <label>
                  Rôle de la partie {i + 1}
                  <select
                    value={p.role}
                    onChange={(e) =>
                      update(i, { role: e.target.value as PartyRole })
                    }
                  >
                    {partyRoles.map((r) => (
                      <option key={r} value={r}>
                        {partyRoleLabels[r]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Autres noms de {p.name || "cette partie"} (un par ligne)
                <textarea
                  value={p.aliases}
                  rows={2}
                  placeholder="Nom d’usage, ancienne dénomination…"
                  onChange={(e) => update(i, { aliases: e.target.value })}
                />
              </label>
              {i > 0 && (
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    if (confirmRemoval(p))
                      change(values.filter((_, n) => n !== i));
                  }}
                >
                  Retirer la partie {i + 1}
                </button>
              )}
            </div>
          ))}
          {values.length < 30 && (
            <button
              type="button"
              className="secondary"
              onClick={() =>
                change([...values, { name: "", role: "adverse", aliases: "" }])
              }
            >
              Ajouter une partie
            </button>
          )}
        </fieldset>
        {opening && (
          <div className="form-grid">
            <label>
              Matière
              <select name="area">
                {areas.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            <label>
              Organisation prévue
              <select name="visibility">
                <option value="private">Privé</option>
                {team && <option value="team">Partagé avec le cabinet</option>}
              </select>
            </label>
          </div>
        )}
        <button
          className="text-button"
          type="button"
          disabled={busy || values.some((p) => !p.name.trim())}
          onClick={verify}
        >
          Vérifier les noms
        </button>
        {matches && <MatchList matches={matches} />}
        {team && (
          <p className="field-help">
            À l’enregistrement, un rapprochement privé est adressé au confrère
            qui détient la fiche concernée.
          </p>
        )}
        {error && (
          <p role="alert" className="workflow-error">
            {error}
          </p>
        )}
        <div className="modal-footer">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={onClose}
          >
            Annuler
          </button>
          <button className="primary" disabled={busy}>
            {opening
              ? "Créer le dossier"
              : mode === "contact"
                ? "Enregistrer le premier contact"
                : "Enregistrer et vérifier"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
function MatchList({ matches }: { matches: IntakeMatch[] }) {
  return (
    <div aria-live="polite">
      {matches.length ? (
        <>
          <h3>Rapprochements à examiner</h3>
          <ul>
            {matches.map((m, i) => (
              <li key={i}>
                {m.query} → {m.party} · {partyRoleLabels[m.role]} · {m.source}
                {m.siren && <strong> · Même SIREN {m.siren}</strong>}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>
          Aucun rapprochement parmi les fiches et dossiers auxquels vous avez
          accès.
        </p>
      )}
    </div>
  );
}
export function Review({
  fileId,
  onClose,
  onEdit,
  onCreate,
  team,
}: {
  fileId: string;
  onClose: () => void;
  onEdit: (f: IntakeSummary) => void;
  onCreate?: (f: IntakeSummary) => void;
  team: boolean;
}) {
  const [file, setFile] = useState<IntakeDetails>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<DecisionKind>("discuss");
  const [source, setSource] = useState("");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const [decisionId, setDecisionId] = useState(() => crypto.randomUUID());
  useEffect(() => {
    let live = true;
    api<IntakeDetails>("/intake/files/" + fileId).then(
      (r) => {
        if (live) setFile(r);
      },
      (e) => {
        if (live) setError(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [fileId]);
  async function decide(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    setError("");
    setBusy(true);
    setSaved(false);
    try {
      setFile(
        await api<IntakeDetails>("/intake/files/" + file.id + "/decisions", {
          id: decisionId,
          expected: file.revision,
          outcome,
          note,
          source,
        }),
      );
      setDecisionId(crypto.randomUUID());
      setNote("");
      setSaved(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Contrôle des conflits d’intérêts" onClose={onClose}>
      <div className="modal-form intake-form">
        {file && (
          <>
            <h3>{file.parties[0].name}</h3>
            <ul>
              {file.parties.map((p, i) => (
                <li key={i}>
                  {p.name} · {partyRoleLabels[p.role]}
                  {p.company && " · SIREN " + p.company.siren}
                  {p.aliases.length ? " · " + p.aliases.join(", ") : ""}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="secondary"
              onClick={() => onEdit(file)}
            >
              Modifier les parties et vérifier
            </button>
            <MatchList matches={file.matches} />
            {team && (
              <p className="field-help">
                Les titulaires de fiches privées peuvent vous répondre depuis
                leurs premiers contacts.
              </p>
            )}
            {file.replies.map((r) => (
              <p key={r.id}>
                {r.label} · {r.colleague} ·{" "}
                {r.outcome === "discuss"
                  ? "Échange demandé"
                  : "Vérification terminée"}
              </p>
            ))}
            <form className="modal-form" onSubmit={decide}>
              <h3>Consigner ma décision</h3>
              <label>
                Décision
                <select
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value as DecisionKind)}
                >
                  {Object.entries(decisionLabels).map(([v, label]) => (
                    <option
                      key={v}
                      value={v}
                      disabled={v === "homonym" && !file.matches.length}
                    >
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {file.matches.length > 0 && (
                <label>
                  Rapprochement concerné
                  <select
                    value={source}
                    required={outcome === "homonym"}
                    onChange={(e) => setSource(e.target.value)}
                  >
                    <option value="">Ensemble du contrôle</option>
                    {file.matches.map((m) => (
                      <option key={m.key} value={m.key}>
                        {m.query} / {m.party} · {m.source}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Motif de ma décision
                <textarea
                  rows={2}
                  maxLength={1200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <button className="primary" disabled={busy}>
                Enregistrer ma décision
              </button>
            </form>
            {saved && <p role="status">Décision enregistrée.</p>}
            {file.decisions.length > 0 && (
              <>
                <h3>Mes décisions</h3>
                <ul>
                  {file.decisions.map((d) => (
                    <li key={d.id}>
                      {new Date(d.at).toLocaleDateString("fr-FR")} ·{" "}
                      {decisionLabels[d.outcome]}
                      {d.source ? " · " + d.source : ""}
                      {d.note ? " · " + d.note : ""}
                    </li>
                  ))}
                </ul>
              </>
            )}
            {!file.matterId && onCreate && (
              <button
                type="button"
                className="secondary"
                onClick={() => onCreate(file)}
              >
                Ouvrir un dossier pour ce contact
              </button>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="workflow-error">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
type View =
  | { kind: "contact" }
  | { kind: "list" }
  | { kind: "edit"; file?: IntakeSummary }
  | { kind: "review"; id: string };
export function IntakePanel({
  onChange,
  matter,
  team,
  onCreate,
}: {
  matter?: Matter;
  onChange?: () => void;
  team: boolean;
  onCreate?: (file: IntakeSummary) => void;
}) {
  const [view, setView] = useState<View>();
  const [registry, setRegistry] = useState<IntakeRegistry>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(0);
  useEffect(() => {
    if (matter || !team) return;
    let live = true;
    const load = () =>
      api<{ count: number }>("/intake/pending").then(
        (r) => {
          if (live) setPending(r.count);
        },
        () => {},
      );
    void load();
    window.addEventListener("focus", load);
    return () => {
      live = false;
      window.removeEventListener("focus", load);
    };
  }, [matter, team]);
  async function open() {
    setBusy(true);
    setError("");
    try {
      if (matter) {
        const file = await api<IntakeSummary | null>(
          "/intake/matters/" + matter.id,
        );
        setView(file ? { kind: "review", id: file.id } : { kind: "edit" });
      } else {
        const result = await api<IntakeRegistry>("/intake");
        setRegistry(result);
        setPending(result.requests.length);
        setView({ kind: "list" });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function reply(id: string, outcome: string) {
    setBusy(true);
    setError("");
    try {
      const result = await api<IntakeRegistry>("/intake/requests/" + id, {
        outcome,
      });
      setRegistry(result);
      setPending(result.requests.length);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="intake-actions">
      <button className="secondary" disabled={busy} onClick={open}>
        {matter ? "Contrôle des parties" : "Premiers contacts et conflits"}
        {!matter && pending > 0 && <span> · {pending} à vérifier</span>}
      </button>
      {error && (
        <p className="workflow-error" role="alert">
          {error}
        </p>
      )}
      {view?.kind === "list" && registry && (
        <Modal
          title="Premiers contacts et conflits"
          onClose={() => setView(undefined)}
        >
          <div className="modal-form">
            <button
              className="primary"
              onClick={() => setView({ kind: "contact" })}
            >
              Nouveau premier contact
            </button>
            <h3>Mes contacts sans dossier</h3>
            {!registry.contacts.length && (
              <p>Aucun premier contact enregistré.</p>
            )}
            {registry.contacts.map((c) => (
              <button
                key={c.id}
                className="secondary"
                onClick={() => setView({ kind: "review", id: c.id })}
              >
                {c.parties[0].name} ·{" "}
                {new Date(c.createdAt).toLocaleDateString("fr-FR")}
              </button>
            ))}
            {registry.requests.length > 0 && (
              <h3>Vérifications privées à traiter</h3>
            )}
            {registry.requests.map((r) => (
              <div className="matter-note" key={r.id}>
                <p>
                  {r.requester} demande une vérification concernant {r.name} ·{" "}
                  {r.source}.
                </p>
                <div className="matter-work-actions">
                  <button
                    disabled={busy}
                    className="secondary"
                    onClick={() => reply(r.id, "clear")}
                  >
                    Signaler la vérification terminée
                  </button>
                  <button
                    disabled={busy}
                    className="secondary"
                    onClick={() => reply(r.id, "discuss")}
                  >
                    Demander un échange
                  </button>
                </div>
              </div>
            ))}
            {registry.replies.length > 0 && <h3>Réponses reçues</h3>}
            {registry.replies.map((r) => (
              <button
                key={r.id}
                className="secondary"
                onClick={() => setView({ kind: "review", id: r.fileId })}
              >
                {r.label} · {r.colleague} ·{" "}
                {r.outcome === "discuss"
                  ? "Échange demandé"
                  : "Vérification terminée"}
              </button>
            ))}
            {error && <p role="alert">{error}</p>}
          </div>
        </Modal>
      )}
      {view?.kind === "review" && (
        <Review
          fileId={view.id}
          team={team}
          onClose={() => setView(undefined)}
          onEdit={(file) => setView({ kind: "edit", file })}
          onCreate={
            onCreate
              ? (file) => {
                  setView(undefined);
                  onCreate(file);
                }
              : undefined
          }
        />
      )}
      {(view?.kind === "edit" || view?.kind === "contact") && (
        <IntakeEditor
          mode={view.kind === "edit" ? "parties" : "contact"}
          file={view.kind === "edit" ? view.file : undefined}
          matter={matter}
          team={team}
          onClose={() => setView(undefined)}
          onSaved={(file) => {
            onChange?.();
            setView({ kind: "review", id: file.id });
          }}
        />
      )}
    </div>
  );
}
