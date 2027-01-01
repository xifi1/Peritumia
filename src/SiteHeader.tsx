import { useRef, useState } from "react";
import { ArrowUpRight, List, X } from "@phosphor-icons/react";

const publicSite = import.meta.env.MODE === "public-site";

export function SiteShortcuts() {
  return (
    <>
      <a className="lp-skip" href="#contenu">
        Aller au contenu
      </a>
      {publicSite && (
        <button
          className="lp-skip lp-skip-consent"
          onClick={() =>
            window.dispatchEvent(new Event("peritumia-analytics-choice"))
          }
        >
          Aller aux options de mesure d’audience
        </button>
      )}
    </>
  );
}

export default function SiteHeader({
  onFeaturesPage = false,
}: {
  onFeaturesPage?: boolean;
}) {
  const home = onFeaturesPage ? "/" : "";
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  return (
    <header
      className="lp-header"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setMenuOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && menuOpen) {
          setMenuOpen(false);
          menuButton.current?.focus();
        }
      }}
    >
      <a className="lp-wordmark" href="/" aria-label="Peritumia, accueil">
        Peritumia
      </a>
      <button
        ref={menuButton}
        className="lp-menu-toggle"
        aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"}
        aria-expanded={menuOpen}
        aria-controls="landing-navigation"
        onClick={() => setMenuOpen(!menuOpen)}
      >
        {menuOpen ? <X size={24} /> : <List size={24} />}
      </button>
      <nav
        className={`lp-nav${menuOpen ? " is-open" : ""}`}
        id="landing-navigation"
        aria-label="Navigation du site"
        onClick={() => setMenuOpen(false)}
      >
        <a href={home + "#fonctionnalites"}>La plateforme</a>
        <a
          href="/fonctionnalites"
          aria-current={onFeaturesPage ? "page" : undefined}
        >
          Fonctionnalités
        </a>
        <a href="/demo">Démo</a>
        <a href={home + "#installation"}>
          {publicSite ? "Installation" : "Premiers pas"}
        </a>
        <a href={home + "#questions"}>Questions fréquentes</a>
        <a
          href={publicSite ? home + "#installation" : "/app"}
          className="lp-button lp-nav-cta"
        >
          {publicSite ? "Installer Peritumia" : "Ouvrir l’application"}{" "}
          <ArrowUpRight size={17} aria-hidden="true" />
        </a>
      </nav>
    </header>
  );
}
