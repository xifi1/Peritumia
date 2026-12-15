import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import {
  protectedCompanyName,
  type CompanySnapshot,
} from "../shared/matter-companies";
import { api, uploadForm, uploadPiece } from "./api";
import { identifyDocument } from "../shared/office-intake";
import { Modal } from "./components";
import { useInputDraft, useResumeInput } from "./inputDrafts";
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
import { ContactQuestionnaires, TransferQuestionnaire } from "./Questionnaires";

const CompanySearch = lazy(() => import("./CompanySearch"));
type PartyInput = {
  name: string;
  role: PartyRole;
  aliases: string;
  companyQuery?: string;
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
  const [title, setTitle] = useState("");
  const [area, setArea] = useState(areas[0]);
  const [source, setSource] = useState<{
    file: File;
    hash: string;
    hints: ReturnType<typeof identifyDocument>;
  }>();
  const [documentFields, setDocumentFields] = useState<Record<string, string>>(
    {},
  );
  const [visibility, setVisibility] = useState("private");
  const [questionnaireId, setQuestionnaireId] = useState("");
  const [expectedHash, setExpectedHash] = useState("");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const draft = useInputDraft(
    ["intake", mode, file?.id, file?.revision].join(":"),
    matter?.id ?? file?.matterId ?? "",
    {
      requestId,
      title,
      area,
      visibility,
      questionnaireId,
      documentFields,
      expectedHash,
      parties: values.map(({ company, ...party }) => ({
        ...party,
        company: company && { ...company, sourceToken: undefined },
      })),
    },
    (saved) => {
      setTitle(saved.title);
      setArea(saved.area);
      setVisibility(saved.visibility);
      setQuestionnaireId(saved.questionnaireId ?? "");
      setDocumentFields(saved.documentFields);
      setExpectedHash(saved.expectedHash);
      setRequestId(saved.requestId);
      setSource(undefined);
      change(saved.parties);
    },
  );
  const missingCompany = values.some(
    ({ company }) =>
      company &&
      !company.sourceToken &&
      !file?.parties.some((party) => party.company?.siren === company.siren),
  );
  function documentField(name: string, initial: string) {
    return {
      name,
      value: documentFields[name] ?? initial,
      onChange: (
        event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => setDocumentFields({ ...documentFields, [name]: event.target.value }),
    };
  }
  function detach() {
    setSource(undefined);
    setExpectedHash("");
    setDocumentFields({});
  }
  async function prepare(file: File) {
    setError("");
    setBusy(true);
    try {
      const piece = await uploadPiece(file, "", true);
      if (expectedHash && piece.contentHash !== expectedHash)
        throw new Error(
          "Ce fichier diffère de la pièce initiale. Sélectionnez l’original ou retirez le document du brouillon.",
        );
      const hints = identifyDocument(piece);
      setSource({ file, hash: piece.contentHash!, hints });
      if (expectedHash) return;
      setExpectedHash(piece.contentHash!);
      setTitle((old) => old || hints.title);
      setArea(hints.area);
      const next = [...values];
      if (!next[0].name && hints.name)
        next[0] = { ...next[0], name: hints.name };
      if (hints.adverse && next.length === 1 && hints.adverse !== next[0].name)
        next.push({ name: hints.adverse, role: "adverse", aliases: "" });
      change(next);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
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
  const reconfirmParties = !!(
    opening &&
    file &&
    questionnaireId &&
    (values.length !== file.parties.length ||
      parties().some((party, i) => {
        const old = file.parties[i];
        return (
          old.name !== party.name ||
          old.role !== party.role ||
          old.company?.siren !== party.company?.siren ||
          !!party.company?.sourceToken ||
          JSON.stringify(old.aliases) !== JSON.stringify(party.aliases)
        );
      }))
  );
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
    if (missingCompany || (expectedHash && !source) || !draft.ready) return;
    const fields = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      let reviewed = matches;
      if (opening && !reviewed) {
        const found = await check();
        reviewed = found;
        setMatches(found);
        if (found.length || reconfirmParties) {
          setError(
            reconfirmParties
              ? "Confirmez votre décision pour les parties modifiées."
              : "Consultez les rapprochements avant de confirmer l’ouverture du dossier.",
          );
          return;
        }
      }
      const payload = parties();
      if (opening) {
        const input = {
          ...Object.fromEntries(fields),
          client: payload[0].name,
          intake: {
            parties: payload,
            contactId: file?.id,
            questionnaireId: questionnaireId || undefined,
            questionnaireStamp: fields.get("questionnaireStamp") || undefined,
            confirmedParties:
              reconfirmParties && fields.has("confirmedParties"),
            expected: file?.revision,
            reviewed: reviewed?.map((m) => m.key),
          },
        };
        const created = source
          ? await uploadForm<Matter>(
              "/api/matters/from-document",
              source.file,
              {
                payload: JSON.stringify({
                  ...input,
                  confirmed: {
                    hash: source.hash,
                    dates: source.hints.dates.flatMap((c, i) =>
                      fields.has("chooseDate" + i)
                        ? [
                            {
                              date: c.date,
                              page: c.page,
                              label: fields.get("dateTitle" + i),
                            },
                          ]
                        : [],
                    ),
                    requests: source.hints.exhibits.filter((_, i) =>
                      fields.has("chooseExhibit" + i),
                    ),
                  },
                }),
              },
            )
          : await api<Matter>("/matters", input);
        void draft.clear();
        await onMatter?.(created);
      } else if (mode === "contact") {
        onSaved?.(
          await api<IntakeSummary>("/intake/contacts", {
            id: requestId,
            parties: payload,
          }),
        );
        void draft.clear();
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
        void draft.clear();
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
        {draft.status}
        {missingCompany && (
          <p>
            Pour valider le rattachement, recherchez de nouveau chaque
            entreprise ajoutée au brouillon ou dissociez-la.
          </p>
        )}
        {opening && !file && (
          <details
            className="intake-from-file"
            open={source || expectedHash ? true : undefined}
          >
            <summary>Préremplir depuis un document</summary>
            {!source ? (
              <label>
                Assignation, contrat, Kbis ou écritures
                <input
                  type="file"
                  disabled={busy}
                  accept=".pdf,.docx,.txt,.md"
                  onChange={(event) => {
                    const el = event.currentTarget;
                    const f = el.files?.[0];
                    el.value = "";
                    if (f) void prepare(f);
                  }}
                />
              </label>
            ) : (
              <>
                <p>
                  <strong>{source.file.name}</strong> · Le texte extrait sera
                  classé en pièce n° 1. Conservez votre original.
                </p>
                <p>
                  Relisez les données proposées et vérifiez le sens des parties
                  avant de créer le dossier.
                </p>
                {source.hints.identifiers.length > 0 && (
                  <p>
                    SIREN ou SIRET repéré ·{" "}
                    {source.hints.identifiers.join(", ")}. Utilisez la recherche
                    d’entreprises pour vérifier le rattachement.
                  </p>
                )}
                {source.hints.adverse && values.length === 2 && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={() =>
                      change([
                        { ...values[1], role: "client" },
                        { ...values[0], role: "adverse" },
                      ])
                    }
                  >
                    Inverser client et adversaire
                  </button>
                )}
                <label>
                  Juridiction
                  <input
                    {...documentField("court", source.hints.court)}
                    maxLength={200}
                  />
                </label>
                <label>
                  Numéro de RG
                  <input
                    {...documentField("docket", source.hints.docket)}
                    maxLength={45}
                  />
                </label>
                <label>
                  Coordonnées à conserver
                  <textarea
                    {...documentField(
                      "contacts",
                      source.hints.contacts.join("\n"),
                    )}
                    rows={2}
                    maxLength={1000}
                  />
                </label>
                {source.hints.dates.length > 0 && (
                  <fieldset>
                    <legend>Dates à confirmer</legend>
                    <p>
                      Seules les dates cochées deviennent vos échéances, avec un
                      rappel la veille.
                    </p>
                    {source.hints.dates.map((c, i) => (
                      <div className="opening-date" key={i}>
                        <label>
                          <input type="checkbox" name={"chooseDate" + i} />
                          {c.date.split("-").reverse().join("/")} · page ou bloc{" "}
                          {c.page}
                        </label>
                        <small>{c.excerpt}</small>
                        <input
                          aria-label={"Intitulé de la date " + (i + 1)}
                          {...documentField("dateTitle" + i, c.label)}
                          maxLength={240}
                        />
                      </div>
                    ))}
                  </fieldset>
                )}
                {source.hints.exhibits.length > 0 && (
                  <fieldset>
                    <legend>Justificatifs à demander au client</legend>
                    {source.hints.exhibits.map((s, i) => (
                      <label key={i}>
                        <input type="checkbox" name={"chooseExhibit" + i} />
                        {s}
                      </label>
                    ))}
                  </fieldset>
                )}
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={detach}
                >
                  Retirer le document et garder l’intitulé et les parties
                </button>
              </>
            )}
            {expectedHash && !source && (
              <p>
                Sélectionnez de nouveau le document d’origine pour retrouver ses
                champs.{" "}
                <button type="button" className="text-button" onClick={detach}>
                  Continuer sans le document
                </button>
              </p>
            )}
            {!source && (
              <small>
                Lecture locale du texte disponible. Les données restent à
                vérifier. Aucune consultation externe automatique.
              </small>
            )}
            {busy && !source && <p role="status">Lecture en cours…</p>}
          </details>
        )}
        {opening && (
          <label>
            Intitulé du dossier
            <input
              name="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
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
                  key={source?.hash || "manual"}
                  query={p.companyQuery ?? source?.hints.identifiers[i] ?? ""}
                  setQuery={(companyQuery) =>
                    setValues((old) =>
                      old.map((party, index) =>
                        index === i ? { ...party, companyQuery } : party,
                      ),
                    )
                  }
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
                      companyQuery: "",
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
        {opening && file && !file.matterId && (
          <TransferQuestionnaire
            fileId={file.id}
            value={questionnaireId}
            choose={setQuestionnaireId}
          />
        )}
        {opening && (
          <div className="form-grid">
            <label>
              Matière
              <select
                name="area"
                value={area}
                onChange={(e) => setArea(e.target.value)}
              >
                {areas.map((a) => (
                  <option key={a}>{a}</option>
                ))}
              </select>
            </label>
            <label>
              Organisation prévue
              <select
                name="visibility"
                value={visibility}
                onChange={(e) => setVisibility(e.target.value)}
              >
                <option value="private">Privé</option>
                {team && <option value="team">Partagé avec le cabinet</option>}
              </select>
            </label>
          </div>
        )}
        <button
          className="text-button"
          type="button"
          disabled={
            busy || missingCompany || values.some((p) => !p.name.trim())
          }
          onClick={verify}
        >
          Vérifier les noms
        </button>
        {matches && <MatchList matches={matches} />}
        {reconfirmParties && (
          <div className="portal-fields">
            {matches ? (
              <label className="portal-check" key={questionnaireId}>
                <input type="checkbox" name="confirmedParties" required />
                J’ai revérifié les parties modifiées et les rapprochements. Je
                confirme l’intervention et la reprise du questionnaire.
              </label>
            ) : (
              <p className="field-help">
                Vérifiez les noms avant de reprendre le questionnaire pour les
                parties modifiées.
              </p>
            )}
          </div>
        )}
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
          <button
            className="primary"
            disabled={
              busy ||
              !draft.ready ||
              missingCompany ||
              (!!expectedHash && !source)
            }
          >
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
  const draft = useInputDraft(
    file ? "intake-decision:" + file.id + ":" + file.revision : null,
    file?.matterId ?? "",
    { source, outcome, note },
    (saved) => {
      setNote(saved.note);
      setOutcome(saved.outcome);
      setSource(saved.source);
    },
  );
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
      void draft.clear();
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
              <p className="field-help">
                Vérifiez aussi les anciens clients, les intérêts en présence et
                les risques de conflit à l’échelle du cabinet. Avant d’agir,
                contrôlez le mandat et les pouvoirs spéciaux nécessaires.
              </p>
              {draft.status}
              <label>
                Décision
                <select
                  value={outcome}
                  onChange={(e) => {
                    if (e.target.value === "cleared") setSource("");
                    setOutcome(e.target.value as DecisionKind);
                  }}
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
              {file.matches.length > 0 && outcome !== "cleared" && (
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
            {(file.decisions.length > 0 || !!file.history?.length) && (
              <>
                <h3>Mes décisions</h3>
                <ul>
                  {[...file.decisions, ...(file.history ?? [])].map((d) => (
                    <li key={d.id}>
                      {(d.revision !== file.revision ||
                        file.history?.includes(d)) && (
                        <strong>
                          Décision antérieure, sans effet sur le contrôle actuel
                          ·{" "}
                        </strong>
                      )}
                      {new Date(d.at).toLocaleDateString("fr-FR")} ·{" "}
                      {decisionLabels[d.outcome]}
                      {d.source ? " · " + d.source : ""}
                      {d.note ? " · " + d.note : ""}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <ContactQuestionnaires key={file.id} file={file} />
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
  useResumeInput(matter?.id ?? "", (key) => {
    const [type, mode, fileId] = key.split(":");
    if ((type === "intake-decision" || type === "intake-questionnaire") && mode)
      setView({ kind: "review", id: mode });
    else if (type === "intake" && mode === "contact" && !fileId)
      setView({ kind: "contact" });
    else if (type === "intake" && (mode === "parties" || mode === "contact")) {
      if (!fileId) setView({ kind: "edit" });
      else
        void api<IntakeDetails>(
          "/intake/files/" + encodeURIComponent(fileId),
        ).then(
          (file) => {
            if (String(file.revision) === key.split(":")[3])
              setView({ kind: "edit", file });
            else setError("Les parties ont été modifiées depuis cette saisie.");
          },
          (e: Error) => setError(e.message),
        );
    } else return;
    return true;
  });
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
