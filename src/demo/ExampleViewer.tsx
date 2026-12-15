import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CaretLeft,
  CaretRight,
  FileText,
  ListBullets,
  RadioButton,
  ClockCounterClockwise,
  Columns,
  Table,
  LockSimple,
  Graph,
  Stamp,
  TextT,
  X,
} from "@phosphor-icons/react";
import type { Feature } from "../featureCatalog";
import { fillClause } from "../../shared/clauses";
import { examples } from "./examples";
import { journeys, journeyHref } from "./journeys";
import type { Panel } from "./example";
import "./example.css";

const panelIcons = {
  document: FileText,
  compare: Columns,
  table: Table,
  fields: ListBullets,
  timeline: ClockCounterClockwise,
  relations: Graph,
  stamp: Stamp,
  clause: TextT,
  choice: RadioButton,
};

function excerpt(value: string) {
  return value
    .split("*")
    .map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

type ClauseValues = { format: string; delay: string };
function Clause({
  panel,
  fields,
  change,
}: {
  panel: Extract<Panel, { kind: "clause" }>;
  fields: ClauseValues;
  change: (fields: ClauseValues) => void;
}) {
  const { format, delay } = fields;
  const values = new Map(panel.fields);
  values.set("Format", "*" + format + "*");
  values.set("Délai", "*" + delay + "*");
  return (
    <div className="sample-clause">
      <div>
        <label>
          Format
          <select
            value={format}
            onChange={(e) => change({ ...fields, format: e.target.value })}
          >
            <option>CSV</option>
            <option>JSON</option>
          </select>
        </label>
        <label>
          Délai
          <select
            value={delay}
            onChange={(e) => change({ ...fields, delay: e.target.value })}
          >
            <option>dix jours</option>
            <option>cinq jours ouvrés</option>
            <option>quinze jours</option>
          </select>
        </label>
      </div>
      <p className="sample-letter" aria-live="polite">
        {excerpt(fillClause(panel.template, values))}
      </p>
    </div>
  );
}

function Relations({
  panel,
  selected,
  select,
}: {
  panel: Extract<Panel, { kind: "relations" }>;
  selected: number;
  select: (index: number) => void;
}) {
  const node = panel.nodes[selected];
  return (
    <div className="sample-graph">
      <strong>{panel.topic}</strong>
      <div role="group" aria-label="Intervenants">
        {panel.nodes.map(({ name, fact }, i) => (
          <button
            key={name}
            onClick={() => select(i)}
            aria-pressed={i === selected}
          >
            {name}
            <small>{fact}</small>
          </button>
        ))}
      </div>
      <p aria-live="polite">
        <a href={"/demo#brumes/pieces/" + node.proof}>
          Pièce n° {node.proof}
          <ArrowUpRight size={14} />
        </a>{" "}
        « {node.quote} »
      </p>
    </div>
  );
}

function Exhibit({
  panel,
  choice,
  choose,
  fields,
  change,
}: {
  fields: ClauseValues;
  change: (fields: ClauseValues) => void;
  panel: Panel;
  choice: number;
  choose: (value: number) => void;
}) {
  switch (panel.kind) {
    case "choice":
      return (
        <div className="sample-choice">
          <fieldset>
            <legend>{panel.question}</legend>
            {panel.options.map(([label], i) => (
              <label key={label}>
                <input
                  type="radio"
                  name="sample-choice"
                  checked={choice === i}
                  onChange={() => choose(i)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <p aria-live="polite" aria-atomic="true">
            {excerpt(panel.options[choice][1])}
          </p>
        </div>
      );
    case "relations":
      return <Relations panel={panel} selected={choice} select={choose} />;
    case "clause":
      return <Clause panel={panel} fields={fields} change={change} />;
    case "stamp":
      return (
        <div className="sample-plan">
          <div>
            Studio Garance <span>Indice C</span>
          </div>
          <svg
            viewBox="0 0 400 124"
            role="img"
            aria-label="Plan de la galerie avec entrée côté cour"
          >
            <g fill="none" stroke="currentColor">
              <path
                strokeWidth={3}
                d="M75 110H10 V10H390V110H106 M290 10V67 M290 94V110 M290 49H390"
              />
              <path d="M75 110V79 A31 31 0 0 1 106 110 M290 67H317 A27 27 0 0 1 290 94" />
              <path
                strokeWidth={5}
                d="M37 24V52 M37 67V95 M74 32H115 M164 32H209 M157 87H199 M225 87H266"
              />
            </g>
            <g fontSize="12" fill="currentColor" textAnchor="middle">
              <text x="155" y="63">
                Galerie
              </text>
              <text x="340" y="34">
                Réserve
              </text>
            </g>
          </svg>
          <small>Entrée côté cour · Échelle 1/100</small>
          <strong className={"stamp-" + panel.position}>Pièce n° 1</strong>
        </div>
      );
    case "document":
      return (
        <div className="sample-letter">
          {panel.paragraphs.map((text, i) => (
            <p key={i}>{excerpt(text)}</p>
          ))}
        </div>
      );
    case "compare":
      return (
        <div className="sample-comparison">
          {[panel.left, panel.right].map(([label, text], i) => (
            <div key={i}>
              <strong>{label}</strong>
              <p>{excerpt(text)}</p>
            </div>
          ))}
        </div>
      );
    case "fields":
      return (
        <dl className="sample-fields">
          {panel.rows.map(([label, text], i) => (
            <div key={i}>
              <dt>{label}</dt>
              <dd>{excerpt(text)}</dd>
            </div>
          ))}
        </dl>
      );
    case "table":
      return (
        <table className="sample-table" aria-label={panel.title}>
          <thead>
            <tr>
              {panel.columns.map((name, i) => (
                <th key={i} scope="col">
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {panel.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} data-column={panel.columns[j]}>
                    <span>{excerpt(cell)}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case "timeline":
      return (
        <ol className="sample-events">
          {panel.events.map(([when, title, detail], i) => (
            <li key={i}>
              <span>{when}</span>
              <div>
                <strong>{title}</strong>
                <p>{excerpt(detail)}</p>
              </div>
            </li>
          ))}
        </ol>
      );
  }
}

function ExampleBody({
  feature,
  close,
}: {
  feature: Feature;
  close: () => void;
}) {
  const { context, panels, link } = examples[feature.id];
  const [index, select] = useState(0);
  const [fields, change] = useState({ format: "CSV", delay: "dix jours" });
  const [choices, setChoices] = useState<Record<number, number>>({});
  const journey = journeys.find(({ slug }) => slug === feature.id);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const panel = panels[index];
  const Icon = panelIcons[panel.kind];
  function keydown(event: KeyboardEvent) {
    const next = {
      ArrowRight: (index + 1) % panels.length,
      ArrowLeft: (index - 1 + panels.length) % panels.length,
      Home: 0,
      End: panels.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(next);
    tabs.current[next]?.focus();
  }
  return (
    <>
      <div className="sample-body">
        <h2 id="sample-name" aria-live="polite">
          {feature.title}
        </h2>
        <p className="sample-context">{context}</p>
        <div
          role="tablist"
          aria-label="Vues de la démonstration"
          onKeyDown={keydown}
        >
          {panels.map(({ label }, i) => (
            <button
              key={i}
              type="button"
              ref={(el) => {
                tabs.current[i] = el;
              }}
              role="tab"
              id={"sample-tab-" + i}
              tabIndex={i === index ? 0 : -1}
              aria-selected={i === index}
              aria-controls="sample-panel"
              onClick={() => select(i)}
            >
              <span aria-hidden="true">0{i + 1}</span> {label}
            </button>
          ))}
        </div>
        <div
          id="sample-panel"
          role="tabpanel"
          aria-labelledby={"sample-tab-" + index}
          tabIndex={0}
        >
          <div className="sample-paper">
            <h3>
              <Icon size={18} />
              {panel.title}
            </h3>
            <Exhibit
              panel={panel}
              fields={fields}
              change={change}
              choice={choices[index] ?? 0}
              choose={(value) => setChoices({ ...choices, [index]: value })}
            />
          </div>
          <p className="sample-note">{excerpt(panel.note)}</p>
          {panel.source && (
            <a
              className="sample-source"
              target="_blank"
              rel="noopener noreferrer"
              href={panel.source.url}
            >
              {panel.source.label}
              <ArrowUpRight size={16} />
            </a>
          )}
          {journey && link && !panel.source && (
            <a className="sample-related" href={link.href}>
              {link.label} <ArrowRight size={16} />
            </a>
          )}
        </div>
      </div>
      <div className="sample-footer">
        <span>
          <LockSimple size={15} /> Lecture seule
        </span>
        {journey ? (
          <a href={journeyHref(journey.slug)}>
            Essayer dans le cabinet <ArrowRight size={17} />
          </a>
        ) : link ? (
          <a href={link.href}>
            {link.label} <ArrowRight size={17} />
          </a>
        ) : (
          <button onClick={close}>
            Retour au catalogue <ArrowRight size={16} />
          </button>
        )}
      </div>
    </>
  );
}

type Props = {
  feature: Feature;
  sequence: Feature[];
  go: (id: Feature["id"]) => void;
  close: () => void;
};

export default function ExampleViewer({ feature, sequence, go, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const position = sequence.indexOf(feature);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sample"
      aria-labelledby="sample-name"
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div className="sample-inner">
        <header>
          <span>
            Démo <span>· Données fictives</span>
          </span>
          {sequence.length > 1 && (
            <div>
              <button
                aria-label="Démonstration précédente"
                onClick={() =>
                  go(
                    sequence[(position - 1 + sequence.length) % sequence.length]
                      .id,
                  )
                }
              >
                <CaretLeft size={17} />
              </button>
              <span aria-live="polite">
                {position + 1} / {sequence.length}
              </span>
              <button
                aria-label="Démonstration suivante"
                onClick={() =>
                  go(sequence[(position + 1) % sequence.length].id)
                }
              >
                <CaretRight size={17} />
              </button>
            </div>
          )}
          <button
            className="sample-close"
            aria-label="Fermer la démonstration"
            onClick={close}
          >
            <X size={19} />
          </button>
        </header>
        <ExampleBody key={feature.id} feature={feature} close={close} />
      </div>
    </dialog>
  );
}
