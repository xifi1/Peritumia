import { useState } from "react";
import {
  ChatsCircle,
  FileText,
  ArrowUpRight,
  Plus,
} from "@phosphor-icons/react";
import type { Conversation, Draft } from "./types";
import { findWorkflow, type TeamTemplate } from "../shared/workflows";
export default function MatterWorkList({
  drafts,
  custom,
  readOnly,
  conversations,
  onDraft,
  onConversation,
  onCreate,
  onModel,
}: {
  drafts: Draft[];
  custom?: TeamTemplate[];
  readOnly: boolean;
  conversations: Conversation[];
  onDraft: (draft: Draft) => void;
  onConversation: (conversation: Conversation) => void;
  onCreate: () => void;
  onModel: () => void;
}) {
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("Tous");
  const normalize = (text: string) =>
    text
      .toLocaleLowerCase("fr")
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "");
  const works = [
    ...drafts.map((d) => ({
      id: d.id,
      title: d.title,
      date: d.updatedAt,
      kind: "Documents",
      detail: "Document rédigé · Euro-Office",
      open: () => onDraft(d),
    })),
    ...conversations.map((c) => ({
      id: c.id,
      title: c.title,
      date: c.updatedAt,
      kind: "Analyses et recherches",
      detail: c.workflow
        ? findWorkflow(c.workflow.templateId, custom)?.title || c.task
        : c.task,
      open: () => onConversation(c),
    })),
  ]
    .filter(
      (w) =>
        (kind === "Tous" || w.kind === kind) &&
        normalize(`${w.title} ${w.detail}`).includes(normalize(query)),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <section id="dossier-travaux" className="matter-work" tabIndex={-1}>
      <div className="section-heading">
        <div>
          <h2>Travaux du dossier</h2>
          <p>
            {drafts.length} document{drafts.length > 1 ? "s" : ""} ·{" "}
            {conversations.length} échange{conversations.length > 1 ? "s" : ""}
          </p>
        </div>
        {!readOnly && (
          <div className="matter-work-actions">
            <button className="text-button" onClick={onModel}>
              Choisir un modèle
              <ArrowUpRight size={16} />
            </button>
            <button
              className="secondary"
              onClick={onCreate}
              disabled={readOnly}
            >
              <Plus size={16} />
              Nouveau document
            </button>
          </div>
        )}
      </div>
      <div className="work-filters">
        <div
          className="workflow-tabs"
          role="group"
          aria-label="Type de travail"
        >
          {["Tous", "Documents", "Analyses et recherches"].map((k) => (
            <button
              key={k}
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
            >
              {k}
            </button>
          ))}
        </div>
        <input
          type="search"
          aria-label="Rechercher dans les travaux du dossier"
          placeholder="Titre ou type de travail…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {works.map((w) => (
        <button
          className="recent-row matter-work-row"
          key={w.id}
          onClick={w.open}
        >
          {w.kind === "Documents" ? (
            <FileText size={20} />
          ) : (
            <ChatsCircle size={20} />
          )}
          <span>
            <strong>{w.title}</strong>
            <small>{w.detail}</small>
          </span>
          <time dateTime={w.date}>
            {new Intl.DateTimeFormat("fr-FR", {
              dateStyle: "short",
              timeStyle: "short",
            }).format(new Date(w.date))}
          </time>
          <ArrowUpRight size={16} />
        </button>
      ))}
      {!works.length && (
        <p className="muted">
          {query || kind !== "Tous"
            ? "Aucun travail ne correspond à ces filtres."
            : "Les documents, analyses et recherches conservés dans ce dossier apparaîtront ici."}
        </p>
      )}
    </section>
  );
}
