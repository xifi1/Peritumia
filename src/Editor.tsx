import { downloadBlob } from "./download";
import DocumentThreads from "./DocumentThreads";
import ExhibitCheck, { useExhibitCheck, wordAnalysis } from "./ExhibitCheck";
import ActConsistency from "./ActConsistency";
import PassageReview, { WritingNotices } from "./PassageReview";
import type { Alias } from "../shared/chat-review";
import WordNegotiation from "./WordNegotiation";
import { CabinetMemory } from "./CabinetMemory";
import {
  selectedPassage,
  type Passage,
  type Replacement,
} from "../shared/passage-revision";
import type { ExhibitOccurrence } from "../shared/exhibits";
import { documentText } from "./DocumentText";
import ClauseLibrary, { type InsertClause } from "./ClauseLibrary";
import type { DocumentClause } from "../shared/clauses";
import LegiBrowser from "./LegiBrowser";
import CompanyUse from "./CompanyUse";
import WordCaseSearch from "./WordCaseSearch";
import { legiCitation } from "../shared/legi";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useInputDraft, useResumeInput } from "./inputDrafts";
import {
  FloppyDisk,
  DownloadSimple,
  Sparkle,
  ArrowUp,
  ArrowClockwise,
  FilePdf,
  Quotes,
  ListChecks,
  Books,
  SidebarSimple,
  ClockCounterClockwise,
  Chats,
} from "@phosphor-icons/react";
import type { Draft, Matter, Role, TemporaryTemplateWord } from "./types";
import { api } from "./api";
import { Busy, Markdown, Modal, useFocusReturn } from "./components";
import { markdownHtml } from "./markdown";
import DraftSharing, { type SharingOptions } from "./DraftSharing";

type Office = {
  openingMatter?: string;
  sessionId: string;
  channel: string;
  url: string;
  config: Record<string, any>;
};
type DocEditor = { destroyEditor(): void; downloadAs(format: string): void };
declare global {
  interface Window {
    DocsAPI?: { DocEditor: new (id: string, config: any) => DocEditor };
  }
}
let scriptPromise: Promise<void> | undefined;
function loadOffice(url: string) {
  if (window.DocsAPI) return Promise.resolve();
  if (!scriptPromise)
    scriptPromise = new Promise<void>((resolve, reject) => {
      const el = document.createElement("script");
      el.src = `${url}/web-apps/apps/api/documents/api.js`;
      el.onload = () => resolve();
      el.onerror = () => {
        el.remove();
        scriptPromise = undefined;
        reject(
          new Error(
            "Le script Euro-Office est inaccessible. Vérifiez que son serveur est démarré.",
          ),
        );
      };
      document.head.appendChild(el);
    });
  return scriptPromise;
}

export default function Editor({
  draft,
  temporaryWord,
  readOnly = false,
  trial,
  role,
  matters,
  onChange,
  onSaved,
  startWritingSession,
  writingSession,
  onAsk,
  busy,
  answer,
  notices,
  aliases,
  onRestoreNames,
  onHistory,
  historyAvailable,
  savedDraft,
  dirty,
}: {
  draft: Draft;
  temporaryWord?: TemporaryTemplateWord;
  readOnly?: boolean;
  trial: boolean;
  role: Role;
  matters: Matter[];
  onChange: (d: Draft) => void;
  onSaved: (d: Draft, automatic?: boolean) => void;
  startWritingSession?: () => () => void;
  writingSession?: AbortSignal;
  onAsk: (question: string, text: string, onSuccess?: () => void) => void;
  busy: string;
  answer: string;
  notices?: string;
  aliases: Alias[];
  onRestoreNames?: () => void;
  onHistory: () => void;
  historyAvailable: boolean;
  savedDraft?: Draft;
  dirty: boolean;
}) {
  const exhibit = useExhibitCheck();
  const [actText, setActText] = useState<{
    text: string;
    comments?: number;
    revisions?: number;
  }>();
  const [assistantHidden, setAssistantHidden] = useState(() => {
    try {
      return localStorage.getItem("pt.editor.assistantHidden") === "true";
    } catch {
      return false;
    }
  });
  const assistantPanel = useRef<HTMLElement>(null);
  const revealAssistant = useRef(false);
  useLayoutEffect(() => {
    if (assistantHidden || !revealAssistant.current) return;
    revealAssistant.current = false;
    assistantPanel.current?.focus({ preventScroll: true });
    assistantPanel.current?.scrollIntoView({ block: "nearest" });
  }, [assistantHidden]);
  function toggleAssistant() {
    const next = !assistantHidden;
    revealAssistant.current = !next;
    setAssistantHidden(next);
    try {
      localStorage.setItem("pt.editor.assistantHidden", String(next));
    } catch {}
  }
  const [clausesOpen, setClausesOpen] = useState(false);
  const [legiOpen, setLegiOpen] = useState<false | "document" | "legacy">(
    false,
  );
  const [resumeFocus, setResumeFocus] = useState<"title" | "instruction">();
  const titleField = useRef<HTMLInputElement>(null);
  const instructionField = useRef<HTMLTextAreaElement>(null);
  const [instruction, setInstruction] = useState("");
  const titleDraft = useInputDraft(
    savedDraft && !readOnly
      ? "editor-title:" + draft.id + ":" + draft.updatedAt
      : null,
    savedDraft?.matterId ?? "",
    { title: draft.title },
    (saved) => {
      if (saved.title !== draft.title)
        onChange({ ...draft, title: saved.title });
    },
  );
  const promptDraft = useInputDraft(
    savedDraft && !readOnly ? "editor-request:" + draft.id : null,
    savedDraft?.matterId ?? "",
    { instruction },
    (saved) => setInstruction(saved.instruction),
  );
  useResumeInput(draft.matterId, (key) => {
    if (!savedDraft || readOnly) return;
    if (key === "editor-case:" + draft.id) {
      setClausesOpen(false);
      setLegiOpen(false);
      setAssistantHidden(false);
      return;
    }
    if (key === "clausier:" + draft.id) {
      setLegiOpen(false);
      setClausesOpen(true);
      return true;
    }
    if (
      key === "search:legi:editor" ||
      key === "search:legi:editor:" + draft.id
    ) {
      setClausesOpen(false);
      setAssistantHidden(false);
      setLegiOpen(key === "search:legi:editor" ? "legacy" : "document");
      return true;
    }
    if (key === "editor-request:" + draft.id) {
      setClausesOpen(false);
      setLegiOpen(false);
      setAssistantHidden(false);
      setResumeFocus("instruction");
      return true;
    }
    if (key === "editor-title:" + draft.id + ":" + draft.updatedAt) {
      setClausesOpen(false);
      setLegiOpen(false);
      setResumeFocus("title");
      return true;
    }
    if (
      key === "passages:" + draft.id ||
      key === "word-negotiation:" + draft.id
    ) {
      setClausesOpen(false);
      setLegiOpen(false);
      setAssistantHidden(false);
      // The requested tool opens its own revision sheet.
    }
  });
  useEffect(() => {
    if (resumeFocus === "title" && titleDraft.ready) {
      titleField.current?.focus();
      setResumeFocus(undefined);
    }
    if (resumeFocus === "instruction" && promptDraft.ready) {
      instructionField.current?.focus();
      setResumeFocus(undefined);
    }
  }, [resumeFocus, titleDraft.ready, promptDraft.ready]);
  const [selection, setSelection] = useState("");
  const [discussing, setDiscussing] = useState(false);
  const [target, setTarget] = useState<Passage>();
  const [batch, setBatch] = useState(false);
  const [questionId, setQuestionId] = useState(0);
  const [loading, setLoading] = useState(true);
  const [ready, setReady] = useState(false);
  const changes = useRef({ pending: false, generation: 0, saved: 0 });
  const [officeActivity, setOfficeActivity] = useState(0);
  const [bridgeReady, setBridgeReady] = useState(false);
  const [error, setError] = useState("");
  const [working, setWorking] = useState("");
  const checkOpener = useFocusReturn(
    !!working || actText !== undefined || !!exhibit.review,
  );
  const [sharing, setSharing] = useState<{
    matterId: string;
    options: SharingOptions;
  }>();
  const sharingOpener = useFocusReturn(!!working || !!sharing);
  const [retry, setRetry] = useState(0);
  useLayoutEffect(
    () => startWritingSession?.(),
    [startWritingSession, draft.id, draft.matterId, retry],
  );
  const holder = useRef<HTMLDivElement>(null);
  const editor = useRef<DocEditor | null>(null);
  const office = useRef<Office | null>(null);
  const synchronizing = useRef<Office | null>(null);
  const plugin = useRef<Window | null>(null);
  const pending = useRef(
    new Map<
      string,
      {
        resolve: (v: any) => void;
        reject: (e: Error) => void;
        timer: ReturnType<typeof setTimeout>;
      }
    >(),
  );
  const download = useRef<{
    action: "save" | "docx" | "pdf";
    draft: Draft;
    generation: number;
    automatic: boolean;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  function savedVersion(saved: Draft, automatic: boolean) {
    void titleDraft.clear();
    onSaved(saved, automatic);
  }
  const live = useRef({ draft, temporaryWord, onChange, savedVersion, onAsk });
  live.current = { draft, temporaryWord, onChange, savedVersion, onAsk };

  useEffect(() => {
    let cancelled = false;
    setError("");
    setWorking("");
    setLoading(true);
    setReady(false);
    changes.current = { pending: false, generation: 0, saved: 0 };
    setBridgeReady(false);
    const mount = document.createElement("div");
    mount.id = `euro-office-${crypto.randomUUID()}`;
    const container = holder.current!;
    container.replaceChildren(mount);
    // Euro-Office creates the frame itself and can replace it during startup.
    const frames = new MutationObserver(() => {
      for (const frame of container.querySelectorAll("iframe"))
        frame.title = "Éditeur Word Euro-Office";
    });
    frames.observe(container, { childList: true, subtree: true });
    function message(e: MessageEvent) {
      if (
        e.origin !== window.location.origin ||
        e.data?.channel !== office.current?.channel
      )
        return;
      if (e.data.type === "ready" && e.source) {
        plugin.current = e.source as Window;
        setBridgeReady(true);
      }
      if (e.source !== plugin.current || e.data.type !== "result") return;
      const p = pending.current.get(e.data.id);
      if (p) {
        clearTimeout(p.timer);
        pending.current.delete(e.data.id);
        if (e.data.value?.reviewRequired)
          p.reject(
            new Error(
              "Word ne permet pas de distinguer toutes les modifications suivies dans ce texte. Acceptez-les ou refusez-les dans Word, ou choisissez un passage sans révision.",
            ),
          );
        else p.resolve(e.data.value);
      }
    }
    window.addEventListener("message", message);
    async function start() {
      const openingMatter = live.current.draft.matterId;
      const data = await api<Office>("/office/sessions", {
        draft: live.current.draft,
        templateSource: live.current.temporaryWord?.source,
        origin: window.location.origin,
      });
      if (cancelled) return;
      data.openingMatter = openingMatter;
      office.current = data;
      await loadOffice(data.url);
      if (cancelled) return;
      editor.current = new window.DocsAPI!.DocEditor(mount.id, {
        ...data.config,
        events: {
          onDocumentReady: () => {
            if (!cancelled) {
              setLoading(false);
              setReady(true);
            }
          },
          onDocumentStateChange: (e: { data: boolean }) => {
            if (cancelled) return;
            changes.current.pending = e.data;
            setOfficeActivity((n) => n + 1);
            if (e.data) {
              changes.current.generation++;
              window.dispatchEvent(new Event("peritumia-office-activity"));
              live.current.onChange(live.current.draft);
            }
          },
          onError: () => {
            if (!cancelled) {
              setLoading(false);
              setError(
                "Euro-Office n’a pas pu ouvrir ou enregistrer ce document. Réessayez après avoir vérifié le serveur.",
              );
            }
          },
          onDownloadAs: async (event: {
            data: { url: string; fileType: string };
          }) => {
            if (cancelled || office.current !== data) return;
            const job = download.current;
            if (!job) return;
            clearTimeout(job.timer);
            download.current = null;
            try {
              if (job.action === "save") {
                const saved = await api<Draft>(
                  `/office/sessions/${data.sessionId}/save`,
                  { draft: job.draft, url: event.data.url },
                );
                if (!cancelled) {
                  changes.current.saved = job.generation;
                  if (
                    changes.current.generation === job.generation &&
                    live.current.draft === job.draft
                  )
                    live.current.savedVersion(saved, job.automatic);
                  if (saved.matterId !== openingMatter) setRetry((n) => n + 1);
                }
              } else {
                const r = await fetch(
                  `/api/office/sessions/${data.sessionId}/export`,
                  {
                    method: "POST",
                    headers: {
                      "x-peritumia-client": "local",
                      "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                      url: event.data.url,
                      format: job.action,
                    }),
                  },
                );
                if (!r.ok)
                  throw new Error(
                    (await r.json()).error || "Export impossible.",
                  );
                const blob = await r.blob();
                if (cancelled) return;
                const name = job.draft.title + "." + job.action;
                if (job.action === "docx")
                  await exhibit.beforeDownload(blob, name, job.draft.matterId);
                else downloadBlob(blob, name);
              }
            } catch (e) {
              if (!cancelled) setError((e as Error).message);
            } finally {
              if (!cancelled) setWorking("");
            }
          },
        },
      });
    }
    void start().catch((e) => {
      if (!cancelled) {
        setLoading(false);
        setError(e.message);
      }
    });
    const timeout = setTimeout(() => {
      if (!cancelled)
        setLoading((current) => {
          if (current)
            setError(
              "Euro-Office met du temps à répondre. Vous pouvez réessayer l’ouverture.",
            );
          return false;
        });
    }, 90000);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
      frames.disconnect();
      window.removeEventListener("message", message);
      editor.current?.destroyEditor();
      editor.current = null;
      office.current = null;
      synchronizing.current = null;
      plugin.current = null;
      for (const p of pending.current.values()) {
        clearTimeout(p.timer);
        p.reject(new Error("Éditeur fermé."));
      }
      pending.current.clear();
      if (download.current) clearTimeout(download.current.timer);
      download.current = null;
    };
  }, [draft.id, retry]);

  function call(
    command:
      | "read"
      | "revisionSnapshot"
      | "commentCount"
      | "replacePassage"
      | "append"
      | "clauseSelection"
      | "insertClause"
      | "documentClauses"
      | "locateExhibit"
      | "exhibitText",
    html?: string,
    clause?: InsertClause,
    occurrence?: ExhibitOccurrence | Replacement,
  ): Promise<any> {
    if (!plugin.current || !office.current)
      return Promise.reject(
        new Error(
          "La connexion à l’assistant dans Euro-Office n’est pas encore prête.",
        ),
      );
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.current.delete(id);
        reject(
          new Error("Euro-Office n’a pas répondu à la demande de l’assistant."),
        );
      }, 12000);
      pending.current.set(id, { resolve, reject, timer });
      plugin.current!.postMessage(
        {
          channel: office.current!.channel,
          id,
          command,
          html,
          clause,
          occurrence,
        },
        window.location.origin,
      );
    });
  }
  const restricted =
    office.current?.config.document?.permissions?.download === false;
  async function requestDownload(
    action: "save" | "docx" | "pdf",
    automatic = false,
  ) {
    const session = office.current;
    if (
      !session ||
      !editor.current ||
      download.current ||
      synchronizing.current
    )
      return;
    synchronizing.current = session;
    setError("");
    setWorking(
      action === "save"
        ? "Enregistrement du document…"
        : "Préparation du téléchargement…",
    );
    const edits = changes.current;
    try {
      // PasteHtml can resolve before the editor reports a pending change.
      // Both downloadAs and force-save must wait for synchronization.
      await new Promise((resolve) => setTimeout(resolve, 500));
      const limit = Date.now() + 15000;
      while (edits.pending && Date.now() < limit && office.current === session)
        await new Promise((resolve) => setTimeout(resolve, 150));
      if (office.current !== session) return;
      if (edits.pending)
        throw new Error(
          "Euro-Office synchronise encore le document. Réessayez dans quelques instants.",
        );
      const generation = edits.generation;
      const snapshot = live.current.draft;
      if (action !== "save" || !restricted) {
        const timer = setTimeout(() => {
          download.current = null;
          setWorking("");
          setError(
            "Le document n’a pas été enregistré : Euro-Office n’a pas répondu. Réessayez.",
          );
        }, 90000);
        download.current = {
          action,
          draft: snapshot,
          generation,
          automatic,
          timer,
        };
        editor.current.downloadAs(action === "pdf" ? "pdf" : "docx");
        return;
      }
      const saved = await api<Draft>(
        "/office/sessions/" + session.sessionId + "/save",
        { draft: snapshot, changed: generation !== edits.saved },
      );
      if (office.current !== session) return;
      edits.saved = generation;
      if (edits.generation === generation && live.current.draft === snapshot)
        live.current.savedVersion(saved, automatic);
      if (saved.matterId !== session.openingMatter) setRetry((n) => n + 1);
    } catch (error) {
      if (office.current === session) {
        if (download.current) clearTimeout(download.current.timer);
        download.current = null;
        setError((error as Error).message);
      }
    } finally {
      if (synchronizing.current === session) {
        synchronizing.current = null;
        if (!download.current) setWorking("");
      }
    }
  }
  // Only checkpoint an existing document, in its current matter, after the
  // editor has acknowledged the edits. Transfers and temporary files stay explicit.
  useEffect(() => {
    if (
      !dirty ||
      !ready ||
      !savedDraft ||
      temporaryWord ||
      readOnly ||
      working ||
      error ||
      sharing ||
      changes.current.pending ||
      !draft.title.trim() ||
      draft.matterId !== savedDraft.matterId ||
      draft.matterId !== office.current?.openingMatter
    )
      return;
    const timer = window.setTimeout(() => {
      if (!changes.current.pending && live.current.draft === draft)
        requestDownload("save", true);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [
    dirty,
    ready,
    savedDraft?.matterId,
    temporaryWord,
    readOnly,
    working,
    error,
    sharing,
    officeActivity,
    draft,
  ]);
  async function replacePassage(edit: Replacement) {
    if (edit.tracked)
      throw new Error(
        "Acceptez ou refusez les modifications de ce passage dans Word, puis vérifiez à nouveau le texte.",
      );
    const result = await call("replacePassage", undefined, undefined, edit);
    if (result === "changed")
      throw new Error(
        "Le passage a changé. Vérifiez les passages dans Word et sélectionnez à nouveau le texte à réviser.",
      );
    if (result !== true)
      throw new Error(
        "Word ne peut pas identifier précisément le passage. Sélectionnez à nouveau le texte dans Word ou choisissez le paragraphe entier.",
      );
    onChange(live.current.draft);
  }
  async function temporaryBlob() {
    const bytes = Uint8Array.from(
      atob(live.current.temporaryWord!.base64),
      (c) => c.charCodeAt(0),
    );
    return new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
  }
  async function locateFinding(occurrence: ExhibitOccurrence) {
    const found = await call("locateExhibit", undefined, undefined, occurrence);
    // A successful jump hands control to Word instead of the toolbar.
    if (found) checkOpener.current = null;
    return found;
  }
  async function checkCurrent(
    kind: "exhibits" | "act",
    opener: HTMLButtonElement,
  ) {
    checkOpener.current = opener;
    setWorking(
      kind === "act"
        ? "Contrôle de cohérence de l’acte…"
        : "Vérification des pièces citées…",
    );
    setError("");
    try {
      const current = ready
        ? {
            text: await call("exhibitText"),
            comments:
              kind === "act"
                ? ((await call("commentCount").catch(() => null)) ?? undefined)
                : undefined,
          }
        : temporaryWord?.base64
          ? await wordAnalysis(await temporaryBlob())
          : { text: documentText(draft.html) };
      if (kind === "act") setActText(current);
      else await exhibit.inspect(current.text, draft.matterId);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
    }
  }
  async function ask() {
    if (trial || readOnly || !writingSession || writingSession.aborted) return;
    setError("");
    try {
      const context = await call("read");
      if (writingSession.aborted) return;
      const passage = context.selection
        ? selectedPassage(await call("revisionSnapshot"), context.selection)
        : undefined;
      if (writingSession.aborted) return;
      setBatch(false);
      setQuestionId((id) => id + 1);
      setTarget(passage);
      setSelection(context.selection);
      live.current.onAsk(
        instruction,
        context.selection || context.text || "Document vide.",
        () =>
          setInstruction((current) => (current === instruction ? "" : current)),
      );
    } catch (e) {
      if (!writingSession.aborted) setError((e as Error).message);
    }
  }
  async function chooseMatter(control: HTMLSelectElement) {
    const matterId = control.value;
    if (!savedDraft && draft.matterId && draft.matterId !== matterId) {
      try {
        await api("/matters/" + draft.matterId + "/transfer", { matterId });
      } catch (e) {
        setError((e as Error).message);
        return;
      }
      if (live.current.draft !== draft) return;
    }
    if (!savedDraft || savedDraft.matterId === matterId) {
      onChange({ ...draft, matterId });
      return;
    }
    sharingOpener.current = control;
    setWorking("destination");
    setError("");
    try {
      const options = await api<SharingOptions>(
        `/office/drafts/${savedDraft.id}/sharing?matterId=${encodeURIComponent(matterId)}`,
      );
      if (live.current.draft.id !== savedDraft.id) return;
      if (!options.required)
        live.current.onChange({ ...live.current.draft, matterId });
      else if (dirty || live.current.draft !== draft)
        setError(
          "Enregistrez vos modifications avant de choisir la version à partager.",
        );
      else setSharing({ matterId, options });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
    }
  }
  return (
    <div
      className={`editor-layout euro-office-layout ${assistantHidden ? "assistant-hidden" : ""}`}
    >
      <section className="editor-main">
        <div className="document-meta">
          <input
            aria-label="Titre du document"
            ref={titleField}
            value={draft.title}
            disabled={readOnly || !!working || !titleDraft.ready}
            onChange={(e) => onChange({ ...draft, title: e.target.value })}
          />
          <select
            aria-label="Dossier du document"
            value={draft.matterId}
            disabled={readOnly || !!working}
            onChange={(e) => void chooseMatter(e.currentTarget)}
          >
            <option value="">Sans dossier</option>
            {matters.map((m) => (
              <option value={m.id} key={m.id}>
                {m.title}
              </option>
            ))}
          </select>
        </div>
        {titleDraft.status}
        {sharing && (
          <DraftSharing
            draft={draft}
            matterId={sharing.matterId}
            options={sharing.options}
            destination={
              matters.find((m) => m.id === sharing.matterId)?.title ||
              "Sans dossier"
            }
            onClose={() => setSharing(undefined)}
            onSaved={(saved) => {
              setSharing(undefined);
              if (saved.id === draft.id) setRetry((value) => value + 1);
              onSaved(saved);
            }}
          />
        )}
        <div className="editor-toolbar">
          <span className="office-label">Document Word</span>
          <div className="grow" />
          <button
            title="Clausier"
            aria-label="Clausier"
            disabled={!!working}
            onClick={() => setClausesOpen(true)}
          >
            <Books />
            <span>Clausier</span>
          </button>
          <button
            className="assistant-toggle"
            aria-label={
              assistantHidden
                ? "Afficher l’assistant de rédaction"
                : "Masquer l’assistant de rédaction"
            }
            title={
              assistantHidden
                ? "Afficher l’assistant de rédaction"
                : "Masquer l’assistant de rédaction"
            }
            aria-expanded={!assistantHidden}
            aria-controls="writing-assistant"
            onClick={toggleAssistant}
          >
            <SidebarSimple style={{ transform: "rotate(180deg)" }} />
            <span>Assistant</span>
          </button>
          <button
            title="Historique du document"
            aria-label="Historique du document"
            disabled={!historyAvailable || !!working}
            onClick={onHistory}
          >
            <ClockCounterClockwise />
          </button>
          {!!savedDraft?.matterId && savedDraft.matterId === draft.matterId && (
            <button
              title="Commentaires internes"
              aria-label="Commentaires internes"
              disabled={!!working}
              onClick={() => setDiscussing(true)}
            >
              <Chats />
            </button>
          )}
          <button
            title="Vérifier les pièces citées"
            aria-label="Vérifier les pièces citées"
            disabled={!draft.matterId || !!working || (ready && !bridgeReady)}
            onClick={(event) =>
              void checkCurrent("exhibits", event.currentTarget)
            }
          >
            <Quotes />
            <span>Vérifier les pièces</span>
          </button>
          <button
            title="Contrôler la cohérence de l’acte"
            aria-label="Contrôler la cohérence de l’acte"
            disabled={!!working || (ready && !bridgeReady)}
            onClick={(event) => void checkCurrent("act", event.currentTarget)}
          >
            <ListChecks />
          </button>
          {!draft.internalOnly && (
            <>
              <button
                title="Exporter en Word"
                aria-label="Exporter en Word"
                disabled={!ready || !!working || restricted}
                onClick={() => requestDownload("docx")}
              >
                <DownloadSimple />
              </button>
              <button
                title="Exporter en PDF"
                aria-label="Exporter en PDF"
                disabled={!ready || !!working || restricted}
                onClick={() => requestDownload("pdf")}
              >
                <FilePdf />
              </button>
            </>
          )}
          <button
            className="save"
            disabled={readOnly || !ready || !!working || !draft.title.trim()}
            onClick={() => requestDownload("save")}
          >
            <FloppyDisk />
            Enregistrer
          </button>
        </div>
        {ready && restricted && (
          <small>
            Les exports sont limités par les règles du dossier. Vous pouvez
            enregistrer vos modifications et consulter l’historique.
          </small>
        )}
        {error && (
          <div className="office-error" role="alert">
            <p>{error}</p>
            {!ready && (
              <button
                className="secondary"
                onClick={() => setRetry((n) => n + 1)}
              >
                <ArrowClockwise size={16} />
                Réessayer
              </button>
            )}
          </div>
        )}
        <div className="office-surface">
          <div className="office-frame" ref={holder} />
          {!loading && !ready && error && (
            <section
              className="office-fallback"
              aria-label="Aperçu en lecture seule"
            >
              <h2>Aperçu en lecture seule</h2>
              <p>{documentText(draft.html) || "Ce document est vide."}</p>
              {temporaryWord && !temporaryWord.base64 && (
                <p>
                  Les règles de ce dossier limitent le téléchargement. Rouvrez
                  ce projet dans Euro-Office pour l’enregistrer.
                </p>
              )}
              {!draft.internalOnly && temporaryWord?.base64 && (
                <a
                  className="secondary"
                  href="#"
                  aria-disabled={!!working}
                  onClick={async (event) => {
                    event.preventDefault();
                    if (working) return;
                    setWorking("Préparation du fichier Word…");
                    try {
                      if (draft.matterId)
                        await api(
                          "/matters/" + draft.matterId + "/temporary-export",
                          {},
                        );
                      await exhibit.beforeDownload(
                        await temporaryBlob(),
                        draft.title + ".docx",
                        draft.matterId,
                      );
                    } catch (e) {
                      setError((e as Error).message);
                    } finally {
                      setWorking("");
                    }
                  }}
                >
                  <DownloadSimple size={16} /> Télécharger la trame Word
                </a>
              )}
              {historyAvailable && (
                <button className="secondary" onClick={onHistory}>
                  <ClockCounterClockwise size={16} /> Consulter les versions
                  enregistrées
                </button>
              )}
            </section>
          )}
          {(loading || working) && (
            <div className="office-overlay">
              <Busy text={working || "Ouverture dans Euro-Office…"} />
            </div>
          )}
        </div>
        <div className="editor-status">
          <span>
            {ready
              ? "Euro-Office connecté"
              : error
                ? "Euro-Office indisponible"
                : "Connexion à Euro-Office"}
          </span>
        </div>
      </section>
      {discussing &&
        !!savedDraft?.matterId &&
        savedDraft.matterId === draft.matterId && (
          <DocumentThreads
            key={savedDraft.id + savedDraft.matterId}
            draft={savedDraft}
            dirty={dirty}
            readOnly={readOnly}
            onClose={() => setDiscussing(false)}
            readSelection={
              ready && bridgeReady ? () => call("clauseSelection") : undefined
            }
            locate={
              ready && bridgeReady
                ? async (quote) => {
                    const text: string = await call("exhibitText");
                    const at = text.indexOf(quote);
                    if (at < 0 || text.indexOf(quote, at + 1) !== -1)
                      return false;
                    const paragraphIndex =
                      text.slice(0, at).split("\n").length - 1;
                    const paragraph = text.split("\n")[paragraphIndex];
                    return (
                      (await call("locateExhibit", undefined, undefined, {
                        paragraphIndex,
                        paragraph,
                        reference: quote,
                        offset: paragraph.indexOf(quote),
                      })) === true
                    );
                  }
                : undefined
            }
          />
        )}
      {exhibit.review && (
        <ExhibitCheck
          review={exhibit.review}
          close={exhibit.close}
          onLocate={bridgeReady ? locateFinding : undefined}
        />
      )}
      {actText !== undefined && (
        <ActConsistency
          matterId={draft.matterId}
          text={actText.text}
          marks={actText}
          onClose={() => setActText(undefined)}
          onLocate={bridgeReady ? locateFinding : undefined}
        />
      )}
      {clausesOpen && (
        <ClauseLibrary
          matterId={draft.matterId}
          documentId={draft.id}
          temporary={!savedDraft}
          role={role}
          connected={ready && bridgeReady}
          onClose={() => setClausesOpen(false)}
          readSelection={() => call("clauseSelection")}
          readDocument={async () => {
            const controls = await call("documentClauses");
            if (!Array.isArray(controls))
              throw new Error(
                "Lecture des clauses impossible. Rouvrez le document.",
              );
            return controls as DocumentClause[];
          }}
          insert={async (clause) => {
            if (
              readOnly ||
              (await call("insertClause", undefined, clause)) !== true
            )
              throw new Error(
                "Le passage n’a pas pu être inséré. Vérifiez le document et sa sélection.",
              );
            onChange(live.current.draft);
          }}
        />
      )}
      <aside
        ref={assistantPanel}
        tabIndex={-1}
        id="writing-assistant"
        aria-label="Assistant de rédaction"
        className="writing-assistant"
        hidden={assistantHidden}
      >
        <h2>
          <Sparkle size={20} />
          Assistant de rédaction
        </h2>
        <p>
          Sélectionnez un passage dans Euro-Office ou travaillez sur le document
          entier.
        </p>
        <button
          className="secondary"
          disabled={readOnly || !bridgeReady || !!working}
          onClick={() => setLegiOpen("document")}
        >
          <Quotes size={17} /> Citer un article LEGI
        </button>
        {!readOnly && (
          <WordCaseSearch
            key={JSON.stringify([draft.id, draft.matterId, retry])}
            draftId={savedDraft?.id}
            matterId={draft.matterId}
            busy={!!busy || !bridgeReady || !!working}
            read={() => call("clauseSelection")}
            append={async (selection, text) => {
              setWorking("Insertion de la citation…");
              try {
                if (
                  readOnly ||
                  (await call("clauseSelection")) !== selection ||
                  live.current.draft.id !== draft.id ||
                  live.current.draft.matterId !== draft.matterId
                )
                  throw new Error(
                    "La sélection ou le document a changé. Sélectionnez le passage et rouvrez la recherche.",
                  );
                const html = text
                  .split(/\r?\n/)
                  .map((line) => {
                    const p = document.createElement("p");
                    p.textContent = line;
                    return p.outerHTML;
                  })
                  .join("");
                if ((await call("append", html)) !== true)
                  throw new Error("Euro-Office n’a pas confirmé l’insertion.");
                onChange(live.current.draft);
              } finally {
                setWorking("");
              }
            }}
          />
        )}
        {!readOnly && draft.matterId && (
          <CompanyUse
            key={draft.matterId}
            matterId={draft.matterId}
            disabled={!bridgeReady || !!working}
            onUse={async (text) => {
              if (live.current.draft.matterId !== draft.matterId)
                throw new Error("Le dossier a changé. Rouvrez la fiche.");
              const p = document.createElement("p");
              p.textContent = text;
              setWorking("Insertion de la mention…");
              try {
                await call("append", p.outerHTML);
                onChange(live.current.draft);
              } finally {
                setWorking("");
              }
            }}
          />
        )}
        {!readOnly && (
          <CabinetMemory
            disabled={!bridgeReady || !!working}
            insert={async (text) => {
              const safe = text
                .split(/\r?\n/)
                .map((line) => {
                  const p = document.createElement("p");
                  p.textContent = line;
                  return p.outerHTML;
                })
                .join("");
              await call("append", safe);
              onChange(live.current.draft);
            }}
          />
        )}
        {!readOnly && !trial && (
          <PassageReview
            key={retry + "-" + questionId}
            draftId={savedDraft?.id}
            matterId={draft.matterId}
            busy={!!busy || !bridgeReady || !!working}
            answer={answer}
            selection={target}
            read={() => call("revisionSnapshot")}
            ask={(q, t) => {
              if (!writingSession || writingSession.aborted) return;
              setBatch(true);
              setTarget(undefined);
              setSelection("");
              live.current.onAsk(q, t);
            }}
            replace={async (edit) => {
              if (!writingSession || writingSession.aborted)
                throw new Error("Rouvrez le document et vérifiez le passage.");
              await replacePassage(edit);
            }}
            notices={notices}
            aliases={batch ? aliases : undefined}
            canSave={ready && !!draft.title.trim()}
            save={() => requestDownload("save")}
          />
        )}
        {!readOnly &&
          savedDraft?.matterId &&
          savedDraft.matterId === draft.matterId && (
            <WordNegotiation
              key={savedDraft.id}
              draftId={savedDraft.id}
              matterId={savedDraft.matterId}
              busy={!!busy || !bridgeReady || !!working}
              dirty={dirty}
              read={() => call("revisionSnapshot")}
              replace={replacePassage}
            />
          )}
        {legiOpen && (
          <Modal
            wide
            title="Insérer une citation LEGI"
            onClose={() => setLegiOpen(false)}
          >
            <LegiBrowser
              key={JSON.stringify([
                draft.id,
                draft.matterId,
                legiOpen,
                !!savedDraft,
              ])}
              editorDocumentId={legiOpen === "legacy" ? undefined : draft.id}
              temporary={!savedDraft}
              matterId={draft.matterId}
              onInsert={async (a) => {
                setWorking("Insertion de la citation…");
                try {
                  await call("append", markdownHtml(legiCitation(a)));
                  onChange(live.current.draft);
                } finally {
                  setWorking("");
                }
              }}
            />
          </Modal>
        )}
        {selection && (
          <div className="selection">
            <Quotes size={17} />
            <span>{selection.slice(0, 250)}</span>
          </div>
        )}
        <div className="writing-suggestions">
          {[
            "Clarifier la formulation",
            "Renforcer l’argumentation",
            "Relever les points à vérifier",
          ].map((s) => (
            <button
              key={s}
              disabled={readOnly}
              onClick={() => {
                setInstruction(s);
                instructionField.current?.focus();
              }}
            >
              {s}
              <ArrowUp size={14} />
            </button>
          ))}
        </div>
        {busy && <Busy text={busy} />}
        {answer && !batch && (
          <div className="writing-answer">
            <Markdown text={answer} />
            <WritingNotices notices={notices} />
            {selection && !target && (
              <p className="field-help">
                La sélection est ambiguë ou couvre plusieurs lignes. Choisissez
                les paragraphes dans « Réviser des passages » pour cibler le
                remplacement.
              </p>
            )}
            {onRestoreNames && (
              <button
                type="button"
                className="text-button"
                onClick={onRestoreNames}
              >
                Rétablir les noms dans la proposition
              </button>
            )}
            <button
              className="secondary"
              disabled={readOnly || !bridgeReady || !!working}
              onClick={async () => {
                if (!writingSession || writingSession.aborted) return;
                try {
                  setError("");
                  setWorking("Insertion de la proposition…");
                  if ((await call("append", markdownHtml(answer))) !== true)
                    throw new Error(
                      "Euro-Office n’a pas confirmé l’insertion.",
                    );
                  if (!writingSession.aborted) onChange(live.current.draft);
                } catch (e) {
                  if (!writingSession.aborted) setError((e as Error).message);
                } finally {
                  setWorking("");
                }
              }}
            >
              Ajouter à la fin du document
            </button>
          </div>
        )}
        {promptDraft.status}
        <form
          className="writing-input"
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <textarea
            aria-label="Instruction de rédaction"
            aria-describedby={trial ? "trial-editor-hint" : undefined}
            ref={instructionField}
            placeholder="Que souhaitez-vous améliorer ?"
            value={instruction}
            disabled={readOnly || !promptDraft.ready}
            onChange={(e) => setInstruction(e.target.value)}
          />
          <button
            className="primary"
            disabled={
              trial ||
              readOnly ||
              !!busy ||
              !!working ||
              !instruction.trim() ||
              !bridgeReady
            }
          >
            <ArrowUp size={16} />
            Envoyer
          </button>
          {trial ? (
            <small id="trial-editor-hint">
              Envoi à l’IA désactivé dans le cabinet d’essai.
            </small>
          ) : (
            !bridgeReady && (
              <small>
                {error && !ready
                  ? "L’assistant nécessite une connexion à Euro-Office."
                  : "Connexion de l’assistant à l’éditeur…"}
              </small>
            )
          )}
        </form>
      </aside>
    </div>
  );
}
