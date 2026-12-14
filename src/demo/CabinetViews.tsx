import { useState } from "react";
import {
  ArrowUpRight,
  CaretRight,
  MagnifyingGlass,
} from "@phosphor-icons/react";
import { normalize } from "../normalizeSearch";
import { matters } from "./data";
import { calendar, DateTile, LawReference } from "./Matter";
import { journeyHref } from "./journeys";

const ongoing = matters.filter((m) => !m.closedAt);

export function Practice() {
  const [selected, select] = useState("");
  const dates = calendar.filter((item) => !selected || item.m.id === selected);
  const missing = ongoing
    .filter((m) => !selected || m.id === selected)
    .flatMap((m) =>
      m.requests.flatMap((request, i) =>
        request.received ? [] : [{ m, request, number: i + 1 }],
      ),
    );
  return (
    <>
      <div className="visit-heading">
        <h1>Pilotage du cabinet</h1>
        <select
          aria-label="Filtrer le pilotage par dossier"
          value={selected}
          onChange={(event) => select(event.target.value)}
        >
          <option value="">Tous les dossiers actifs</option>
          {ongoing.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
        </select>
      </div>
      <p className="visit-introduction">
        Situation fictive au 12 décembre 2026. Ces dates de travail internes
        ne constituent pas un calcul des délais légaux ou de procédure.
      </p>
      <nav className="visit-related" aria-label="Outils du cabinet">
        <a href={journeyHref("agents")}>
          Contrôler les justificatifs <ArrowUpRight size={14} />
        </a>
        <a href={journeyHref("declencheurs")}>
          Déclencher une procédure <ArrowUpRight size={14} />
        </a>
        <a href={journeyHref("prefacturation")}>
          Préfacturation et règlements <ArrowUpRight size={14} />
        </a>
      </nav>
      <div className="visit-index-groups">
        <section>
          <h2>Échéances à venir ({dates.length})</h2>
          <div>
            {dates.map(({ m, number, title, date, assignee }) => (
              <a
                className="visit-task"
                key={m.id + number}
                href={"#" + m.id + "/echeances/" + number}
              >
                <DateTile date={date} />
                <span>
                  <strong>{title}</strong>
                  <small>
                    {m.client} · {assignee}
                  </small>
                </span>
                <CaretRight size={16} />
              </a>
            ))}
          </div>
        </section>
        <section>
          <h2>Pièces attendues ({missing.length})</h2>
          <div>
            {missing.map(({ m, request, number }) => (
              <a key={m.id + number} href={"#" + m.id + "/client/" + number}>
                <span>
                  <strong>{request.label}</strong>
                  <small>
                    {m.client} · {request.provider}
                  </small>
                </span>
                <CaretRight size={16} />
              </a>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

const references = matters.flatMap((m) =>
  m.questions.flatMap((question, index) =>
    question.reasoning.flatMap(({ source }) =>
      source
        ? [
            {
              source,
              title: m.title,
              route: "#" + m.id + "/assistant/" + (index + 1),
              search: normalize(
                [m.title, question.question, source.label, source.rule].join(
                  " ",
                ),
              ),
            },
          ]
        : [],
    ),
  ),
);

export function SourcesDirectory() {
  const [query, filter] = useState("");
  const words = normalize(query).split(" ");
  const matches = references.filter((item) =>
    words.every((word) => item.search.includes(word)),
  );
  return (
    <>
      <div className="visit-heading">
        <h1>Sources juridiques</h1>
        <label className="visit-field">
          <MagnifyingGlass size={18} />
          <input
            type="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="Article, décision, dossier…"
            aria-label="Rechercher une référence citée"
            value={query}
            onChange={(event) => filter(event.target.value)}
          />
        </label>
      </div>
      <p className="visit-introduction">
        La recherche se limite aux références des dossiers fictifs. Chaque
        résumé présente un point du texte ou de la décision. Ouvrez la source
        officielle pour vérifier sa portée et la version applicable.
      </p>
      <nav className="visit-related" aria-label="Simulations de recherche">
        <a href={journeyHref("jurisprudence-word")}>
          Jurisprudence dans Word <ArrowUpRight size={14} />
        </a>
        <a href={journeyHref("publications")}>
          BOFiP, EUR-Lex et régulateurs <ArrowUpRight size={14} />
        </a>
      </nav>
      <div className="visit-list">
        {matches.map(({ title, route, source }) => (
          <article className="visit-line" key={route + source.url}>
            <div>
              <div className="visit-citations">
                <LawReference source={source} />
              </div>
              <p>{source.rule}</p>
              <a className="visit-link" href={route}>
                {title}
                <ArrowUpRight size={14} />
              </a>
            </div>
          </article>
        ))}
        {!matches.length && (
          <p role="status">
            Aucune référence dans ces dossiers.{" "}
            <button className="visit-link" onClick={() => filter("")}>
              Effacer la recherche
            </button>
          </p>
        )}
      </div>
    </>
  );
}
