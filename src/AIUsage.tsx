import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api } from "./api";
import { useFocusReturn } from "./components";
import RemovalButton from "./RemovalButton";
import type { AICall, AITotals, AIUsageReport } from "../shared/ai-usage";
import { providerNames } from "../shared/providers";
import "./ai-usage.css";

const endpoint = "/security/ai-usage";
const states: Record<AICall["state"], string> = {
  pending: "En cours",
  failed: "Échec",
  incomplete: "Interrompu",
  tools: "Outils demandés",
  answer: "Réponse",
};
const dollars = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "USD",
  currencyDisplay: "code",
  maximumFractionDigits: 9,
});
const money = (nano: number | null) =>
  nano === null ? "Coût inconnu" : dollars.format(nano / 1e9);
const tokens = (n: number | null) =>
  n === null ? "—" : n.toLocaleString("fr-FR");
const label = (item: Pick<AITotals, "mode" | "provider">) =>
  item.mode === "oauth"
    ? "ChatGPT · forfait"
    : item.provider === "openai"
      ? "OpenAI · clé API"
      : providerNames[item.provider];
const monthName = (month: string) =>
  new Date(month + "-01T00:00:00Z").toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

function Counters({
  value,
}: {
  value: Pick<AICall, "input" | "cached" | "output">;
}) {
  return (
    <span className="ai-usage-counts">
      {tokens(value.input)} en entrée · {tokens(value.cached)} en cache ·{" "}
      {tokens(value.output)} en sortie
    </span>
  );
}
function costText(estimated: number | null, unknown: number) {
  return (
    money(estimated) + (estimated !== null && unknown > 0 ? " (partiel)" : "")
  );
}
type Props = { workspaceId: string };
function UsageDetails({ workspaceId }: Props) {
  const [report, setReport] = useState<AIUsageReport>();
  const [edit, setEdit] = useState<{ amount: string; revision: number }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const returnTo = useFocusReturn(busy);
  const amountField = useRef<HTMLInputElement>(null);
  const firstRequest = useRef<HTMLElement>(null);
  const notice = useRef<HTMLParagraphElement>(null);
  const paging = useRef(false);
  const current = report?.month === report?.currentMonth;
  const limit = report?.limitCents ?? null;
  const saved =
    limit === null ? "" : (limit / 100).toFixed(2).replace(".", ",");
  const amount = edit?.amount ?? saved;
  const conflict = !!edit && !!report && edit.revision !== report.revision;
  useLayoutEffect(() => {
    if (busy) return;
    const pageChanged = paging.current;
    paging.current = false;
    if (document.activeElement !== document.body) return;
    if (notice.current) notice.current.focus();
    else if (pageChanged) firstRequest.current?.focus();
  }, [busy]);
  async function load(
    month?: string,
    page = 0,
    change?: number | null,
    refresh = false,
  ) {
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const result = await api<AIUsageReport>(
        month ? endpoint + "?month=" + month + "&page=" + page : endpoint,
        change === undefined
          ? undefined
          : {
              workspaceId: report?.workspaceId,
              revision: report?.revision,
              limitCents: change,
            },
        undefined,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (result.workspaceId !== workspaceId) {
        setEdit(undefined);
        setReport(undefined);
        setError("L’espace actif a changé. Rechargez la page.");
        return;
      }
      setReport(result);
      if (change !== undefined) {
        setEdit(undefined);
        setMessage(
          change === null ? "Plafond retiré." : "Plafond mensuel enregistré.",
        );
      } else if (refresh) setMessage("Consommation actualisée.");
    } catch (e) {
      if (!controller.signal.aborted) {
        returnTo.current = null;
        const status = (e as { status?: number }).status;
        if (status === 401 || status === 403) setEdit(undefined);
        setError((e as Error).message);
        if (change === undefined || [401, 403, 409].includes(status ?? 0))
          setReport(undefined);
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  useEffect(() => {
    void load();
    return () => active.current?.abort();
  }, []);
  const openai = report?.totals.find(
    (t) => t.mode === "apiKey" && t.provider === "openai",
  );
  const reserved = openai?.heldNano ?? 0;
  const estimated = openai?.estimatedNano ?? 0;
  function save() {
    if (busy || conflict || !current) return;
    const raw = amount.trim();
    if (
      !/^\d{1,7}([.,]\d{1,2})?$/.test(raw) ||
      Number(raw.replace(",", ".")) > 1_000_000
    ) {
      setError(
        "Saisissez un montant de 0 à 1 000 000 USD avec deux décimales au maximum.",
      );
      amountField.current?.focus();
      return;
    }
    void load(undefined, 0, Math.round(Number(raw.replace(",", ".")) * 100));
  }
  return (
    <div className="ai-usage-content" aria-busy={busy}>
      <div className="ai-usage-toolbar">
        {report && (
          <label>
            Mois de consommation (UTC)
            <select
              value={report.month}
              disabled={busy}
              onChange={(e) => {
                returnTo.current = e.currentTarget;
                void load(e.target.value);
              }}
            >
              {[report.currentMonth, report.previousMonth].map((m) => (
                <option key={m} value={m}>
                  {monthName(m)}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={(event) => {
            returnTo.current = event.currentTarget;
            void load(report?.month, report?.page, undefined, true);
          }}
        >
          {busy ? "Chargement…" : "Actualiser"}
        </button>
      </div>
      {error && (
        <p role="alert" className="account-error" ref={notice} tabIndex={-1}>
          {error}
        </p>
      )}
      {message && !conflict && (
        <p role="status" ref={notice} tabIndex={-1}>
          {message}
        </p>
      )}
      {report && (
        <>
          {!report.totals.length && (
            <p>Aucun appel enregistré ce mois dans cet espace.</p>
          )}
          {report.totals.map((t) => (
            <div key={label(t)} className="ai-usage-total">
              <div className="ai-usage-row">
                <strong>{label(t)}</strong>
                <strong>
                  {t.mode === "oauth"
                    ? "Hors budget API"
                    : costText(t.estimatedNano, t.unpriced)}
                </strong>
              </div>
              <span>
                {t.requests} demande{t.requests === 1 ? "" : "s"} · {t.attempts}{" "}
                appel{t.attempts === 1 ? "" : "s"} · {t.failed} échec
                {t.failed === 1 ? "" : "s"}
              </span>
              <Counters value={t} />
              {t.partial > 0 && (
                <span>
                  Compteurs incomplets pour {t.partial} appel
                  {t.partial === 1 ? "" : "s"}. Seules les valeurs reçues sont
                  additionnées.
                </span>
              )}
              {t.unpriced > 0 && t.mode !== "oauth" && (
                <span>
                  Coût indisponible pour {t.unpriced} appel
                  {t.unpriced === 1 ? "" : "s"}.
                </span>
              )}
            </div>
          ))}
          <p>
            Les jetons en cache sont inclus dans l’entrée. Estimations au tarif
            standard de GPT-5.4, GPT-5.4 mini et GPT-6.2 Sol, hors autres frais.
            Vérifiez la facture du fournisseur. Le suivi commence à l’activation
            de cette version.
          </p>
          {current && (
            <section className="ai-usage-limit">
              <strong>Plafond mensuel OpenAI par clé API</strong>
              <p>
                {limit === null
                  ? "Aucun plafond actif."
                  : limit === 0
                    ? "Envois par clé API suspendus."
                    : "Plafond de " + money(limit * 1e7) + " pour cet espace."}
                {reserved > 0 && (
                  <>
                    {" "}
                    Réserve pour les appels en cours ou incomplets de{" "}
                    {money(reserved)}.
                  </>
                )}
                {limit !== null && !openai?.unbounded && (
                  <>
                    {" "}
                    Disponible après réserve ·{" "}
                    {money(Math.max(0, limit * 1e7 - estimated - reserved))}
                  </>
                )}
              </p>
              {!!openai?.unbounded && (
                <p>
                  Un appel sans tarif ni réserve empêche tout envoi par clé API
                  lorsque le plafond est actif ce mois.
                </p>
              )}
              <p>
                Chaque appel, y compris après une recherche, doit tenir dans le
                montant restant. Peritumia réserve le coût estimé de l’entrée
                sans remise et de 7 000 jetons de sortie. Pour Sol, la réserve
                inclut la majoration éventuelle d’écriture en cache. Une réserve
                sans compteurs fiables reste déduite jusqu’à la fin du mois.
              </p>
              <div className="ai-usage-toolbar">
                <label>
                  Montant mensuel en USD
                  <input
                    ref={amountField}
                    inputMode="decimal"
                    autoComplete="off"
                    disabled={busy || conflict}
                    placeholder="0 pour suspendre"
                    value={amount}
                    onChange={(e) => {
                      setMessage("");
                      setError("");
                      setEdit(
                        e.target.value === saved
                          ? undefined
                          : {
                              amount: e.target.value,
                              revision: report.revision,
                            },
                      );
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="secondary"
                  disabled={busy || conflict || !amount.trim()}
                  onClick={save}
                >
                  Enregistrer le plafond
                </button>
                {limit !== null && (
                  <RemovalButton
                    title="Retirer le plafond mensuel ?"
                    detail="Les appels OpenAI par clé API ne seront plus limités par le plafond de cet espace. Cette action concerne tout l’espace de travail."
                    disabled={busy || conflict}
                    onConfirm={() => void load(undefined, 0, null)}
                  >
                    Retirer le plafond
                  </RemovalButton>
                )}
              </div>
              {conflict && (
                <div>
                  <p
                    role="alert"
                    tabIndex={-1}
                    ref={notice}
                    className="account-error"
                  >
                    Le plafond a changé. Vérifiez le montant en vigueur avant de
                    reprendre votre saisie.
                  </p>
                  <div className="ai-usage-toolbar">
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => {
                        setEdit({ amount, revision: report.revision });
                        requestAnimationFrame(() =>
                          amountField.current?.focus(),
                        );
                      }}
                    >
                      Garder ma saisie
                    </button>
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => {
                        setEdit(undefined);
                        requestAnimationFrame(() =>
                          amountField.current?.focus(),
                        );
                      }}
                    >
                      Reprendre le montant en vigueur
                    </button>
                  </div>
                </div>
              )}
              <p>
                Le contrôle est local à cet espace et se renouvelle le 1er du
                mois à 0 h UTC. Avec un plafond, les modèles sans tarif connu
                sont bloqués. ChatGPT et les autres fournisseurs restent
                indépendants.
              </p>
            </section>
          )}
          {report.requests.length > 0 && <strong>Détail par demande</strong>}
          {report.requests.map((r, index) => (
            <details key={r.id} className="ai-usage-request">
              <summary ref={index === 0 ? firstRequest : undefined}>
                {new Date(r.started).toLocaleString("fr-FR", {
                  timeZone: "UTC",
                })}{" "}
                UTC · {label(r)} · {r.calls.length} appel
                {r.calls.length === 1 ? "" : "s"}
                {r.mode !== "oauth" &&
                  " · " + costText(r.estimatedNano, r.unpriced)}
              </summary>
              <p>
                Total{r.partial > 0 ? " partiel" : ""} · <Counters value={r} />
              </p>
              <ol>
                {r.calls.map((c, i) => (
                  <li key={i}>
                    <strong>{states[c.state]}</strong>
                    {c.model && " · " + c.model}
                    {r.mode !== "oauth" && " · " + money(c.costNano)}
                    {c.heldNano !== null &&
                      " · Réserve de " + money(c.heldNano)}
                    <Counters value={c} />
                  </li>
                ))}
              </ol>
            </details>
          ))}
          {(report.more || report.page > 0) && (
            <div className="ai-usage-toolbar">
              <button
                type="button"
                className="secondary"
                disabled={busy || !report.page}
                onClick={() => {
                  paging.current = true;
                  void load(report.month, report.page - 1);
                }}
              >
                Plus récentes
              </button>
              <button
                type="button"
                className="secondary"
                disabled={busy || !report.more}
                onClick={() => {
                  paging.current = true;
                  void load(report.month, report.page + 1);
                }}
              >
                Plus anciennes
              </button>
            </div>
          )}
          <p>
            Les deux derniers mois incluent les sessions temporaires. Aucun
            texte, nom de fichier ou identifiant de dossier n’est enregistré
            dans ce suivi.
          </p>
        </>
      )}
    </div>
  );
}

export default function AIUsage({ workspaceId }: Props) {
  const [opened, setOpened] = useState(false);
  return (
    <details
      className="ai-usage"
      onToggle={(e) => setOpened(e.currentTarget.open)}
    >
      <summary>Consommation et plafond IA</summary>
      {opened && <UsageDetails key={workspaceId} workspaceId={workspaceId} />}
    </details>
  );
}
