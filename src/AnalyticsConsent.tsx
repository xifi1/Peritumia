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
  // Only forward the measured path, even if a future SDK adds extra fields.
  return { type: "pageview", url: url.toString() };
}

export default function AnalyticsConsent() {
  const [choice, setChoice] = useState<Choice | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const title = useRef<HTMLHeadingElement>(null);
  const banner = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  function dismiss() {
    setOpen(false);
    const origin = opener.current;
    opener.current = null;
    if (origin?.isConnected) {
      const target = origin.matches(".lp-skip-consent")
        ? document.querySelector<HTMLElement>(".lp-skip")
        : origin;
      target?.focus({ preventScroll: true });
    }
  }
  useEffect(() => {
    const saved = readChoice();
    setChoice(saved);
    setOpen(!saved);
  }, []);
  useEffect(() => {
    const show = () => {
      opener.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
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
      if (!next && choice) setOpen(true);
      if (next && !choice && !opener.current) setOpen(false);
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
  useEffect(() => {
    const panel = banner.current;
    if (!open || !panel) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty(
        "--analytics-space",
        panel.offsetHeight + 24 + "px",
      );
    });
    observer.observe(panel);
    // Keep keyboard focus visible behind the non-modal banner, including the footer.
    const reveal = (event: FocusEvent) => {
      const target = event.target;
      if (
        !(target instanceof HTMLElement) ||
        !target.matches(":focus-visible") ||
        panel.contains(target) ||
        target.closest("dialog")
      )
        return;
      const rect = target.getBoundingClientRect();
      const limit = panel.getBoundingClientRect().top - 10;
      if (rect.bottom > limit && rect.height < limit)
        window.scrollBy(0, rect.bottom - limit);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && panel.contains(document.activeElement))
        dismiss();
    };
    document.addEventListener("focusin", reveal);
    document.addEventListener("keydown", escape);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--analytics-space");
      document.removeEventListener("focusin", reveal);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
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
    dismiss();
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
          ref={banner}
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
            {choice && (
              <p>
                Votre choix actuel est de{" "}
                {choice.allowed ? "permettre" : "refuser"} cette mesure.
              </p>
            )}
          </div>
          <div className="analytics-consent-actions">
            <button onClick={() => choose(false)}>Refuser</button>
            <button onClick={() => choose(true)}>Accepter</button>
          </div>
          {error && <p role="alert">{error}</p>}
          <button
            type="button"
            className="analytics-dismiss"
            aria-label="Fermer sans modifier mon choix"
            onClick={dismiss}
          >
            <span aria-hidden="true">×</span>
          </button>
        </section>
      )}
    </>
  );
}
