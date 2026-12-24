import { useEffect, useState } from "react";
import { api } from "./api";
import { Busy, focusRow } from "./components";
import {
  companyIdentification,
  type MatterCompany,
} from "../shared/matter-companies";
import { partyRoleLabels } from "../shared/intake";
import "./matter-companies.css";

type Props = {
  matterId: string;
  disabled: boolean;
  fields?: { id: string; label: string }[];
  onUse: (text: string, field: string) => void | Promise<void>;
};

export default function CompanyUse({
  matterId,
  fields,
  onUse,
  disabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<MatterCompany[]>();
  const [selected, select] = useState("");
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const path = "/matters/" + matterId + "/companies";
  useEffect(() => {
    if (!open) return;
    setData(undefined);
    setError("");
    setDone(false);
    select("");
    setTarget("");
    const controller = new AbortController();
    api<MatterCompany[]>(path, undefined, "GET", controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [path, open]);
  const company = data?.find((c) => c.id === selected) ?? data?.[0];
  async function insert(c: MatterCompany) {
    setBusy(true);
    setError("");
    setDone(false);
    try {
      await onUse(companyIdentification(c), target);
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="company-use"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary>Utiliser une entreprise du dossier</summary>
      {open && (
        <>
          {!data && !error && <Busy text="Ouverture des entreprises…" />}
          {data?.length === 0 && (
            <p>Rattachez d’abord une entreprise aux parties du dossier.</p>
          )}
          {company && (
            <>
              <label>
                Entreprise à mentionner
                <select
                  disabled={disabled || busy}
                  value={company.id}
                  onChange={(e) => {
                    select(e.target.value);
                    setError("");
                    setDone(false);
                  }}
                >
                  {data!.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {partyRoleLabels[c.role]} · {c.siren}
                    </option>
                  ))}
                </select>
              </label>
              <p>{companyIdentification(company)}</p>
              <p className="field-help">
                Vérifiez l’identité, la représentation et les mentions requises
                pour cet acte.
              </p>
              {fields && (
                <label>
                  Champ à compléter
                  <select
                    aria-label="Champ à compléter"
                    value={target}
                    disabled={disabled || busy}
                    onChange={(e) => {
                      setTarget(e.target.value);
                      setError("");
                      setDone(false);
                    }}
                  >
                    <option value="">Choisir un champ</option>
                    {fields.map((f, i) => (
                      <option key={f.id} value={f.id}>
                        {i + 1} · {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                className="secondary"
                type="button"
                disabled={disabled || busy || (!!fields && !target) || done}
                onClick={() => void insert(company)}
              >
                {fields ? "Ajouter au champ" : "Ajouter à la fin du document"}
              </button>
              {done && (
                <p role="status" tabIndex={-1} ref={focusRow}>
                  Mention ajoutée.
                </p>
              )}
            </>
          )}
          {error && (
            <p
              className="workflow-error"
              role="alert"
              tabIndex={-1}
              ref={focusRow}
            >
              {error}
            </p>
          )}
        </>
      )}
    </details>
  );
}
