import { useEffect, useState } from "react";
import { ArrowRight, ArrowUp } from "@phosphor-icons/react";
import SiteFooter from "./SiteFooter";
import SiteHeader from "./SiteHeader";
import { featureCatalog } from "./featureCatalog";
import { useInitialAnchor } from "./useInitialAnchor";
import "./features.css";

function Contents() {
  const [current, setCurrent] = useState(featureCatalog[0].id);
  useEffect(() => {
    const headings = featureCatalog
      .map(({ id }) => document.getElementById(id)!)
      .reverse();
    function trackSection() {
      if (
        window.scrollY + window.innerHeight >=
        document.documentElement.scrollHeight - 1
      ) {
        // Several headings can share the last reachable scroll position.
        const linkedHeading = headings.find(
          (heading) => heading.id === window.location.hash.slice(1),
        );
        const top = linkedHeading?.getBoundingClientRect().top ?? -1;
        setCurrent(
          linkedHeading && top >= 0 && top < window.innerHeight
            ? linkedHeading.id
            : headings[0].id,
        );
        return;
      }
      const currentHeading = headings.find(
        (heading) =>
          heading.getBoundingClientRect().top <= window.innerHeight * 0.25,
      );
      setCurrent(currentHeading?.id ?? featureCatalog[0].id);
    }
    trackSection();
    window.addEventListener("scroll", trackSection, { passive: true });
    window.addEventListener("resize", trackSection);
    window.addEventListener("hashchange", trackSection);
    return () => {
      window.removeEventListener("scroll", trackSection);
      window.removeEventListener("resize", trackSection);
      window.removeEventListener("hashchange", trackSection);
    };
  }, []);

  return (
    <nav
      id="sommaire"
      className="features-contents"
      aria-label="Sommaire des fonctionnalités"
    >
      <p>Sommaire</p>
      <ul>
        {featureCatalog.map(({ id, title }) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={current === id ? "location" : undefined}
            >
              {title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export default function Features() {
  useInitialAnchor();
  return (
    <div className="lp features-page">
      <a className="lp-skip" href="#contenu">
        Aller au contenu
      </a>
      <SiteHeader onFeaturesPage />
      <main id="contenu" className="features-main">
        <div className="features-intro">
          <div>
            <h1>Les fonctionnalités de Peritumia</h1>
            <p>
              Du premier rendez-vous à la remise du dossier, retrouvez les
              outils disponibles sur votre ordinateur ou le serveur de votre
              cabinet.
            </p>
            <a href="/demo" className="lp-text-link">
              Explorer Peritumia sans compte{" "}
              <ArrowRight size={17} aria-hidden="true" />
            </a>
          </div>
          <div className="features-preview">
            <img
              className="features-backdrop"
              src="/landing/architecture-720.webp"
              alt=""
              width="720"
              height="480"
            />
            <img
              className="features-screen"
              src="/landing/workspace.webp"
              srcSet="/landing/workspace-720.webp 720w, /landing/workspace.webp 1440w"
              sizes="(max-width: 720px) 84vw, 40vw"
              width="1440"
              height="960"
              alt="L’accueil de Peritumia avec l’assistant et le choix d’un parcours juridique."
            />
          </div>
        </div>
        <div className="features-directory">
          <Contents />
          <div className="features-groups">
            {featureCatalog.map(({ id, title, features }) => (
              <section key={id} aria-labelledby={id}>
                <div className="features-group-heading">
                  <h2 id={id} tabIndex={-1}>
                    {title}
                  </h2>
                  <a href="#sommaire" className="features-back">
                    <ArrowUp size={14} aria-hidden="true" /> Sommaire
                  </a>
                </div>
                <ul className="features-list">
                  {features.map((feature) => (
                    <li key={feature.title}>
                      <h3>{feature.title}</h3>
                      <p>{feature.description}</p>
                      {feature.example && (
                        <a className="lp-text-link" href={feature.example.href}>
                          {feature.example.title}
                          <ArrowRight size={16} aria-hidden="true" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
