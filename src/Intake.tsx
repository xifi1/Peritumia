import {
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  protectedCompanyName,
  type CompanySnapshot,
} from "../shared/matter-companies";
import { api, uploadForm, uploadPiece } from "./api";
import { identifyDocument } from "../shared/office-intake";
import { focusRow, Modal } from "./components";
import { DraftPreview } from "./ResumeWork";
import {
  useInputDraft,
  useResumeInput,
  type ResumeRequest,
} from "./inputDrafts";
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
import {
  ContactQuestionnaires,
  TransferQuestionnaire,
  useOpeningQuestionnaire,
} from "./Questionnaires";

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
async function saveDraft(draft: ReturnType<typeof useInputDraft>) {
  if (!(await draft.flush()))
    throw new Error(
      "Vérifiez l’enregistrement du brouillon avant de continuer.",
    );
  const revision = draft.revision();
  return revision !== undefined && draft.identity
    ? { ...draft.identity, revision }
    : undefined;
}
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
  const questionnaire = useOpeningQuestionnaire(
    opening && !file?.matterId ? file?.id : undefined,
  );
  const questionnaireId = questionnaire.value;
  const [confirmedParties, setConfirmedParties] = useState(false);
  function chooseQuestionnaire(id: string) {
    questionnaire.choose(id);
    setConfirmedParties(false);
  }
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
      chooseQuestionnaire(saved.questionnaireId ?? "");
      setDocumentFields(saved.documentFields);
      setExpectedHash(saved.expectedHash);
      setRequestId(saved.requestId);
      setSource(undefined);
      change(saved.parties);
    },
    { requireLoaded: true },
  );
  const editorForm = useRef<HTMLFormElement>(null);
  useLayoutEffect(() => {
    editorForm.current
      ?.querySelector<HTMLInputElement>(
        opening ? 'input[name="title"]' : ".intake-person input",
      )
      ?.focus();
  }, [opening]);
  const addParty = useRef<HTMLButtonElement>(null);
  const lastParty = useRef<HTMLInputElement>(null);
  const focusParty = useRef<"add" | "remove" | null>(null);
  useLayoutEffect(() => {
    const action = focusParty.current;
    if (!action) return;
    focusParty.current = null;
    const target = (action === "add" ? lastParty : addParty).current;
    if (!target) return;
    target.focus({ preventScroll: true });
    // L’ajout décale le bouton qui servait d’ancre au défilement du dialogue.
    const frame = requestAnimationFrame(() => {
      if (target === document.activeElement)
        target.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [values.length]);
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
    setConfirmedParties(false);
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
  function validParties() {
    const invalid = parties().findIndex(
      (p) =>
        !p.name ||
        p.aliases.length > 12 ||
        p.aliases.some((a) => a.length > 200),
    );
    if (invalid < 0) return true;
    setError(
      "Partie " +
        (invalid + 1) +
        " · Indiquez un nom, puis au maximum 12 autres noms de 200 caractères chacun.",
    );
    return false;
  }
  async function check() {
    return await api<IntakeMatch[]>("/intake/preview", {
      parties: parties(),
      fileId: file?.id,
      matterId: matter?.id,
    });
  }
  async function verify() {
    if (busy || !validParties()) return;
    setMatches(undefined);
    setConfirmedParties(false);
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
  const canSave =
    !busy &&
    draft.ready &&
    !missingCompany &&
    (!expectedHash || !!source) &&
    questionnaire.ready &&
    (!reconfirmParties || (!!matches && confirmedParties));
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!canSave || !validParties()) return;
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
      const inputDraft = await saveDraft(draft);
      const payload = parties();
      if (opening) {
        const input = {
          ...Object.fromEntries(fields),
          client: payload[0].name,
          intake: {
            inputDraft,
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
        draft.consumed(inputDraft?.revision);
        await onMatter?.(created);
      } else if (mode === "contact") {
        const created = await api<IntakeSummary>("/intake/contacts", {
          id: requestId,
          parties: payload,
          inputDraft,
        });
        draft.consumed(inputDraft?.revision);
        onSaved?.(created);
      } else {
        const path = file
          ? "/intake/files/" + file.id + "/parties"
          : "/intake/matters/" + matter!.id;
        const updated = await api<IntakeSummary>(path, {
          inputDraft,
          expected: file?.revision ?? 0,
          parties: payload,
          removedCompanies: file?.parties.flatMap((p) =>
            p.company &&
            !payload.some((n) => n.company?.siren === p.company?.siren)
              ? [p.company.siren]
              : [],
          ),
        });
        draft.consumed(inputDraft?.revision);
        onSaved?.(updated);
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
      onClose={onClose}
      closeDisabled={busy}
    >
      <form
        className="modal-form intake-form"
        ref={editorForm}
        onSubmit={save}
        inert={busy}
        aria-busy={busy}
      >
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
                  ref={i === values.length - 1 ? lastParty : undefined}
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
                Autres noms de {p.name || "cette partie"} (un par ligne, 12
                maximum)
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
                    if (confirmRemoval(p)) {
                      focusParty.current = "remove";
                      change(values.filter((_, n) => n !== i));
                    }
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
              ref={addParty}
              onClick={() => {
                focusParty.current = "add";
                change([...values, { name: "", role: "adverse", aliases: "" }]);
              }}
            >
              Ajouter une partie
            </button>
          )}
        </fieldset>
        {opening && file && !file.matterId && (
          <TransferQuestionnaire
            {...questionnaire}
            choose={chooseQuestionnaire}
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
        {matches && <MatchList matches={matches} focus={!error} />}
        {reconfirmParties && (
          <div className="portal-fields">
            {matches ? (
              <label className="portal-check" key={questionnaireId}>
                <input
                  type="checkbox"
                  name="confirmedParties"
                  required
                  checked={confirmedParties}
                  onChange={(e) => setConfirmedParties(e.target.checked)}
                />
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
          <p
            role="alert"
            className="workflow-error"
            tabIndex={-1}
            ref={focusRow}
            key={error}
          >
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
          <button className="primary" disabled={!canSave}>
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
function MatchList({
  matches,
  focus,
}: {
  matches: IntakeMatch[];
  focus?: boolean;
}) {
  return (
    <div
      aria-live="polite"
      ref={focus ? focusRow : undefined}
      tabIndex={focus ? -1 : undefined}
    >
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
  requested,
  onClose,
  onEdit,
  onCreate,
  team,
}: {
  fileId: string;
  requested?: ResumeRequest;
  onClose: () => void;
  onEdit: (f: IntakeSummary) => void;
  onCreate?: (f: IntakeSummary) => void;
  team: boolean;
}) {
  const [file, setFile] = useState<IntakeDetails>();
  const [stale, setStale] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const resumeKey = requested?.key;
  const decisionKey = file
    ? "intake-decision:" + file.id + ":" + file.revision
    : null;
  const oldDecision =
    requested &&
    file &&
    resumeKey?.startsWith("intake-decision:") &&
    (resumeKey !== decisionKey || requested.matterId !== (file.matterId ?? ""));
  const reason = useRef<HTMLTextAreaElement>(null);
  const resumeReason = useRef(resumeKey?.startsWith("intake-decision:"));
  useLayoutEffect(() => {
    if (!resumeKey && file?.id) heading.current?.focus();
  }, [file?.id, resumeKey]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<DecisionKind>("discuss");
  const [source, setSource] = useState("");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const [decisionId, setDecisionId] = useState(() => crypto.randomUUID());
  const draft = useInputDraft(
    oldDecision ? null : decisionKey,
    file?.matterId ?? "",
    { source, outcome, note },
    (saved) => {
      setNote(saved.note);
      setOutcome(saved.outcome);
      setSource(saved.source);
    },
    { requireLoaded: true },
  );
  useLayoutEffect(() => {
    if (!file || !draft.ready || !resumeReason.current || oldDecision) return;
    resumeReason.current = false;
    return focusRow(reason.current);
  }, [file, draft.ready, oldDecision]);
  async function refresh() {
    if (!file || busy) return;
    setError("");
    setBusy(true);
    try {
      await saveDraft(draft);
      const current = await api<IntakeDetails>("/intake/files/" + file.id);
      if (
        current.revision !== file.revision ||
        current.matterId !== file.matterId
      ) {
        setNote("");
      }
      setOutcome("discuss");
      setSource("");
      setFile(current);
      setStale(false);
      focusRow(heading.current);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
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
    if (!file || busy || saved || stale || !draft.ready) return;
    setError("");
    setBusy(true);
    try {
      const inputDraft = await saveDraft(draft);
      setFile(
        await api<IntakeDetails>("/intake/files/" + file.id + "/decisions", {
          id: decisionId,
          inputDraft,
          reviewStamp: file.reviewStamp,
          expected: file.revision,
          outcome,
          note,
          source,
        }),
      );
      draft.consumed(inputDraft?.revision);
      setDecisionId(crypto.randomUUID());
      setOutcome("discuss");
      setSource("");
      setNote("");
      setSaved(true);
    } catch (e) {
      if ((e as { status?: number }).status === 409) setStale(true);
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (oldDecision && requested) {
    const previous = requested.values as {
      outcome?: DecisionKind;
      note?: string;
    } | null;
    return (
      <DraftPreview
        title="Ancienne décision"
        context="Les parties ont changé. Ce brouillon reste disponible en lecture seule."
        draft={{
          ...requested,
          values: {
            outcome: previous?.outcome && decisionLabels[previous.outcome],
            note: previous?.note,
          },
        }}
        onClose={onClose}
      />
    );
  }
  return (
    <Modal
      title="Contrôle des conflits d’intérêts"
      onClose={onClose}
      closeDisabled={busy}
    >
      <div className="modal-form intake-form" inert={busy} aria-busy={busy}>
        {!file && !error && <p role="status">Chargement du contrôle…</p>}
        {file && (
          <>
            <h3 tabIndex={-1} ref={heading}>
              {file.parties[0].name}
            </h3>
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
            <form
              className="modal-form"
              onSubmit={decide}
              onChange={() => setSaved(false)}
            >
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
                  ref={reason}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </label>
              <button
                className="primary"
                disabled={busy || saved || stale || !draft.ready}
              >
                Enregistrer ma décision
              </button>
            </form>
            {saved && (
              <p role="status" tabIndex={-1} ref={focusRow}>
                Décision enregistrée.
              </p>
            )}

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
            <ContactQuestionnaires
              key={file.id}
              file={file}
              resumeKey={resumeKey}
            />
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
          <p
            role="alert"
            className="workflow-error"
            tabIndex={-1}
            ref={focusRow}
          >
            {error}
          </p>
        )}
        {stale && (
          <button className="secondary" type="button" onClick={refresh}>
            Actualiser le contrôle
          </button>
        )}
      </div>
    </Modal>
  );
}
type View =
  | { kind: "contact" }
  | { kind: "list" }
  | { kind: "edit"; file?: IntakeSummary }
  | { kind: "review"; id: string; requested?: ResumeRequest }
  | { kind: "previous"; draft: ResumeRequest };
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
  useResumeInput(matter?.id ?? "", (key, _, draft) => {
    const [type, mode, fileId] = key.split(":");
    if ((type === "intake-decision" || type === "intake-questionnaire") && mode)
      setView({ kind: "review", id: mode, requested: draft });
    else if (type === "intake" && mode === "contact" && !fileId)
      setView({ kind: "contact" });
    else if (type === "intake" && (mode === "parties" || mode === "contact")) {
      if (!fileId) setView({ kind: "edit" });
      else
        void api<IntakeDetails>(
          "/intake/files/" + encodeURIComponent(fileId),
        ).then(
          (file) => {
            if (
              (file.matterId ?? "") === draft.matterId &&
              String(file.revision) === key.split(":")[3]
            )
              setView({ kind: "edit", file });
            else setView({ kind: "previous", draft });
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
  const trigger = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const list = useRef<HTMLDivElement>(null);
  const answered = useRef(false);
  function close() {
    returning.current = true;
    setView(undefined);
  }
  useLayoutEffect(() => {
    if (busy) return;
    if (!view && returning.current) {
      returning.current = false;
      trigger.current?.focus();
    }
    if (view?.kind === "list" && answered.current) {
      answered.current = false;
      const next =
        list.current?.querySelector<HTMLButtonElement>(".matter-note button") ??
        list.current?.querySelector<HTMLButtonElement>(".primary");
      next?.focus();
    }
  }, [view, busy]);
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
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<IntakeRegistry>("/intake/requests/" + id, {
        outcome,
      });
      answered.current = true;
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
      <button
        ref={trigger}
        className="secondary"
        disabled={busy}
        onClick={open}
      >
        {matter ? "Contrôle des parties" : "Premiers contacts et conflits"}
        {!matter && pending > 0 && <span> · {pending} à vérifier</span>}
      </button>
      {error && !view && (
        <p className="workflow-error" role="alert" ref={focusRow} tabIndex={-1}>
          {error}
        </p>
      )}
      {view?.kind === "list" && registry && (
        <Modal
          title="Premiers contacts et conflits"
          onClose={close}
          closeDisabled={busy}
        >
          <div ref={list} className="modal-form intake-registry" inert={busy}>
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
            {error && (
              <p role="alert" ref={focusRow} tabIndex={-1}>
                {error}
              </p>
            )}
          </div>
        </Modal>
      )}
      {view?.kind === "previous" && (
        <DraftPreview
          title="Anciennes parties"
          context="Les parties ont été modifiées depuis cette saisie. Ce brouillon reste disponible en lecture seule."
          draft={view.draft}
          onClose={close}
        />
      )}
      {view?.kind === "review" && (
        <Review
          fileId={view.id}
          requested={view.requested}
          team={team}
          onClose={close}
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
          onClose={close}
          onSaved={(file) => {
            onChange?.();
            setView({ kind: "review", id: file.id });
          }}
        />
      )}
    </div>
  );
}
