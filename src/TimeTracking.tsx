import { useInputDraft, useResumeInput } from "./inputDrafts";
import { useEffect, useRef, useState } from "react";
import { Timer } from "@phosphor-icons/react";
import { api } from "./api";
import { Modal } from "./components";
import type { Matter } from "./types";
import {
  feeInCents,
  formatFee,
  type FeeStatement,
} from "../shared/matter-fees";
import {
  feeForMinutes,
  idleLimit,
  measured,
  serviceBudget,
  type TimeData,
  type TimeStatus,
  type TrackedTime,
} from "../shared/time-tracking";
import "./workshop.css";

const timerEvent = "peritumia-time-changed";
function notify() {
  window.dispatchEvent(new Event(timerEvent));
}
const endpoint = (id: string) => "/matters/" + id + "/time";
const display = (cents: number | null | undefined) =>
  cents == null ? "" : (cents / 100).toFixed(2).replace(".", ",");
function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [
    Math.floor(seconds / 3600),
    Math.floor(seconds / 60) % 60,
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
function Budget({
  statement,
  budget,
  proposed = 0,
}: {
  statement: FeeStatement;
  budget: number | null;
  proposed?: number;
}) {
  const { spent, alert, missing } = serviceBudget(statement, budget);
  return (
    <div className="workshop-budget">
      <p>
        <strong>{formatFee(spent)} TTC</strong> de diligences chiffrées
        {budget ? " sur " + formatFee(budget) + " TTC" : ""}
      </p>
      {budget && (
        <progress
          aria-label="Budget consommé"
          max={budget}
          value={Math.min(spent, budget)}
        />
      )}
      {alert && (
        <strong role="status">
          {alert}
          {budget && spent > budget ? " · +" + formatFee(spent - budget) : ""}
        </strong>
      )}
      {budget &&
        proposed > 0 &&
        spent <= budget &&
        spent + proposed > budget && (
          <strong role="status">
            Cette diligence dépasserait le budget de{" "}
            {formatFee(spent + proposed - budget)}.
          </strong>
        )}
      {missing && <small>Des diligences restent à chiffrer.</small>}
    </div>
  );
}

export function TimePanel({
  matter,
  statement,
}: {
  matter: Matter;
  statement: FeeStatement;
}) {
  const [data, setData] = useState<TimeData>();
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"settings" | "start">();
  const [budget, setBudget] = useState("");
  const [rates, setRates] = useState<Record<string, string>>({});
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    api<TimeData>(endpoint(matter.id))
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [matter.id, refresh, statement.revision]);

  const autosave = useInputDraft(
    mode
      ? "time-" + mode + (mode === "settings" ? "-" + data?.revision : "")
      : null,
    matter.id,
    { budget, rates, label },
    (saved) => {
      setBudget(saved.budget);
      setRates(saved.rates);
      setLabel(saved.label);
    },
  );
  function open(mode: "settings" | "start") {
    if (!data) return;
    setBudget(display(data.budget));
    setError("");
    setRates(
      Object.fromEntries(data.rates.map((r) => [r.userId, display(r.cents)])),
    );
    setLabel(data.suggestions[0] || "");
    setMode(mode);
  }
  useResumeInput(matter.id, (key) => {
    if (!data || mode || busy) return;
    if (key === "time-start") open("start");
    else if (key === "time-settings-" + data.revision) open("settings");
  });
  async function submit() {
    if (!mode || !data || busy || !autosave.ready) return;
    setError("");
    setBusy(true);
    try {
      if (mode === "start") {
        await api("/time", { action: "start", matterId: matter.id, label });
        notify();
      } else {
        const amount = feeInCents(budget);
        if (amount === 0)
          throw new Error(
            "Indiquez un budget positif ou laissez le champ vide.",
          );
        setData(
          await api<TimeData>(endpoint(matter.id), {
            revision: data.revision,
            budget: amount,
            rates: data.members.map((m) => ({
              userId: m.id,
              cents: feeInCents(rates[m.id] || ""),
            })),
          }),
        );
      }
      await autosave.clear();
      setMode(undefined);
    } catch (e) {
      setError((e as Error).message);
      if ((e as { status: number }).status === 409) notify();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="workshop-time">
      {data && (
        <>
          <Budget statement={statement} budget={data.budget} />
          <div className="matter-work-actions">
            <button className="secondary" onClick={() => open("start")}>
              <Timer size={17} />
              Démarrer un minuteur
            </button>
            {data.canManage && (
              <button className="text-button" onClick={() => open("settings")}>
                Budget et tarifs horaires
              </button>
            )}
          </div>
          {mode && (
            <Modal
              title={
                mode === "start"
                  ? "Chronométrer une diligence"
                  : "Budget et tarifs horaires"
              }
              onClose={() => {
                if (!busy) {
                  setMode(undefined);
                  setError("");
                  setRefresh((n) => n + 1);
                }
              }}
            >
              <form
                className="modal-form workshop"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit();
                }}
              >
                {autosave.status}
                <strong>{matter.title}</strong>
                {mode === "start" ? (
                  <>
                    <p>
                      Le minuteur reste visible dans l’espace et se met en pause
                      après cinq minutes sans interaction détectée. Vérifiez le
                      temps passé dans les fenêtres externes ou dans Word.
                      Aucune ligne n’est ajoutée avant votre validation.
                    </p>
                    <label>
                      Suggestion de diligence
                      <select
                        value={data.suggestions.includes(label) ? label : ""}
                        onChange={(e) => setLabel(e.target.value)}
                      >
                        <option value="">Autre diligence</option>
                        {data.suggestions.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Libellé à vérifier
                      <input
                        maxLength={500}
                        required
                        value={label}
                        onChange={(e) => setLabel(e.target.value)}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label>
                      Budget du dossier en euros TTC
                      <input
                        inputMode="decimal"
                        value={budget}
                        onChange={(e) => setBudget(e.target.value)}
                      />
                    </label>
                    <p className="field-help">
                      Seules les diligences chiffrées sont décomptées. Alertes à
                      80 % et 100 %. Laissez un champ vide pour ne pas définir
                      de montant.
                    </p>
                    {data.members.map((member) => (
                      <label key={member.id}>
                        Tarif horaire de {member.name} en euros TTC
                        <input
                          inputMode="decimal"
                          value={rates[member.id] || ""}
                          onChange={(e) =>
                            setRates({ ...rates, [member.id]: e.target.value })
                          }
                        />
                      </label>
                    ))}
                  </>
                )}
                {error && <p role="alert">{error}</p>}
                <div className="modal-footer">
                  <button
                    className="primary"
                    disabled={busy || (mode === "start" && !label.trim())}
                  >
                    {mode === "start"
                      ? "Lancer le minuteur"
                      : "Enregistrer les tarifs"}
                  </button>
                </div>
              </form>
            </Modal>
          )}
        </>
      )}
      {error && !mode && (
        <p role="alert">
          {error}{" "}
          <button
            className="text-button"
            onClick={() => {
              setError("");
              setRefresh((n) => n + 1);
            }}
          >
            Réessayer
          </button>
        </p>
      )}
    </div>
  );
}

export function ActiveTimer() {
  const [timer, setTimer] = useState<TrackedTime | null>(null);
  const [now, setNow] = useState(Date.now);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const offset = useRef(0);
  const sequence = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);
  const mutating = useRef(false);
  function sync({ timer, now }: TimeStatus) {
    offset.current = now - Date.now();
    setNow(now);
    setTimer(timer);
    if (!timer) setOpen(false);
  }
  async function reload() {
    const key = ++sequence.current;
    try {
      const status = await api<TimeStatus>("/time");
      if (key === sequence.current) sync(status);
    } catch (e) {
      if (key === sequence.current) setError((e as Error).message);
    }
  }
  useEffect(() => {
    void reload();
    const changed = () => {
      channel.current?.postMessage("refresh");
      void reload();
    };
    window.addEventListener(timerEvent, changed);
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel(timerEvent);
      channel.current.onmessage = () => void reload();
    }
    return () => {
      sequence.current++;
      channel.current?.close();
      window.removeEventListener(timerEvent, changed);
    };
  }, []);
  useEffect(() => {
    if (!timer || timer.started === null) return;
    const tick = window.setInterval(
      () => setNow(Date.now() + offset.current),
      1000,
    );
    let lastInteraction = 0;
    const mark = () => {
      lastInteraction = Date.now();
    };
    const signals = ["pointerdown", "keydown", "wheel", "touchstart"];
    signals.forEach((name) =>
      window.addEventListener(name, mark, { passive: true }),
    );
    const pulse = window.setInterval(async () => {
      if (
        !lastInteraction ||
        mutating.current ||
        document.hidden ||
        !measured(timer, Date.now() + offset.current).running
      )
        return;
      const since = Math.min(
        idleLimit,
        Math.max(0, Date.now() - lastInteraction),
      );
      lastInteraction = 0;
      const key = ++sequence.current;
      try {
        const status = await api<TimeStatus>("/time", {
          action: "pulse",
          id: timer.id,
          revision: timer.revision,
          since,
        });
        if (key === sequence.current) sync(status);
      } catch {
        if (key === sequence.current) void reload();
      }
    }, 25000);
    return () => {
      clearInterval(tick);
      clearInterval(pulse);
      signals.forEach((name) => window.removeEventListener(name, mark));
    };
  }, [timer]);
  async function act(action: string, detail = {}) {
    if (!timer || mutating.current) return false;
    mutating.current = true;
    setBusy(true);
    setError("");
    const key = ++sequence.current;
    try {
      const status = await api<TimeStatus>("/time", {
        action,
        id: timer.id,
        revision: timer.revision,
        ...detail,
      });
      if (key === sequence.current) sync(status);
      if (action === "validate")
        window.dispatchEvent(
          new CustomEvent("peritumia-reload-fees", { detail: timer.matterId }),
        );
      channel.current?.postMessage("refresh");
      return true;
    } catch (e) {
      setError((e as Error).message);
      void reload();
      return false;
    } finally {
      setBusy(false);
      mutating.current = false;
    }
  }
  useResumeInput(timer?.matterId ?? "", (key) => {
    if (
      timer &&
      !open &&
      !busy &&
      key.startsWith("timer-review-" + timer.id + "-") &&
      !measured(timer, now).running
    ) {
      setOpen(true);
    }
  });
  if (!timer) return null;
  const state = measured(timer, now);
  return (
    <>
      <button
        type="button"
        className="primary workshop-timer"
        onClick={() => {
          setError("");
          setOpen(true);
          void reload();
        }}
      >
        <Timer size={17} />
        <span>
          {state.running
            ? "Minuteur"
            : state.idle
              ? "Pause pour inactivité"
              : "En pause"}
        </span>{" "}
        · {duration(state.elapsed)}
      </button>
      {open && (
        <Modal
          title="Temps de travail"
          onClose={() => {
            if (!busy) setOpen(false);
          }}
        >
          <div className="modal-form workshop">
            <strong>{timer.title}</strong>
            <p>{timer.label}</p>
            <p>
              <strong>{duration(state.elapsed)}</strong>
              {state.idle
                ? " · Pause après cinq minutes sans interaction"
                : state.running
                  ? " · En cours"
                  : " · En pause"}
            </p>
            {state.running ? (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => act("pause")}
              >
                Mettre en pause et vérifier
              </button>
            ) : (
              <TimerReview
                key={timer.id}
                timer={timer}
                elapsed={state.elapsed}
                busy={busy}
                act={act}
              />
            )}
            {error && <p role="alert">{error}</p>}
          </div>
        </Modal>
      )}
    </>
  );
}

function TimerReview({
  timer,
  elapsed,
  busy,
  act,
}: {
  timer: TrackedTime;
  elapsed: number;
  busy: boolean;
  act: (action: string, detail?: object) => Promise<boolean>;
}) {
  const [minutes, setMinutes] = useState(
    String(Math.max(1, Math.round(elapsed / 60000))),
  );
  const [date, setDate] = useState(() => {
    const local = new Date(timer.createdAt);
    return new Date(timer.createdAt - local.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  });
  const [label, setLabel] = useState(timer.label);
  const [rate, setRate] = useState("");
  const [data, setData] = useState<TimeData>();
  const [error, setError] = useState("");
  const [discard, setDiscard] = useState(false);
  useEffect(() => {
    let active = true;
    api<TimeData>(endpoint(timer.matterId))
      .then((data) => {
        if (!active) return;
        setRate(
          display(
            data.rates.find((r) => r.userId === data.currentUserId)?.cents,
          ),
        );
        setData(data);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [timer.matterId]);
  const autosave = useInputDraft(
    data ? `timer-review-${timer.id}-${data.revision}` : null,
    timer.matterId,
    { minutes, date, label, rate },
    (saved) => {
      setMinutes(saved.minutes);
      setDate(saved.date);
      setLabel(saved.label);
      setRate(saved.rate);
    },
  );
  let hourly: number | null = null;
  try {
    hourly = feeInCents(rate);
  } catch {
    hourly = null;
  }
  const valid =
    Number.isInteger(Number(minutes)) &&
    Number(minutes) > 0 &&
    Number(minutes) <= 1440 &&
    hourly !== null &&
    hourly <= 999999999;
  const cents = valid ? feeForMinutes(Number(minutes), hourly!) : 0;
  return (
    <>
      {autosave.status}
      <div className="matter-work-actions">
        <button
          className="secondary"
          disabled={busy}
          onClick={() => act("resume")}
        >
          Reprendre
        </button>
        {discard ? (
          <>
            <button
              className="text-button danger-text"
              disabled={busy}
              onClick={async () => {
                if (await act("discard")) await autosave.clear();
              }}
            >
              Confirmer l’abandon
            </button>
            <button className="text-button" onClick={() => setDiscard(false)}>
              Annuler
            </button>
          </>
        ) : (
          <button
            className="text-button danger-text"
            onClick={() => setDiscard(true)}
          >
            Abandonner
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <label>
            Libellé de la diligence
            <input
              value={label}
              maxLength={500}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <label>
            Date de la diligence
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label>
            Durée à retenir en minutes
            <input
              type="number"
              min={1}
              max={1440}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </label>
          <label>
            Tarif horaire TTC en euros
            <input
              inputMode="decimal"
              readOnly={data.rates.some(
                (r) => r.userId === data.currentUserId && r.cents !== null,
              )}
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          </label>
          <p>
            {valid
              ? "Montant proposé · " + formatFee(cents) + " TTC"
              : "Précisez une durée de 1 à 1 440 minutes et un tarif horaire valide."}
          </p>
          <Budget
            budget={data.budget}
            statement={data.statement}
            proposed={cents}
          />
          <p className="field-help">
            La durée proposée est arrondie à la minute, avec un minimum d’une
            minute. Votre nom, la durée et le tarif apparaîtront sur le relevé.
          </p>
          <button
            className="primary"
            disabled={busy || !valid || !label.trim() || !date}
            onClick={async () => {
              if (
                await act("validate", {
                  minutes: Number(minutes),
                  hourly,
                  date,
                  label,
                  expected: data.statement.revision,
                  settingsRevision: data.revision,
                })
              )
                await autosave.clear();
            }}
          >
            Valider et ajouter au relevé
          </button>
        </>
      )}
    </>
  );
}
