import { TrialEntry } from "./TrialWorkspace";
import {
  useFlushInputDrafts,
  useInputDraft,
  useResumeInput,
} from "./inputDrafts";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "./api";
import OpenlegiSettings from "./OpenlegiSettings";
import type { Draft, Identity, OnboardingProgress, Status } from "./types";
import type { OpenlegiStatus } from "../shared/openlegi";
import "./onboarding.css";

const steps = [
  "Votre espace",
  "Votre IA",
  "Openlegi",
  "Euro-Office",
  "Premier document",
];
type OfficeStatus = { configured: boolean; ready: boolean };

export default function Onboarding({
  identity,
  progress,
  onProgress,
  onIdentityChange,
  status,
  aiPanel,
  connectionBusy,
  onOpenlegiChange,
  onClose,
  onDocument,
}: {
  identity: Identity;
  progress: OnboardingProgress;
  onProgress: (value: OnboardingProgress) => void;
  onIdentityChange: (value: Identity) => void;
  status?: Status;
  aiPanel: ReactNode;
  connectionBusy: boolean;
  onOpenlegiChange: (value: OpenlegiStatus) => void;
  onClose: () => void;
  onDocument: (value: Draft) => void;
}) {
  const [kind, setKind] = useState(identity.workspace.kind);
  const [name, setName] = useState("");
  const [teamId, setTeamId] = useState(
    identity.workspace.kind === "team"
      ? identity.workspace.id
      : identity.workspaces.find((w) => w.kind === "team")?.id || "new",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [office, setOffice] = useState<OfficeStatus>();
  const [title, setTitle] = useState("Mon premier document");
  useResumeInput("", (key) => {
    if (key === "onboarding-team-name" && progress.step === 0) {
      setKind("team");
      setTeamId("new");
      return true;
    }
  });
  const nameDraft = useInputDraft(
    progress.step === 0 && kind === "team" && teamId === "new"
      ? "onboarding-team-name"
      : null,
    "",
    { name },
    (saved) => setName(saved.name),
  );
  const titleDraft = useInputDraft(
    progress.step === 4 ? "onboarding-document" : null,
    "",
    { title },
    (saved) => setTitle(saved.title),
  );
  const created = useRef<Draft | undefined>(undefined);
  const heading = useRef<HTMLHeadingElement>(null);
  const canManage = identity.workspace.role === "admin";
  const readOnly = identity.workspace.role === "reader";
  const scope = identity.workspace.kind === "team" ? "team" : "personal";
  const aiConfigured =
    status &&
    (status.openaiOAuth?.connected ||
      Object.values(status.keys).some((key) => key[scope]));
  const locked = busy || connectionBusy;
  useEffect(() => {
    heading.current?.focus();
  }, [progress.step]);

  async function act(work: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function save(
    step: number,
    status: OnboardingProgress["status"] = "active",
  ) {
    onProgress(
      await api<OnboardingProgress>("/account/onboarding", { step, status }),
    );
  }
  const flushDrafts = useFlushInputDrafts();
  async function chooseSpace() {
    let next: Identity | undefined;
    if (kind === "team" && teamId === "new") {
      await flushDrafts();
      next = await api<Identity>("/account/teams", {
        name,
        inputDraft:
          nameDraft.revision() === undefined
            ? undefined
            : {
                key: "onboarding-team-name",
                ...nameDraft.identity,
                revision: nameDraft.revision(),
              },
      });
    } else {
      const id =
        kind === "team"
          ? teamId
          : identity.workspaces.find((w) => w.kind === "individual")?.id;
      if (id && id !== identity.workspace.id) {
        await flushDrafts();
        next = await api<Identity>("/account/workspace", { workspaceId: id });
      }
    }
    if (next) {
      // The server session already changed; always refresh the shell identity, even if saving progress fails.
      try {
        await api("/account/onboarding", { step: 1, status: "active" });
      } finally {
        onIdentityChange(next);
      }
    } else await save(1);
  }
  async function createDocument() {
    if (!created.current)
      created.current = await api<Draft>("/drafts", {
        title: title.trim(),
        matterId: "",
        html: "<h1>Document de travail</h1><p>Objet : [À COMPLÉTER]</p><h2>Faits et contexte</h2><p>[À COMPLÉTER]</p><h2>Points à examiner</h2><p>[À COMPLÉTER]</p><p>Trame sans génération IA. Les éléments juridiques restent à rechercher et à vérifier.</p>",
      });
    await titleDraft.clear();
    await save(4, "completed");
    onDocument(created.current);
  }

  return (
    <div className="standard-content onboarding-page">
      <div className="page-heading">
        <div>
          <h1>Vos premiers pas</h1>
          <p>
            Choisissez votre espace, configurez vos accès et ouvrez votre
            premier document.
          </p>
        </div>
        <button
          className="text-button"
          disabled={locked}
          onClick={() =>
            void act(async () => {
              await save(progress.step, "deferred");
              onClose();
            })
          }
        >
          Reprendre plus tard
        </button>
      </div>
      <nav aria-label="Étapes de configuration" className="setup-steps">
        <label className="setup-step-picker">
          Étape de configuration
          <select
            value={progress.step}
            disabled={locked}
            onChange={(event) => {
              const next = Number(event.target.value);
              void act(() => save(next));
            }}
          >
            {steps.map((label, index) => (
              <option value={index} key={label}>
                {index + 1} sur {steps.length} · {label}
              </option>
            ))}
          </select>
        </label>
        {steps.map((label, index) => (
          <button
            key={label}
            aria-current={progress.step === index ? "step" : undefined}
            disabled={locked}
            onClick={() => void act(() => save(index))}
          >
            <span>{index + 1}</span>
            {label}
          </button>
        ))}
      </nav>
      <h2 ref={heading} tabIndex={-1} className="setup-step-title">
        {steps[progress.step]}
      </h2>
      <p className="field-help">
        <span className="setup-step-count">
          Étape {progress.step + 1} sur {steps.length}.{" "}
        </span>
        Vous pouvez passer une étape et reprendre le parcours dans les
        paramètres.
      </p>
      {error && (
        <p role="alert" className="account-error">
          {error}
        </p>
      )}
      <fieldset className="setup-content" disabled={locked}>
        <legend className="sr-only">{steps[progress.step]}</legend>
        {progress.step === 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void act(chooseSpace);
            }}
          >
            {nameDraft.status}
            <div className="setup-choices">
              <label>
                <input
                  type="radio"
                  name="space-kind"
                  value="individual"
                  checked={kind === "individual"}
                  onChange={() => setKind("individual")}
                />
                <strong>Individuel</strong>
                <span>
                  Créez vos dossiers et vos modèles dans un espace privé.
                  Configurez vos propres accès IA et Openlegi.
                </span>
              </label>
              <label>
                <input
                  type="radio"
                  name="space-kind"
                  value="team"
                  checked={kind === "team"}
                  onChange={() => setKind("team")}
                />
                <strong>Cabinet / équipe</strong>
                <span>
                  Partagez des dossiers et des modèles avec votre équipe. Les
                  administrateurs configurent les accès IA et Openlegi.
                </span>
              </label>
            </div>
            {kind === "team" && (
              <>
                <label>
                  Cabinet
                  <select
                    value={teamId}
                    onChange={(e) => setTeamId(e.target.value)}
                  >
                    {identity.workspaces
                      .filter((w) => w.kind === "team")
                      .map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name}
                        </option>
                      ))}
                    <option value="new">Créer un nouveau cabinet</option>
                  </select>
                </label>
                {teamId === "new" && (
                  <label>
                    Nom du cabinet
                    <input
                      required
                      maxLength={120}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                )}
              </>
            )}
            <p className="field-help">
              Espace actif : {identity.workspace.name}. Changer d’espace
              conserve les dossiers et connexions dans leur espace d’origine.
            </p>
            <button className="primary" type="submit">
              Confirmer mon espace
            </button>
            <TrialEntry identity={identity} disabled={locked} act={act} onIdentityChange={onIdentityChange} />
          </form>
        )}
        {progress.step === 1 && (
          <>
            <p>
              Enregistrez votre connexion, vérifiez l’accès et choisissez un
              modèle. Le test liste les modèles disponibles ; il ne génère aucun
              texte.
            </p>
            {aiPanel}
          </>
        )}
        {progress.step === 2 && (
          <>
            {!canManage && (
              <p>
                La connexion est administrée par votre cabinet. Contactez un
                administrateur si elle manque ou ne fonctionne pas.
              </p>
            )}
            <OpenlegiSettings
              status={status?.openlegi}
              canManage={canManage}
              team={scope === "team"}
              onChange={onOpenlegiChange}
            />
          </>
        )}
        {progress.step === 3 && (
          <section className="settings-panel">
            <h3>Vérifier l’éditeur de documents</h3>
            <p>
              Euro-Office permet d’éditer et d’exporter vos documents Word. Il
              est partagé par les espaces de cette installation.
            </p>
            <button
              className="secondary"
              onClick={() =>
                void act(async () => {
                  setOffice(undefined);
                  setOffice(await api<OfficeStatus>("/office/status"));
                })
              }
            >
              Vérifier Euro-Office
            </button>
            <p role="status">
              {!office
                ? "Vérification à lancer."
                : office.ready
                  ? "Euro-Office répond au contrôle du serveur."
                  : office.configured
                    ? "Euro-Office est configuré, mais ne répond pas. Vérifiez que son service est démarré, puis réessayez."
                    : "Euro-Office n’est pas configuré sur cette installation."}
            </p>
            {office && !office.ready && (
              <p>
                Demandez à la personne qui héberge Peritumia de vérifier
                l’installation d’Euro-Office. Vous pouvez créer votre document
                maintenant et l’éditer après la connexion.
              </p>
            )}
            <p className="field-help">
              Ce contrôle vérifie la disponibilité côté serveur. L’ouverture du
              premier document vérifiera aussi l’accès depuis votre navigateur.
            </p>
          </section>
        )}
        {progress.step === 4 && (
          <section className="settings-panel">
            <h3>Commencer avec un document de travail</h3>
            <ul className="setup-summary">
              <li>
                Espace : {identity.workspace.name} (
                {scope === "team" ? "cabinet" : "individuel"})
              </li>
              <li>
                IA :{" "}
                {aiConfigured
                  ? "connexion enregistrée, modèle à vérifier dans les réglages"
                  : "à configurer"}
              </li>
              <li>
                Openlegi :{" "}
                {status?.openlegi.connected
                  ? "connexion établie"
                  : status?.openlegi.configured
                    ? "connexion à vérifier"
                    : "à configurer"}
              </li>
              <li>
                Euro-Office :{" "}
                {office?.ready
                  ? "répond au contrôle du serveur"
                  : office
                    ? "indisponible lors du contrôle"
                    : "non vérifié dans cette session"}
              </li>
            </ul>
            {readOnly ? (
              <p>
                Votre rôle de lecteur permet de consulter et d’exporter les
                documents partagés. Un administrateur peut vous attribuer le
                rôle d’éditeur pour créer des documents.
              </p>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(createDocument);
                }}
              >
                {titleDraft.status}
                <label>
                  Titre du premier document
                  <input
                    value={title}
                    required
                    maxLength={200}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <p>
                  Une trame privée, sans dossier, sera enregistrée dans « Mes
                  documents ». Aucun appel IA n’est nécessaire.
                </p>
                <button className="primary" disabled={!title.trim()}>
                  Créer et ouvrir mon document
                </button>
              </form>
            )}
            <button
              className="text-button"
              onClick={() =>
                void act(async () => {
                  await save(4, "completed");
                  onClose();
                })
              }
            >
              {readOnly
                ? "Terminer la visite"
                : "Terminer sans créer de document"}
            </button>
            <p className="field-help">
              Terminer le parcours ne valide pas les connexions encore
              manquantes.
            </p>
          </section>
        )}
      </fieldset>
      <footer className="setup-actions">
        <button
          className="secondary"
          disabled={locked || progress.step === 0}
          onClick={() => void act(() => save(progress.step - 1))}
        >
          Précédent
        </button>
        {progress.step > 0 && progress.step < 4 && (
          <button
            className="primary"
            disabled={locked}
            onClick={() => void act(() => save(progress.step + 1))}
          >
            Continuer
          </button>
        )}
        {busy && <span role="status">En cours…</span>}
      </footer>
    </div>
  );
}
