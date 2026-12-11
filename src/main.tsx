import React from "react";
import ReactDOM from "react-dom/client";
import { lazy, Suspense } from "react";
import AnalyticsConsent from "./AnalyticsConsent";
import Landing from "./Landing";
import Features from "./Features";
import ContractDemo from "./ContractDemo";
import LegalPages, { getLegalPage } from "./LegalPages";
const legalPage = getLegalPage(window.location.pathname);
// The public build contains no account or workspace bundle and calls no API.
const App =
  import.meta.env.MODE === "public-site" ? null : lazy(() => import("./Auth"));
const DepositPortal =
  import.meta.env.MODE === "public-site"
    ? null
    : lazy(() => import("./ClientDepositPortal"));
const isDeposit =
  DepositPortal && /^\/depot\/?$/.test(window.location.pathname);
if (isDeposit) document.title = "Dépôt de justificatifs | Peritumia";
const isWorkspace = App && /^\/app(?:\/|$)/.test(window.location.pathname);
const isDemo = /^\/demo\/?$/.test(window.location.pathname);
const isFeatures = /^\/fonctionnalites\/?$/.test(window.location.pathname);
if (isDemo) document.title = "Démo de comparaison de contrats | Peritumia";
if (isFeatures) document.title = "Fonctionnalités | Peritumia";
if (isWorkspace) document.title = "Peritumia — Espace juridique";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-500.css";
import "@fontsource/dm-sans/latin-600.css";
import "@fontsource/libre-caslon-display/latin-400.css";
import "./base.css";
ReactDOM.createRoot(document.getElementById("root")!).render(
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
    ) : isDemo ? (
      <ContractDemo />
    ) : isFeatures ? (
      <Features />
    ) : legalPage ? (
      <LegalPages page={legalPage} />
    ) : (
      <Landing />
    )}
    {import.meta.env.MODE === "public-site" && <AnalyticsConsent />}
  </React.StrictMode>,
);
