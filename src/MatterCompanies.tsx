import { lazy, Suspense, useEffect, useState } from "react";
import { ArrowUpRight, Buildings } from "@phosphor-icons/react";
import { api } from "./api";
import { useResumeInput } from "./inputDrafts";
import { Busy, Markdown, Modal, focusRow, useFocusReturn } from "./components";
import type { Matter, Piece } from "./types";
import { IntakeEditor, Review } from "./Intake";
import { partyRoleLabels, type IntakeSummary } from "../shared/intake";
import {
  companyIdentification,
  type MatterCompany,
} from "../shared/matter-companies";
import {
  companyBriefMarkdown,
  dateFR,
  money,
  type CompanyBrief,
} from "../shared/company-brief";
import "./matter-companies.css";
const Bodacc = lazy(() => import("./Bodacc"));
const InpiDocuments = lazy(() => import("./InpiDocuments"));

type Props = {
  matter: Matter;
  readOnly: boolean;
  team: boolean;
  revision: number;
  onSettings: () => void;
  onImport: (piece: Piece) => void;
  onDraft: (text: string, title: string) => Promise<boolean>;
};
type Active =
  | { kind: "edit"; file?: IntakeSummary }
  | { kind: "review"; id: string }
  | { kind: "brief"; brief: CompanyBrief };
type Tab = "identity" | "bodacc" | "inpi";

export default function MatterCompanies({
  matter,
  readOnly,
  team,
  revision,
  onSettings,
  onImport,
  onDraft,
}: Props) {
  const [data, setData] = useState<MatterCompany[]>();
  const [selected, select] = useState("");
  const [tab, setTab] = useState<Tab>("identity");
  const [active, setActive] = useState<Active>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const opener = useFocusReturn(!!busy || !!active);
  const create = useFocusReturn(!!busy);
  const [update, reload] = useState(0);
  const path = "/matters/" + matter.id + "/companies";
  useEffect(() => {
    const req = new AbortController();
    setError("");
    setData(undefined);
    api<MatterCompany[]>(path, undefined, "GET", req.signal)
      .then((companies) => {
        if (!req.signal.aborted) setData(companies);
      })
      .catch((e) => {
        if (!req.signal.aborted) setError(e.message);
      });
    return () => req.abort();
  }, [path, revision, update]);
  const company = data?.find((c) => c.id === selected) ?? data?.[0];
  useResumeInput(matter.id, (key) => {
    const record = data?.find((c) => key === "bodacc-search:" + c.siren);
    if (!record || readOnly) return;
    select(record.id);
    setTab("bodacc");
    return true;
  });
  async function edit() {
    setError("");
    setBusy("Ouverture des parties…");
    try {
      const file = await api<IntakeSummary | null>(
        "/intake/matters/" + matter.id,
      );
      setActive({ kind: "edit", file: file ?? undefined });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  async function brief(c: MatterCompany) {
    setError("");
    setBusy("Préparation de la synthèse…");
    try {
      const value = await api<CompanyBrief>(path + "/" + c.siren + "/brief");
      if (value.company.id !== c.id || value.company.revision !== c.revision)
        throw new Error(
          "Cette fiche a changé. Actualisez les entreprises avant de poursuivre.",
        );
      setActive({ kind: "brief", brief: value });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }
  function changeTab(next: Tab) {
    setTab(next);
    setError("");
  }
  return (
    <section
      id="dossier-entreprises"
      className="matter-notebook case-companies"
      aria-label="Entreprises du dossier"
    >
      <div className="section-heading piece-heading">
        <h2>Entreprises du dossier</h2>
        {!readOnly && (
          <button
            type="button"
            className="secondary"
            disabled={!!busy}
            onClick={(event) => {
              opener.current = event.currentTarget;
              void edit();
            }}
          >
            <Buildings size={16} />{" "}
            {data?.length
              ? "Gérer les entreprises"
              : "Rattacher une entreprise"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="workflow-error" ref={focusRow} tabIndex={-1}>
          {error}{" "}
          <button
            type="button"
            className="text-button"
            onClick={() => reload((v) => v + 1)}
          >
            Actualiser les entreprises
          </button>
        </p>
      )}
      {busy && <Busy text={busy} />}
      {data && !company && (
        <p className="field-help">
          Aucune entreprise rattachée. Une fiche par SIREN permet de suivre les
          publications au BODACC et de consulter les documents publics de
          l’INPI.
        </p>
      )}
      {company && (
        <div className="case-company-body">
          <div className="company-toolbar">
            {data!.length > 1 ? (
              <label>
                Entreprise
                <select
                  value={company.id}
                  disabled={!!busy}
                  onChange={(e) => {
                    select(e.target.value);
                    changeTab("identity");
                  }}
                >
                  {data!.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.siren} · {partyRoleLabels[c.role]}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <strong>{company.name}</strong>
            )}
            <button
              type="button"
              className="secondary"
              disabled={!!busy}
              onClick={(event) => {
                opener.current = event.currentTarget;
                void brief(company);
              }}
            >
              Préparer la synthèse
            </button>
          </div>
          <div
            className="company-section-tabs"
            role="group"
            aria-label="Informations sur l’entreprise"
          >
            {(
              [
                ["identity", "Fiche entreprise"],
                ["bodacc", "Veille BODACC"],
                ["inpi", "Documents INPI"],
              ] as const
            ).map(([id, label]) => (
              <button
                type="button"
                key={id}
                disabled={!!busy}
                aria-pressed={tab === id}
                onClick={() => changeTab(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <Suspense fallback={<Busy text="Ouverture de la fiche…" />}>
            {tab === "identity" ? (
              <Identity company={company} />
            ) : tab === "bodacc" ? (
              <Bodacc
                key={company.id}
                matterId={matter.id}
                siren={company.siren}
                readOnly={readOnly}
                onChange={() => setError("")}
              />
            ) : (
              <InpiDocuments
                key={company.id}
                matterId={matter.id}
                siren={company.siren}
                readOnly={readOnly}
                onChange={onImport}
                onSettings={onSettings}
              />
            )}
          </Suspense>
        </div>
      )}
      {active?.kind === "edit" && (
        <IntakeEditor
          mode="parties"
          matter={matter}
          team={team}
          file={active.file}
          onClose={() => setActive(undefined)}
          onSaved={(file) => {
            reload((v) => v + 1);
            changeTab("identity");
            setActive({ kind: "review", id: file.id });
          }}
        />
      )}
      {active?.kind === "review" && (
        <Review
          fileId={active.id}
          team={team}
          onClose={() => setActive(undefined)}
          onEdit={(file) => setActive({ kind: "edit", file })}
        />
      )}
      {active?.kind === "brief" && (
        <Modal
          title="Synthèse juridique et financière"
          wide
          closeDisabled={!!busy}
          onClose={() => {
            if (!busy) setActive(undefined);
          }}
        >
          <div className="modal-form company-brief">
            <Markdown text={companyBriefMarkdown(active.brief)} />
            <div className="modal-footer">
              <button
                className="secondary"
                disabled={!!busy}
                onClick={() => setActive(undefined)}
              >
                Fermer la synthèse
              </button>
              {!readOnly && (
                <button
                  className="primary"
                  disabled={!!busy}
                  onClick={async (event) => {
                    create.current = event.currentTarget;
                    setBusy("Création du document…");
                    try {
                      if (
                        await onDraft(
                          companyBriefMarkdown(active.brief),
                          ("Synthèse — " + active.brief.company.name).slice(
                            0,
                            200,
                          ),
                        )
                      )
                        setActive(undefined);
                    } finally {
                      setBusy("");
                    }
                  }}
                >
                  Créer un document dans le dossier
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

function Identity({ company: c }: { company: MatterCompany }) {
  return (
    <div className="company-identity">
      <dl>
        {[
          [partyRoleLabels[c.role], c.party],
          ["SIREN", c.siren],
          ["SIRET", c.siret],
          ["Forme juridique", c.legalForm],
          ["État administratif", c.status],
          ["Activité", c.activity],
          ["Siège social", c.headOffice],
          [
            "Adresse de l’établissement",
            c.address !== c.headOffice ? c.address : "",
          ],
          ["Dirigeants déclarés", c.leaders.join(", ") || "Non renseignés"],
        ].map(([label, value]) =>
          value ? (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {!!c.finances?.length && (
        <div className="company-table">
          <table>
            <caption>Chiffres publics disponibles</caption>
            <thead>
              <tr>
                <th>Exercice</th>
                <th>Chiffre d’affaires</th>
                <th>Résultat net</th>
              </tr>
            </thead>
            <tbody>
              {c.finances.map((f) => (
                <tr key={f.year}>
                  <th scope="row">{f.year}</th>
                  <td>{money(f.revenue)}</td>
                  <td>{money(f.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="field-help">
        <a href={c.url} target="_blank" rel="noopener noreferrer">
          Annuaire des entreprises <ArrowUpRight size={14} />
        </a>{" "}
        · Consulté le {dateFR(c.retrievedAt)}. Vérifiez les pouvoirs du
        signataire dans les actes à jour.
      </p>
      <details>
        <summary>Mention pour un acte</summary>
        <p>{companyIdentification(c)}</p>
        <p className="field-help">
          Insérez cette mention dans l’éditeur ou dans les champs d’un modèle
          lié au dossier.
        </p>
      </details>
    </div>
  );
}
