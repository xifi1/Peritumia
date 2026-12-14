import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { BeforeSendEvent } from "@vercel/analytics/react";
import "./analytics-consent.css";

const Analytics = lazy(() =>
  import("@vercel/analytics/react").then((module) => ({
    default: module.Analytics,
  })),
);
const key = "peritumia.analytics-consent.v1";
const lifetime = 180 * 24 * 60 * 60 * 1000;
type Choice = { allowed: boolean; expires: number };
// Also stop an already-loaded SDK if persisting a withdrawal fails.
let blockedForPage = false;
function measuredPage(path: string) {
  return ["/", "/mentions-legales", "/confidentialite", "/licence"].includes(
    path.replace(/\/$/, "") || "/",
  );
}
function readChoice(): Choice | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "null");
    return value &&
      typeof value.allowed === "boolean" &&
      Number.isFinite(value.expires) &&
      value.expires > Date.now() &&
      value.expires <= Date.now() + lifetime
      ? value
      : null;
  } catch {
    return null;
  }
}
export function filterAnalytics(
  event: BeforeSendEvent,
): BeforeSendEvent | null {
  if (blockedForPage || !readChoice()?.allowed || event.type !== "pageview")
    return null;
  let url: URL;
  try {
    url = new URL(event.url, location.origin);
  } catch {
    return null;
  }
  if (url.origin !== location.origin || !measuredPage(url.pathname))
    return null;
  url.search = "";
  url.hash = "";
  return { ...event, url: url.toString() };
}

export default function AnalyticsConsent() {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const saved = readChoice();
    setChoice(saved);
    setOpen(!saved);
  }, []);
  useEffect(() => {
    const show = () => {
      setOpen(true);
      requestAnimationFrame(() => title.current?.focus());
    };
    const sync = () => {
      if (blockedForPage) return;
      const next = readChoice();
      if (!next?.allowed && choice?.allowed) {
        location.reload();
        return;
      }
      setChoice(next);
      if (!next) setOpen(true);
    };
    const storage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) sync();
    };
    window.addEventListener("peritumia-analytics-choice", show);
    window.addEventListener("storage", storage);
    window.addEventListener("focus", sync);
    const timer = setInterval(sync, 60000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("peritumia-analytics-choice", show);
      window.removeEventListener("storage", storage);
      window.removeEventListener("focus", sync);
    };
  }, [choice?.allowed]);
  function choose(allowed: boolean) {
    blockedForPage = true;
    const next = { allowed, expires: Date.now() + lifetime };
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      setError(
        "Votre navigateur bloque l’enregistrement du choix. La mesure d’audience reste désactivée sur cette page. Effacez les données de ce site dans votre navigateur pour supprimer un éventuel accord précédent.",
      );
      setChoice(null);
      return;
    }
    blockedForPage = false;
    setChoice(next);
    setOpen(false);
    setError("");
    // Reload after withdrawal to remove the already-loaded SDK and its listeners.
    if (!allowed && choice?.allowed) location.reload();
  }
  return (
    <>
      {choice?.allowed && measuredPage(location.pathname) && (
        <Suspense fallback={null}>
          <Analytics
            mode="production"
            debug={false}
            configString={
              import.meta.env.VITE_VERCEL_OBSERVABILITY_CLIENT_CONFIG
            }
            beforeSend={filterAnalytics}
          />
        </Suspense>
      )}
      {open && (
        <section
          className="analytics-consent"
          aria-label="Choix de mesure d’audience"
        >
          <div>
            <h2 ref={title} tabIndex={-1}>
              Mesure d’audience, à votre choix
            </h2>
            <p>
              Avec votre accord, Vercel Analytics mesure la fréquentation du
              site public. Aucun chargement Analytics avant votre accord. Votre
              choix est conservé 180 jours et reste modifiable dans le pied de
              page. <a href="/confidentialite">En savoir plus</a>.
            </p>
          </div>
          <div className="analytics-consent-actions">
            <button onClick={() => choose(false)}>Refuser</button>
            <button onClick={() => choose(true)}>Accepter</button>
          </div>
          {error && <p role="alert">{error}</p>}
        </section>
      )}
    </>
  );
}
