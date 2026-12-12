import React from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import { lazy, Suspense } from "react";
import AnalyticsConsent from "./AnalyticsConsent";
import { publicPages } from "./PublicPages";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/libre-caslon-display/latin-400.css";
import "./base.css";

const path = window.location.pathname.replace(/\/$/, "") || "/";
const publicPage =
  publicPages.find((page) => page.path === path) ?? publicPages[0];
// The public cabinet has its own static data. Never load the private app there.
const App =
  import.meta.env.MODE === "public-site" ? null : lazy(() => import("./Auth"));
const DepositPortal =
  import.meta.env.MODE === "public-site"
    ? null
    : lazy(() => import("./ClientDepositPortal"));
const isDeposit =
  DepositPortal && /^\/depot\/?$/.test(window.location.pathname);
const isWorkspace = App && /^\/app(?:\/|$)/.test(window.location.pathname);
document.title = isDeposit
  ? "Dépôt de justificatifs | Peritumia"
  : isWorkspace
    ? "Peritumia — Espace juridique"
    : publicPage.title;

const content = (
  <React.StrictMode>
    {isDeposit ? (
      <Suspense fallback={<p role="status">Chargement de votre dépôt…</p>}>
        <DepositPortal />
      </Suspense>
    ) : isWorkspace ? (
      <Suspense
        fallback={
          <p role="status" style={{ padding: 32 }}>
            Chargement de votre espace…
          </p>
        }
      >
        <App />
      </Suspense>
    ) : (
      await publicPage.render()
    )}
    {import.meta.env.MODE === "public-site" && path !== "/demo" && (
      <AnalyticsConsent />
    )}
  </React.StrictMode>
);
const root = document.getElementById("root")!;
if (import.meta.env.MODE === "public-site" && root.hasChildNodes()) {
  hydrateRoot(root, content);
} else {
  createRoot(root).render(content);
}
