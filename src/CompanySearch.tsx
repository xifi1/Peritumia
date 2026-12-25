import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, MagnifyingGlass } from "@phosphor-icons/react";
import { api } from "./api";
import { Busy, focusRow } from "./components";
import {
  companyQueryLimit,
  companyQuerySchema,
  normalizeCompanyQuery,
  type CompanyHit,
  type CompanyResults,
} from "../shared/company-search";
import "./company-search.css";

const format = new Intl.NumberFormat("fr-FR", {
  style: "currency",
  currency: "EUR",
  maximumFractionDigits: 0,
});
function CompanyResult({
  hit,
  onSelect,
  bySiret,
}: {
  hit: CompanyHit;
  onSelect: (company: CompanyHit) => void;
  bySiret: boolean;
}) {
  return (
    <article>
      <div className="company-line">
        <strong>{hit.name}</strong>
        <a target="_blank" rel="noopener noreferrer" href={hit.url}>
          Annuaire des Entreprises <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </div>
      <p>
        SIREN {hit.siren}
        {hit.siret && " · SIRET " + hit.siret}
        {hit.status && " · " + hit.status}
      </p>
      <p className="company-help">
        {bySiret ? "Établissement recherché" : "Siège"} ·{" "}
        {hit.address || "Adresse non diffusée"}
      </p>
      {hit.headOffice && hit.address !== hit.headOffice && (
        <p className="company-help">Siège · {hit.headOffice}</p>
      )}
      {(hit.legalForm || hit.activity) && (
        <p className="company-help">
          {[
            hit.legalForm && "Forme juridique · " + hit.legalForm,
            hit.activity && "APE · " + hit.activity,
          ]
            .filter(Boolean)
            .join(" — ")}
        </p>
      )}
      <div className="company-line">
        <button
          type="button"
          className="secondary"
          aria-label={"Choisir " + hit.name + " · " + hit.siren}
          onClick={() => onSelect(hit)}
        >
          Choisir cette entreprise
        </button>
        <small>
          Consulté le {new Date(hit.retrievedAt).toLocaleDateString("fr-FR")}
        </small>
      </div>
      {(hit.leaders.length > 0 || !!hit.finances?.length) && (
        <details>
          <summary>
            {[
              hit.leaders.length > 0 && "Dirigeants",
              !!hit.finances?.length && "Chiffres publiés",
            ]
              .filter(Boolean)
              .join(" · ")}
          </summary>
          {hit.leaders.length > 0 && (
            <ul>
              {hit.leaders.map((person) => (
                <li key={person}>{person}</li>
              ))}
            </ul>
          )}
          {!!hit.finances?.length && (
            <div className="company-search-table">
              <table aria-label="Chiffres publiés">
                <thead>
                  <tr>
                    <th>Année</th>
                    <th>Chiffre d’affaires</th>
                    <th>Résultat net</th>
                  </tr>
                </thead>
                <tbody>
                  {hit.finances.map((f) => (
                    <tr key={f.year}>
                      <th scope="row">{f.year}</th>
                      <td>
                        {f.revenue === undefined
                          ? "—"
                          : format.format(f.revenue)}
                      </td>
                      <td>
                        {f.profit === undefined ? "—" : format.format(f.profit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </details>
      )}
    </article>
  );
}

export default function CompanySearch({
  onSelect,
  query,
  setQuery,
}: {
  query: string;
  setQuery: (value: string) => void;
  onSelect: (company: CompanyHit) => void;
}) {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<CompanyResults>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | undefined>(undefined);
  const section = useId();
  const toggle = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const normalized = normalizeCompanyQuery(query);
  const ready = companyQuerySchema.safeParse({ query }).success;
  useEffect(() => () => active.current?.abort(), []);
  function clear() {
    active.current?.abort();
    active.current = undefined;
    setError("");
    setResults(undefined);
    setBusy(false);
  }
  function close() {
    clear();
    setOpen(false);
    setQuery("");
    toggle.current?.focus();
  }
  async function search(page = 1) {
    if (!ready || busy) return;
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setBusy(true);
    try {
      const data = await api<CompanyResults>(
        "/companies/search",
        { query: normalized, page },
        "POST",
        controller.signal,
      );
      if (active.current !== controller) return;
      setResults(data);
    } catch (e) {
      if (!controller.signal.aborted) setError((e as Error).message);
    } finally {
      if (active.current === controller) {
        active.current = undefined;
        setBusy(false);
      }
    }
  }
  return (
    <section className="company-search" aria-label="Recherche d’entreprises">
      <button
        ref={toggle}
        type="button"
        className="text-button"
        aria-expanded={open}
        aria-controls={section}
        onClick={() => {
          if (open) return close();
          setOpen(true);
          requestAnimationFrame(() => field.current?.focus());
        }}
      >
        <MagnifyingGlass size={16} aria-hidden="true" />
        {open
          ? "Fermer la recherche d’entreprises"
          : "Rechercher une entreprise"}
      </button>
      <div id={section} hidden={!open}>
        <p className="company-help">
          Le terme saisi sera envoyé à l’Annuaire des Entreprises. Évitez les
          informations confidentielles du dossier.
        </p>
        <div className="company-query">
          <label>
            Nom, SIREN ou SIRET
            <input
              ref={field}
              type="search"
              form={section + "-standalone"}
              autoComplete="off"
              enterKeyHint="search"
              maxLength={companyQueryLimit}
              value={query}
              onChange={(e) => {
                clear();
                setQuery(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.stopPropagation();
                  void search();
                }
              }}
            />
          </label>
          <button
            type="button"
            className="primary"
            disabled={!ready || busy}
            onClick={() => void search()}
          >
            Rechercher
          </button>
        </div>
        {error && (
          <p
            role="alert"
            className="company-error"
            tabIndex={-1}
            ref={focusRow}
          >
            {error}
          </p>
        )}
        {busy ? (
          <Busy text="Consultation de l’Annuaire des Entreprises…" />
        ) : (
          results && (
            <>
              <div className="company-line">
                <p
                  role="status"
                  tabIndex={-1}
                  ref={error ? undefined : focusRow}
                >
                  {results.total
                    ? results.total.toLocaleString("fr-FR") +
                      " résultat" +
                      (results.total > 1 ? "s" : "") +
                      " · Page " +
                      results.page
                    : "Aucun résultat pour cette recherche."}
                </p>
                {(results.page > 1 || results.hasMore) && (
                  <div className="company-controls">
                    <button
                      type="button"
                      className="secondary"
                      disabled={results.page === 1}
                      onClick={() => void search(results.page - 1)}
                    >
                      Page précédente
                    </button>
                    <button
                      type="button"
                      className="secondary"
                      disabled={!results.hasMore}
                      onClick={() => void search(results.page + 1)}
                    >
                      Page suivante
                    </button>
                  </div>
                )}
              </div>
              {!results.results.length && results.total > 0 && (
                <p>Aucune fiche exploitable sur cette page.</p>
              )}
              {results.results.map((hit) => (
                <CompanyResult
                  key={hit.siren}
                  hit={hit}
                  bySiret={/^\d{14}$/.test(normalized)}
                  onSelect={(company) => {
                    close();
                    onSelect(company);
                  }}
                />
              ))}
              <p className="company-help">
                Certaines fiches et informations protégées ne sont pas
                diffusées. Vérifiez le SIREN avant de choisir.
              </p>
            </>
          )
        )}
      </div>
    </section>
  );
}
