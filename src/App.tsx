import LegiBrowser from "./LegiBrowser";
import { legiCitation, type LegiArticle } from "../shared/legi";
import "./styles.css";
import AccountSettings from "./AccountSettings";
import Onboarding from "./Onboarding";
import type { Identity, OnboardingProgress } from "./types";
import {
  providerNames as names,
  providerIds,
  customProvider,
  defaultProviderUrls,
} from "../shared/providers";
import OpenlegiSettings from "./OpenlegiSettings";
import MatterNotebook from "./MatterNotebook";
import MatterNoteForm, { type NoteEditor } from "./MatterNoteForm";
import {
  newMatterNote,
  type MatterNote,
  type PiecePassage,
} from "../shared/matter-notes";
import PieceViewer from "./PieceViewer";
import DocumentHistory from "./DocumentHistory";
import MatterPieces from "./MatterPieces";
import MatterWorkList from "./MatterWorkList";
import WorkflowLibrary from "./WorkflowLibrary";
import {
  findWorkflow,
  workflowBrief,
  workflowOutline,
  type WorkflowRun,
  type PreparedWorkflow,
} from "../shared/workflows";
import {
  useEffect,
  useRef,
  useState,
  lazy,
  Suspense,
  type FormEvent,
} from "react";
import {
  Scales,
  House,
  FolderOpen,
  Plus,
  MagnifyingGlass,
  ArrowUp,
  ArrowRight,
  ArrowUpRight,
  Sparkle,
  FileText,
  FileMagnifyingGlass,
  PenNib,
  Files,
  ChatsCircle,
  BookOpen,
  GearSix,
  CaretDown,
  Paperclip,
  ShieldCheck,
  ClockCounterClockwise,
  LockSimple,
  Users,
  Key,
  CheckCircle,
  WarningCircle,
  Trash,
  DownloadSimple,
  X,
  SidebarSimple,
  LinkSimple,
  Lightning,
  Globe,
  Check,
  Stop,
  Buildings,
} from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { api, chat, uploadPiece } from "./api";
import type {
  Conversation,
  Draft,
  Matter,
  Message,
  Piece,
  Provider,
  State,
  Status,
} from "./types";
import { Busy, Empty, Markdown, Modal, Sources } from "./components";
import { markdownHtml } from "./markdown";
const Editor = lazy(() => import("./Editor"));

type Page =
  | "setup"
  | "templates"
  | "home"
  | "assistant"
  | "matters"
  | "documents"
  | "sources"
  | "settings"
  | "editor";
const tasks: {
  id: string;
  title: string;
  description: string;
  icon: Icon;
  prompt: string;
  tag: string;
}[] = [
  {
    id: "research",
    title: "Recherche juridique",
    description: "Explorez les textes et la jurisprudence, sources à l’appui.",
    icon: MagnifyingGlass,
    prompt: "Quelle question juridique souhaitez-vous examiner ?",
    tag: "S’informer",
  },
  {
    id: "analysis",
    title: "Analyse contractuelle",
    description:
      "Identifiez les risques, comparez les clauses et les versions.",
    icon: FileMagnifyingGlass,
    prompt: "Ajoutez votre contrat et précisez les points à analyser…",
    tag: "Analyser",
  },
  {
    id: "contract",
    title: "Rédaction de contrats",
    description: "Construisez un projet adapté aux intérêts de votre client.",
    icon: PenNib,
    prompt:
      "Quel contrat souhaitez-vous rédiger ? Précisez les parties et l’objectif…",
    tag: "Rédiger",
  },
  {
    id: "procedure",
    title: "Actes de procédure",
    description: "Préparez vos assignations et documents de procédure.",
    icon: Scales,
    prompt:
      "Quel acte souhaitez-vous préparer ? Indiquez la juridiction et les faits…",
    tag: "Préparer",
  },
  {
    id: "response",
    title: "Réponse aux conclusions",
    description: "Structurez vos arguments face aux écritures adverses.",
    icon: ChatsCircle,
    prompt: "Ajoutez les conclusions adverses et décrivez votre position…",
    tag: "Argumenter",
  },
  {
    id: "summary",
    title: "Synthèse de dossier",
    description: "Retrouvez les faits essentiels et les pièces déterminantes.",
    icon: Files,
    prompt: "Ajoutez les pièces et précisez le type de synthèse attendu…",
    tag: "Comprendre",
  },
];
const empty: State = { matters: [], pieces: [], drafts: [], conversations: [] };
const formatDate = (date: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(
    new Date(date),
  );
const getPreference = (key: string, fallback: string) => {
  try {
    return localStorage.getItem(key) || fallback;
  } catch {
    return fallback;
  }
};
export default function App({
  identity,
  onIdentityChange,
  onLogout,
}: {
  identity: Identity;
  onIdentityChange: (v: Identity) => void;
  onLogout: () => Promise<void>;
}) {
  const readOnly = identity.workspace.role === "reader";
  const canManage = identity.workspace.role === "admin";
  const [page, setPage] = useState<Page>("home");
  const legiLoad = useRef(0);
  const [sourceMode, setSourceMode] = useState<"local" | "openlegi">("local");
  const [legiArticles, setLegiArticles] = useState<LegiArticle[]>([]);
  const [onboarding, setOnboarding] = useState<OnboardingProgress>();
  const [state, setState] = useState<State>(empty);
  const [status, setStatus] = useState<Status>();
  const [workflow, setWorkflow] = useState<WorkflowRun>();
  const [task, setTask] = useState(tasks[0]);
  const [prompt, setPrompt] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationId, setConversationId] = useState<string>();
  const [matterId, setMatterId] = useState("");
  const [selectedMatter, setSelectedMatter] = useState("");
  const [pieceIds, setPieceIds] = useState<string[]>([]);
  const [tempPieces, setTempPieces] = useState<Piece[]>([]);
  const [temporary, setTemporary] = useState(false);
  const [guided, setGuided] = useState(false);
  const [provider, setProvider] = useState<Provider>(
    providerIds.includes(getPreference("pt.provider", "openai") as Provider)
      ? (getPreference("pt.provider", "openai") as Provider)
      : "openai",
  );
  const [model, setModel] = useState(getPreference("pt.model.openai", ""));
  const scope = identity.workspace.kind === "team" ? "team" : "personal";
  const [busy, setBusy] = useState("");
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [modal, setModal] = useState<"matter" | "pieces" | null>(null);
  const [pieceView, setPieceView] = useState<Piece>();
  const [piecePage, setPiecePage] = useState<number>();
  const [historyDraft, setHistoryDraft] = useState<Draft>();
  const [editorRevision, setEditorRevision] = useState(0);
  const [noteEditor, setNoteEditor] = useState<NoteEditor>();
  const [notebookRevision, setNotebookRevision] = useState(0);
  const [highlight, setHighlight] = useState<PiecePassage>();
  const [attaching, setAttaching] = useState<MatterNote>();
  const [historyVersion, setHistoryVersion] = useState<string>();
  function openPiece(
    piece: Piece,
    page?: number,
    source?: PiecePassage,
    note?: MatterNote,
  ) {
    setHighlight(source);
    setAttaching(note);
    setPiecePage(page);
    setPieceView(piece);
  }
  const [deleting, setDeleting] = useState<{
    kind: string;
    id: string;
    label: string;
  }>();
  const [draft, setDraft] = useState<Draft>();
  const [editorAnswer, setEditorAnswer] = useState("");
  const [dirty, setDirty] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [settingsTab, setSettingsTab] = useState("ai");
  const [keyInput, setKeyInput] = useState("");
  const [baseUrlInput, setBaseUrlInput] = useState("");
  const isCustomProvider = customProvider(provider);
  const savedBaseUrl = status?.connections?.[provider]?.baseUrl;
  useEffect(() => {
    setBaseUrlInput(
      savedBaseUrl ||
        (provider === "ollama" || provider === "openwebui"
          ? defaultProviderUrls[provider]
          : ""),
    );
  }, [provider, savedBaseUrl]);
  const [models, setModels] = useState<{ id: string; name: string }[]>([]);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [sourceQuery, setSourceQuery] = useState("");
  const [sourceKind, setSourceKind] = useState("code");
  const [sourceCode, setSourceCode] = useState("Code civil");
  const [sourceResult, setSourceResult] = useState<any>();
  const [searching, setSearching] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | undefined>(undefined);
  const uploadTarget = useRef({
    matterId: "",
    temporary: false,
    attach: false,
  });
  const draftVersion = useRef(0);
  async function refresh() {
    const data = await api<State>("/state");
    setState(data);
  }
  async function refreshStatus() {
    setStatus(await api<Status>("/status"));
  }
  useEffect(() => {
    let alive = true;
    void api<OnboardingProgress>("/account/onboarding")
      .then((progress) => {
        if (!alive) return;
        setOnboarding(progress);
        if (progress.status === "active") setPage("setup");
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    Promise.all([refresh(), refreshStatus()]).catch((e) => setError(e.message));
    return () => {
      alive = false;
      abort.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    if (!dirty) return;
    const prevent = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [dirty]);
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);
  useEffect(() => {
    setModel(getPreference(`pt.model.${provider}`, ""));
    setModels([]);
    setKeyInput("");
    try {
      localStorage.setItem("pt.provider", provider);
    } catch {}
  }, [provider]);
  async function resumeSetup() {
    if (dirty) {
      setNotice(
        "Enregistrez le document ouvert avant de reprendre la configuration.",
      );
      return;
    }
    try {
      const saved = await api<OnboardingProgress>("/account/onboarding");
      setOnboarding(
        await api<OnboardingProgress>("/account/onboarding", {
          step: saved.step,
          status: "active",
        }),
      );
      navigate("setup");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function navigate(p: Page) {
    if (readOnly && (p === "assistant" || p === "templates")) {
      setNotice(
        "Votre rôle permet la consultation des dossiers et documents partagés.",
      );
      return;
    }
    setPage(p);
    setMobile(false);
    setError("");
  }
  function newSession(t = tasks[0], mid = "") {
    if (readOnly) {
      setNotice(
        "Votre rôle permet la consultation des dossiers et documents partagés.",
      );
      return;
    }
    if (busy) {
      setNotice("Terminez ou arrêtez la demande en cours.");
      return;
    }
    setWorkflow(undefined);
    setTask(t);
    setMessages([]);
    setConversationId(undefined);
    legiLoad.current++;
    setLegiArticles([]);
    setPrompt("");
    setMatterId(mid);
    setPieceIds(
      state.pieces.filter((p) => p.matterId === mid && mid).map((p) => p.id),
    );
    setTempPieces([]);
    setError("");
    navigate("assistant");
  }
  function switchTemporary() {
    if (busy || uploading) return;
    setWorkflow(undefined);
    setTemporary(!temporary);
    setMessages([]);
    setConversationId(undefined);
    legiLoad.current++;
    setLegiArticles([]);
    setTempPieces([]);
    setPieceIds([]);
    setPrompt("");
    setNotice(
      temporary
        ? "Nouvelle session avec conservation."
        : "Nouvelle session temporaire : aucun nouvel échange ni import ne sera conservé.",
    );
  }
  function loadConversation(c: Conversation) {
    if (busy) return;
    setTemporary(false);
    setWorkflow(c.workflow);
    setGuided(c.guided ?? false);
    setPrompt("");
    setMessages(c.messages);
    setTask(tasks.find((t) => t.title === c.task) || tasks[0]);
    setConversationId(c.id);
    setLegiArticles([]);
    const generation = ++legiLoad.current;
    void Promise.allSettled(
      (c.legiIds || []).map((id) => api<LegiArticle>(`/legi/articles/${id}`)),
    ).then((results) => {
      if (generation !== legiLoad.current) return;
      setLegiArticles(
        results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
      );
      if (results.some((r) => r.status === "rejected"))
        setNotice(
          "Certaines sources LEGI de cette conversation ne sont plus disponibles dans l’index.",
        );
    });
    setMatterId(c.matterId);
    setPieceIds(
      c.pieceIds ??
        state.pieces
          .filter((p) => p.matterId === c.matterId && c.matterId)
          .map((p) => p.id),
    );
    setTempPieces([]);
    navigate("assistant");
  }
  function prepareWork(value: PreparedWorkflow) {
    const template = findWorkflow(
      value.workflow.templateId,
      state.teamTemplates,
    )!;
    setWorkflow(value.workflow);
    setTask(tasks.find((t) => t.id === template.taskId) || tasks[0]);
    setMatterId(value.matterId);
    setTemporary(value.temporary);
    setGuided(value.guided);
    setMessages([]);
    setConversationId(undefined);
    legiLoad.current++;
    setLegiArticles([]);
    setTempPieces(value.temporaryPieces);
    setPieceIds(
      value.workflow.documentIds.filter(
        (id) => !value.temporaryPieces.some((p) => p.id === id),
      ),
    );
    setPrompt(
      `${value.guided ? "Propose un plan de travail pour" : "Prépare"} : ${template.title}. Appuie-toi sur ma fiche de préparation et les pièces sélectionnées.`,
    );
    navigate("assistant");
  }
  async function send(
    text = prompt,
    editorText?: string,
    fresh = false,
    override?: WorkflowRun,
  ) {
    if (readOnly || !text.trim() || busy) return;
    if (!status?.keys[provider]?.[scope] || !model) {
      setNotice(
        "Configurez votre connexion IA et choisissez un modèle pour commencer.",
      );
      setSettingsTab("ai");
      navigate("settings");
      return;
    }
    setError("");
    setBusy("Préparation de votre demande…");
    const controller = new AbortController();
    abort.current = controller;
    const history: Message[] =
      editorText !== undefined || fresh
        ? [{ role: "user", content: text }]
        : [
            ...(messages.at(-1)?.role === "user"
              ? messages.slice(0, -1)
              : messages),
            { role: "user", content: text },
          ];
    const currentWorkflow =
      editorText !== undefined || fresh ? undefined : override || workflow;
    const availableIds = [...pieceIds, ...tempPieces.map((p) => p.id)];
    const submittedWorkflow = currentWorkflow
      ? {
          ...currentWorkflow,
          documentIds: [
            ...currentWorkflow.documentIds.filter((id) =>
              availableIds.includes(id),
            ),
            ...availableIds.filter(
              (id) => !currentWorkflow.documentIds.includes(id),
            ),
          ],
        }
      : undefined;
    if (fresh) {
      setTask(tasks[0]);
      setWorkflow(undefined);
    } else if (editorText === undefined) setWorkflow(submittedWorkflow);
    if (editorText === undefined) {
      setMessages(history);
      setPrompt("");
      setPage("assistant");
    }
    try {
      await chat(
        {
          provider,
          model,
          scope,
          messages: history,
          task:
            editorText !== undefined
              ? "Amélioration d’un document juridique"
              : fresh
                ? tasks[0].title
                : task.title,
          guided: editorText !== undefined ? false : guided,
          temporary: editorText !== undefined ? true : temporary,
          matterId: editorText !== undefined ? draft?.matterId || "" : matterId,
          conversationId:
            editorText !== undefined || fresh ? undefined : conversationId,
          pieceIds: editorText !== undefined ? [] : pieceIds,
          legiIds: legiArticles.map((a) => a.id),
          temporaryPieces: editorText !== undefined ? [] : tempPieces,
          editorText,
          workflow: submittedWorkflow,
        },
        (event) => {
          if (event.type === "status") setBusy(event.text);
          if (event.type === "done") {
            if (editorText !== undefined)
              setEditorAnswer(event.message.content);
            else {
              setMessages([...history, event.message]);
              setConversationId(event.conversationId);
              if (!temporary) void refresh();
            }
          }
        },
        controller.signal,
      );
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError")
        setNotice("Demande arrêtée.");
      else setError(e instanceof Error ? e.message : "La demande a échoué.");
    } finally {
      setBusy("");
      abort.current = undefined;
    }
  }
  function importFiles(mid: string, temp: boolean, attach: boolean) {
    uploadTarget.current = { matterId: mid, temporary: temp, attach };
    fileInput.current?.click();
  }
  async function handleUpload(files: FileList | null) {
    if (readOnly || !files?.length) return;
    setUploading(true);
    setError("");
    const target = { ...uploadTarget.current };
    try {
      for (const file of Array.from(files)) {
        setNotice(`Import de ${file.name}…`);
        const p = await uploadPiece(file, target.matterId, target.temporary);
        if (target.temporary) setTempPieces((prev) => [...prev, p]);
        else if (target.attach) setPieceIds((prev) => [...prev, p.id]);
      }
      if (!target.temporary) await refresh();
      setNotice("Pièces importées. Le texte est prêt à être analysé.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  async function createDraft(
    content = "",
    title = "Nouveau document",
    mid = "",
    temporaryDraft = temporary,
  ) {
    if (readOnly) {
      setNotice("Votre rôle ne permet pas de créer un document.");
      return false;
    }
    if (
      dirty &&
      !window.confirm(
        "Le document en cours contient des modifications non enregistrées. Les abandonner pour ouvrir un autre document ?",
      )
    )
      return false;
    if (dirty && draft) {
      try {
        await api(`/office/drafts/${draft.id}/discard`, {});
      } catch (e) {
        setError((e as Error).message);
        return false;
      }
    }
    if (temporaryDraft && content) {
      setDraft({
        id: crypto.randomUUID(),
        title,
        html: markdownHtml(content),
        matterId: mid,
        updatedAt: new Date().toISOString(),
      });
      setDirty(true);
      setEditorAnswer("");
      navigate("editor");
      return true;
    }
    try {
      const d = await api<Draft>("/drafts", {
        title,
        html: content ? markdownHtml(content) : "",
        matterId: mid,
      });
      setDraft(d);
      setDirty(false);
      setEditorAnswer("");
      await refresh();
      navigate("editor");
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }
  async function officeDraftSaved(d: Draft) {
    setDraft(d);
    setDirty(false);
    setNotice("Document Euro-Office enregistré sur cette machine.");
    try {
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function openDraft(d: Draft) {
    if (
      dirty &&
      draft?.id !== d.id &&
      !window.confirm(
        "Abandonner les modifications non enregistrées du document en cours ?",
      )
    )
      return;
    if (dirty && draft && draft.id !== d.id) {
      try {
        await api(`/office/drafts/${draft.id}/discard`, {});
      } catch (e) {
        setError((e as Error).message);
        return;
      }
    }
    if (!dirty || draft?.id !== d.id) {
      draftVersion.current++;
      setDraft(d);
      setDirty(false);
      setEditorAnswer("");
    }
    navigate("editor");
  }
  async function createMatter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    try {
      const m = await api<Matter>("/matters", Object.fromEntries(f));
      await refresh();
      setModal(null);
      setSelectedMatter(m.id);
      navigate("matters");
      setNotice("Dossier créé.");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function saveKey() {
    setSettingsBusy(true);
    setError("");
    try {
      await api("/keys", {
        provider,
        key: isCustomProvider ? keyInput.trim() || undefined : keyInput,
        ...(isCustomProvider ? { baseUrl: baseUrlInput.trim() } : {}),
      });
      setKeyInput("");
      await refreshStatus();
      setNotice(
        isCustomProvider
          ? "Connexion enregistrée pour cet espace."
          : "Clé enregistrée et chiffrée pour cet espace.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSettingsBusy(false);
    }
  }
  async function fetchModels() {
    setSettingsBusy(true);
    setError("");
    try {
      const r = await api("/models", { provider, scope });
      setModels(r.models);
      setNotice(
        "Connexion validée. Choisissez un modèle de texte dans la liste.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSettingsBusy(false);
    }
  }
  async function searchSources(e: FormEvent) {
    e.preventDefault();
    if (!sourceQuery.trim() || !status?.openlegi.configured) return;
    setSearching(true);
    setError("");
    try {
      setSourceResult(
        await api("/openlegi/search", {
          query: sourceQuery,
          kind: sourceKind,
          code: sourceCode,
        }),
      );
      await refreshStatus();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSearching(false);
      await refreshStatus().catch(() => {});
    }
  }
  const currentMatter = state.matters.find((m) => m.id === selectedMatter);
  const attached = [
    ...state.pieces.filter((p) => pieceIds.includes(p.id)),
    ...tempPieces,
  ];
  const workflowTemplate =
    workflow && findWorkflow(workflow.templateId, state.teamTemplates);
  const pageTitles: Record<Page, string> = {
    setup: "Premiers pas",
    home: "Vue d’ensemble",
    templates: "Modèles juridiques",
    assistant: workflowTemplate?.title || task.title,
    matters: currentMatter?.title || "Mes dossiers",
    documents: "Mes documents",
    sources: "Sources juridiques",
    settings: "Paramètres",
    editor: "Atelier de rédaction",
  };
  const keyConfigured = status?.keys[provider]?.[scope];
  const aiSettings = (
    <>
      <div className="settings-intro">
        <h2>Votre IA, à votre adresse.</h2>
        <p>
          Connectez un fournisseur IA, votre serveur Ollama ou votre instance
          Open WebUI. L’espace personnel utilise ses propres accès ; le cabinet
          partage ceux configurés par son administrateur.
        </p>
      </div>
      <div className="provider-grid">
        {(Object.keys(names) as Provider[]).map((p) => (
          <button
            className={`provider-card ${provider === p ? "selected" : ""}`}
            key={p}
            disabled={settingsBusy}
            onClick={() => setProvider(p)}
          >
            <span className={`provider-monogram ${p}`}>
              {p === "openai" ? (
                <Sparkle size={24} />
              ) : p === "anthropic" ? (
                "A"
              ) : p === "mistral" ? (
                "M"
              ) : p === "ollama" ? (
                <Lightning size={24} />
              ) : (
                <Globe size={24} />
              )}
            </span>
            <strong>{names[p]}</strong>
            <span>
              {status?.keys[p]?.personal || status?.keys[p]?.team
                ? "Connexion configurée"
                : "À connecter"}
            </span>
            {provider === p && <CheckCircle size={19} weight="fill" />}
          </button>
        ))}
      </div>
      <section className="settings-panel">
        <h3>Connexion {names[provider]}</h3>
        <p>
          {scope === "team"
            ? "Connexion partagée avec tous les membres du cabinet."
            : "Connexion propre à votre espace personnel."}
        </p>
        {canManage ? (
          <>
            {isCustomProvider && (
              <>
                <label>
                  URL de l’API
                  <input
                    type="url"
                    autoComplete="off"
                    disabled={settingsBusy}
                    value={baseUrlInput}
                    onChange={(e) => setBaseUrlInput(e.target.value)}
                    placeholder={
                      provider === "ollama"
                        ? defaultProviderUrls.ollama
                        : defaultProviderUrls.openwebui
                    }
                  />
                </label>
                <p className="field-help">
                  {provider === "ollama"
                    ? "Ollama local : http://localhost:11434/v1, sans clé. Ollama Cloud : https://ollama.com/v1, avec votre clé."
                    : "Indiquez l’adresse d’Open WebUI suivie de /api. Créez votre clé dans Settings → Account ; les clés API doivent être activées par son administrateur."}{" "}
                  L’adresse est contactée depuis le serveur Peritumia. Dans
                  Docker, localhost désigne le conteneur.
                </p>
              </>
            )}
            <label>
              {provider === "ollama"
                ? "Clé API (facultative en local)"
                : "Clé API"}
              <input
                autoComplete="off"
                type="password"
                disabled={settingsBusy}
                placeholder={
                  (
                    isCustomProvider
                      ? status?.connections?.[provider]?.hasKey
                      : keyConfigured
                  )
                    ? "Une clé est configurée · saisir pour remplacer"
                    : "Saisissez votre clé API"
                }
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
              />
            </label>
            <p className="field-help">
              <LockSimple size={14} /> La clé est chiffrée sur le serveur. Elle
              n’est jamais renvoyée au navigateur.
            </p>
            {isCustomProvider && keyConfigured && (
              <p className="field-help">
                Laissez la clé vide pour conserver celle enregistrée à cette
                adresse. Pour utiliser Ollama sans clé après une connexion
                authentifiée, retirez la connexion puis recréez-la.
              </p>
            )}
          </>
        ) : (
          <p className="field-help">
            Les accès sont gérés par l’administrateur du cabinet.
          </p>
        )}
        <div className="button-row">
          {canManage && (
            <button
              className="primary"
              disabled={
                settingsBusy ||
                (isCustomProvider ? !baseUrlInput.trim() : !keyInput.trim())
              }
              onClick={() => void saveKey()}
            >
              {isCustomProvider
                ? "Enregistrer la connexion"
                : "Enregistrer la clé"}
            </button>
          )}
          <button
            className="secondary"
            disabled={!keyConfigured || settingsBusy}
            onClick={() => void fetchModels()}
          >
            Tester et lister les modèles
          </button>
          {canManage && keyConfigured && (
            <button
              className="danger-text"
              disabled={settingsBusy}
              onClick={() => {
                setSettingsBusy(true);
                api("/keys", { provider, remove: true })
                  .then(async () => {
                    setKeyInput("");
                    setModels([]);
                    await refreshStatus();
                  })
                  .catch((e) => setError(e.message))
                  .finally(() => setSettingsBusy(false));
              }}
            >
              {isCustomProvider ? "Retirer la connexion" : "Retirer la clé"}
            </button>
          )}
        </div>
        <hr />
        <label>
          Modèle de texte
          <input
            list="available-models"
            placeholder="Choisissez ou saisissez l’identifiant du modèle"
            value={model}
            onChange={(e) => {
              setModel(e.target.value);
              try {
                localStorage.setItem(`pt.model.${provider}`, e.target.value);
              } catch {}
            }}
          />
          <datalist id="available-models">
            {models.map((m) => (
              <option value={m.id} key={m.id}>
                {m.name}
              </option>
            ))}
          </datalist>
        </label>
        <p className="field-help">
          Choisissez un modèle de texte. Les recherches IA avec Openlegi
          nécessitent aussi la prise en charge des appels d’outils. Le test de
          connexion liste les modèles sans lancer de génération.
        </p>
        {settingsBusy && <Busy text="Vérification de la connexion…" />}
      </section>
    </>
  );
  function composer(home = false) {
    return (
      <div className={`composer ${home ? "home-composer" : ""}`}>
        {legiArticles.length > 0 && (
          <div
            className="legi-selected"
            aria-label="Sources LEGI sélectionnées"
          >
            <span>Sources LEGI ({legiArticles.length}/10)</span>
            {legiArticles.map((a) => (
              <button
                key={a.id}
                title="Retirer cette source"
                onClick={() =>
                  setLegiArticles((old) => old.filter((v) => v.id !== a.id))
                }
              >
                {a.title} · art. {a.num} ×
              </button>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send(prompt, undefined, home);
          }}
        >
          <textarea
            aria-label="Votre demande juridique"
            disabled={readOnly}
            placeholder={
              home
                ? "Posez votre question juridique ou décrivez votre besoin…"
                : task.prompt
            }
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                if (!busy && !uploading) void send(prompt, undefined, home);
              }
            }}
          />
          {attached.length > 0 && (
            <div className="attachment-chips">
              {attached.map((p) => (
                <span key={p.id}>
                  <FileText size={14} />
                  {p.name}
                  <button
                    type="button"
                    aria-label={`Retirer ${p.name}`}
                    onClick={() => {
                      setPieceIds((prev) => prev.filter((id) => id !== p.id));
                      setTempPieces((prev) =>
                        prev.filter((x) => x.id !== p.id),
                      );
                    }}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="composer-bottom">
            <div className="composer-controls">
              <button
                type="button"
                title="Joindre des pièces"
                aria-label="Joindre des pièces"
                className="icon-button"
                disabled={readOnly || uploading || !!busy}
                onClick={() => importFiles(matterId, temporary, true)}
              >
                <Paperclip size={21} />
              </button>
              <span className="separator" />
              <select
                aria-label="Fournisseur IA"
                value={provider}
                onChange={(e) => setProvider(e.target.value as Provider)}
                disabled={!!busy}
              >
                {providerIds.map((p) => (
                  <option key={p} value={p}>
                    {names[p]}
                  </option>
                ))}
              </select>
              <span
                className={`connection-dot ${keyConfigured ? "ready" : ""}`}
                title={
                  keyConfigured
                    ? "Connexion configurée"
                    : "Connexion à configurer"
                }
              />
            </div>
            <div className="composer-controls">
              <button
                type="button"
                disabled={!!busy || uploading}
                className={`temporary-button ${temporary ? "active" : ""}`}
                onClick={switchTemporary}
              >
                <ClockCounterClockwise size={15} />
                {temporary ? "Temporaire" : "Conservé"}
              </button>
              {busy ? (
                <button
                  type="button"
                  aria-label="Arrêter la réponse"
                  className="send-button"
                  onClick={() => abort.current?.abort()}
                >
                  <Stop size={18} />
                </button>
              ) : (
                <button
                  className="send-button"
                  aria-label="Envoyer la demande"
                  disabled={readOnly || !prompt.trim() || uploading}
                >
                  <ArrowUp size={21} />
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    );
  }
  return (
    <div className="app-shell">
      <input
        type="file"
        ref={fileInput}
        hidden
        multiple
        accept=".pdf,.docx,.txt,.md"
        onChange={(e) => void handleUpload(e.target.files)}
      />
      {mobile && (
        <div className="sidebar-scrim" onClick={() => setMobile(false)} />
      )}
      <aside
        aria-label="Navigation de l’espace de travail"
        className={`sidebar ${mobile ? "open" : ""}`}
      >
        <button
          className="brand"
          aria-label="Peritumia"
          onClick={() => navigate("home")}
        >
          <span className="brand-mark" aria-hidden="true">
            P
          </span>
          <span className="brand-name">Peritumia</span>
        </button>
        <div className="workspace-label">
          <span className="workspace-avatar">P</span>
          <div>
            {identity.workspace.name}
            <small>
              {scope === "team" ? "Cabinet" : "Individuel"} ·{" "}
              {readOnly
                ? "Lecture seule"
                : canManage
                  ? "Administrateur"
                  : "Éditeur"}
            </small>
          </div>
        </div>
        <button
          className="new-work"
          aria-label="Nouveau travail"
          title="Nouveau travail"
          disabled={readOnly || !!busy}
          onClick={() => newSession()}
        >
          <Plus size={18} />
          <span className="nav-text">Nouveau travail</span>
          <span className="new-work-arrow">↗</span>
        </button>
        <nav aria-label="Navigation principale">
          <span className="nav-label">ESPACE DE TRAVAIL</span>
          {(
            [
              { id: "home", label: "Vue d’ensemble", icon: House },
              { id: "assistant", label: "Assistant juridique", icon: Sparkle },
              { id: "templates", label: "Modèles juridiques", icon: Files },
              { id: "matters", label: "Mes dossiers", icon: FolderOpen },
              { id: "documents", label: "Mes documents", icon: FileText },
              { id: "sources", label: "Sources juridiques", icon: BookOpen },
            ] as { id: Page; label: string; icon: Icon }[]
          ).map((n) => (
            <button
              key={n.id}
              aria-label={n.label}
              title={n.label}
              className={page === n.id ? "active" : ""}
              aria-current={page === n.id ? "page" : undefined}
              onClick={() => {
                if (n.id === "matters") setSelectedMatter("");
                navigate(n.id);
              }}
            >
              <n.icon size={19} weight="regular" />
              <span className="nav-text">{n.label}</span>
              {n.id === "matters" && state.matters.length > 0 && (
                <span className="nav-count">{state.matters.length}</span>
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-history">
          <span className="nav-label">TRAVAUX RÉCENTS</span>
          {state.conversations.slice(0, 4).map((c) => (
            <button key={c.id} onClick={() => loadConversation(c)}>
              <ChatsCircle size={15} />
              <span>{c.title}</span>
            </button>
          ))}
          {!state.conversations.length && (
            <p>Vos conversations conservées apparaîtront ici.</p>
          )}
        </div>
        <div className="sidebar-bottom">
          <div className="local-note">
            <ShieldCheck size={20} />
            <div>
              Vos connexions IA<small>Avec vos propres clés API</small>
            </div>
          </div>
          <button
            aria-label="Paramètres"
            title="Paramètres"
            className={`settings-link ${page === "settings" ? "active" : ""}`}
            onClick={() => navigate("settings")}
          >
            <GearSix size={19} />
            <span className="nav-text">Paramètres</span>
          </button>
          <a
            href="/licence"
            target="_blank"
            rel="noopener noreferrer"
            className="settings-link"
            aria-label="Licence et sources (nouvel onglet)"
            title="Licence et sources (nouvel onglet)"
          >
            <Scales size={19} aria-hidden="true" />
            <span className="nav-text">Licence et sources</span>
          </a>
          <button
            className="profile account-profile"
            aria-label="Mon compte"
            onClick={() => {
              setSettingsTab("team");
              navigate("settings");
            }}
          >
            <div className="profile-avatar">P</div>
            <div>
              {identity.user.name}
              <small>{identity.user.email}</small>
            </div>
            <span className="test-badge">TEST</span>
          </button>
        </div>
      </aside>
      <main
        className={`main ${page === "editor" ? "editor-page" : page === "assistant" ? "assistant-main" : ""}`}
      >
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="mobile-menu icon-button"
              aria-label="Ouvrir le menu"
              onClick={() => setMobile(true)}
            >
              <SidebarSimple size={22} />
            </button>
            <span>Espace de travail</span>
            <span className="slash">/</span>
            <strong>{pageTitles[page]}</strong>
          </div>
          <div className="topbar-actions">
            <button
              className="top-search"
              onClick={() => {
                setSelectedMatter("");
                navigate("matters");
              }}
            >
              <MagnifyingGlass size={17} />
              <span>Rechercher un dossier</span>
            </button>
            <span className="top-divider" />
            <span className="local-pill">
              <span />
              Mode test
            </span>
          </div>
        </header>
        {readOnly && (
          <div className="read-only-notice">
            Lecture seule · Vous pouvez consulter et exporter les documents
            partagés du cabinet.
          </div>
        )}
        {notice && (
          <div className="toast" role="status">
            <CheckCircle size={19} />
            {notice}
            <button
              aria-label="Fermer la notification"
              onClick={() => setNotice("")}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {error && (
          <div className="error-banner" role="alert">
            <WarningCircle size={19} />
            <span>{error}</span>
            <button
              className="icon-button"
              aria-label="Fermer l’erreur"
              onClick={() => setError("")}
            >
              <X size={17} />
            </button>
          </div>
        )}
        {uploading && (
          <div className="upload-banner">
            <Busy text="Extraction du document en cours. Les scans peuvent demander plusieurs minutes…" />
          </div>
        )}
        {page === "setup" && onboarding && (
          <Onboarding
            identity={identity}
            progress={onboarding}
            onProgress={setOnboarding}
            onIdentityChange={onIdentityChange}
            status={status}
            aiPanel={aiSettings}
            connectionBusy={settingsBusy}
            onOpenlegiChange={(openlegi) =>
              setStatus((old) => (old ? { ...old, openlegi } : old))
            }
            onClose={() => navigate("home")}
            onDocument={(document) => {
              setDraft(document);
              setDirty(false);
              setTemporary(false);
              setEditorAnswer("");
              void refresh().catch((e) => setError(e.message));
              navigate("editor");
            }}
          />
        )}
        {page === "home" && (
          <div className="home-content">
            <div className="home-intro">
              <div>
                <div className="eyebrow">L’ESPACE DE VOTRE PRATIQUE</div>
                <h1>
                  Votre expertise,
                  <br />
                  augmentée.
                </h1>
              </div>
              <div className="intro-context">
                <p>
                  Un même espace pour vos recherches, vos dossiers et vos écrits
                  juridiques.
                </p>
                <span>
                  <BookOpen size={14} />
                  Droit français · Sources Openlegi
                </span>
              </div>
            </div>
            {onboarding?.status !== "completed" && (
              <div className="setup-invitation">
                <div>
                  <strong>Bienvenue dans votre espace</strong>
                  <p>Connectez vos services et créez votre premier document.</p>
                </div>
                <button
                  className="secondary"
                  onClick={() => void resumeSetup()}
                >
                  Reprendre la configuration
                </button>
              </div>
            )}
            {composer(true)}
            <div className="composer-caption">
              <ShieldCheck size={14} />
              <span>
                {temporary
                  ? "Session temporaire · aucun nouvel échange conservé"
                  : "Espace local · configurez une connexion IA pour obtenir des réponses"}
              </span>
              <button
                onClick={() => {
                  setSettingsTab("ai");
                  navigate("settings");
                }}
              >
                Configurer mon IA
                <ArrowRight size={13} />
              </button>
            </div>
            <div className="section-heading">
              <div>
                <h2>Vos outils juridiques</h2>
                <p>De la recherche au document final.</p>
              </div>
              <button
                className="text-button"
                onClick={() => navigate("templates")}
              >
                Parcourir les modèles <ArrowRight size={15} />
              </button>
            </div>
            <div className="tool-grid">
              {tasks.map((t) => (
                <button
                  className="tool-card"
                  key={t.id}
                  onClick={() => newSession(t)}
                >
                  <span className="tool-icon">
                    <t.icon size={23} weight="regular" />
                  </span>
                  <div className="tool-copy">
                    <h3>{t.title}</h3>
                    <p>{t.description}</p>
                  </div>
                  <ArrowUpRight className="tool-arrow" size={18} />
                </button>
              ))}
            </div>
            <div className="home-bottom">
              <section className="recent-section">
                <div className="section-heading compact">
                  <h2>Vos dossiers récents</h2>
                  <button
                    className="text-button"
                    onClick={() => {
                      setSelectedMatter("");
                      navigate("matters");
                    }}
                  >
                    Tout voir
                    <ArrowRight size={14} />
                  </button>
                </div>
                {state.matters.length ? (
                  state.matters.slice(0, 3).map((m) => (
                    <button
                      className="recent-row"
                      key={m.id}
                      onClick={() => {
                        setSelectedMatter(m.id);
                        navigate("matters");
                      }}
                    >
                      <span className="folder-tile">
                        <FolderOpen size={20} />
                      </span>
                      <span>
                        <strong>{m.title}</strong>
                        <small>
                          {m.client} · {m.area}
                        </small>
                      </span>
                      <ArrowUpRight size={16} />
                    </button>
                  ))
                ) : (
                  <div className="first-matter">
                    <FolderOpen size={27} weight="light" />
                    <div>
                      <strong>Votre premier dossier commence ici.</strong>
                      <p>Rassemblez les pièces, les échanges et les actes.</p>
                    </div>
                    <button
                      aria-label="Créer mon premier dossier"
                      disabled={readOnly}
                      onClick={() => setModal("matter")}
                    >
                      <Plus size={19} />
                    </button>
                  </div>
                )}
              </section>
              <section className="openlegi-card">
                <div className="openlegi-heading">
                  <BookOpen size={21} />
                  <span>À la source du droit.</span>
                  <span
                    className={`connection-dot ${status?.openlegi.connected ? "ready" : ""}`}
                  />
                </div>
                <p>
                  Les sources officielles Légifrance,
                  <br />
                  accessibles grâce à Openlegi.
                </p>
                <button onClick={() => navigate("sources")}>
                  Explorer les sources
                  <ArrowUpRight size={16} />
                </button>
                <small>
                  {status?.openlegi.connected
                    ? `${status.openlegi.tools} outils Openlegi disponibles`
                    : status?.openlegi.configured
                      ? "Connexion Openlegi à vérifier"
                      : "Ajoutez votre connexion Openlegi"}
                </small>
              </section>
            </div>
            <footer className="page-footer">
              <span>Peritumia</span>
              <span>Environnement local · version de test</span>
            </footer>
          </div>
        )}
        {page === "templates" && (
          <WorkflowLibrary
            custom={state.teamTemplates ?? []}
            manageTemplates={canManage && identity.workspace.kind === "team"}
            onPublish={(template) =>
              setState((old) => ({
                ...old,
                teamTemplates: [
                  template,
                  ...(old.teamTemplates ?? []).filter(
                    (t) => t.id !== template.id,
                  ),
                ],
              }))
            }
            matters={state.matters}
            pieces={state.pieces}
            defaultMatterId={selectedMatter || matterId}
            disabled={!!busy || uploading}
            onPrepare={prepareWork}
            onImport={async (file, mid, temp) => {
              const piece = await uploadPiece(file, mid, temp);
              if (!temp) await refresh();
              return piece;
            }}
            onOutline={async (value) => {
              const title = findWorkflow(
                value.workflow.templateId,
                state.teamTemplates,
              )!.title;
              if (
                !(await createDraft(
                  workflowOutline(value.workflow, state.teamTemplates),
                  `${title} — trame`,
                  value.matterId,
                  value.temporary,
                ))
              )
                throw new Error(
                  "La trame n’a pas été ouverte. Votre préparation est conservée dans ce formulaire.",
                );
            }}
          />
        )}
        {page === "assistant" && (
          <div className="assistant-page">
            <div className="assistant-scroll">
              <div className="assistant-top">
                <div>
                  <span className="eyebrow">ATELIER JURIDIQUE</span>
                  <h1>{workflowTemplate?.title || task.title}</h1>
                </div>
                <button
                  className="secondary"
                  disabled={!!busy}
                  onClick={() => newSession(task, matterId)}
                >
                  <Plus size={16} />
                  Nouvelle session
                </button>
              </div>
              <div className="session-options">
                <label>
                  <FolderOpen size={16} />
                  <select
                    aria-label="Dossier de la conversation"
                    disabled={!!busy || messages.length > 0}
                    value={matterId}
                    onChange={(e) => {
                      setMatterId(e.target.value);
                      setPieceIds(
                        state.pieces
                          .filter(
                            (p) =>
                              p.matterId === e.target.value && e.target.value,
                          )
                          .map((p) => p.id),
                      );
                    }}
                  >
                    <option value="">Travail sans dossier</option>
                    {state.matters.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="segmented">
                  <button
                    className={!guided ? "selected" : ""}
                    onClick={() => setGuided(false)}
                    disabled={!!busy}
                  >
                    Mode direct
                  </button>
                  <button
                    className={guided ? "selected" : ""}
                    onClick={() => setGuided(true)}
                    disabled={!!busy}
                  >
                    Mode guidé
                  </button>
                </div>
                <button
                  className="text-button"
                  disabled={!!busy}
                  onClick={() => setModal("pieces")}
                >
                  <Paperclip size={15} />
                  {attached.length} pièce{attached.length > 1 ? "s" : ""}
                </button>
              </div>
              {workflow && workflowTemplate && (
                <div className="workflow-context">
                  <div>
                    <span className="eyebrow">FICHE DE PRÉPARATION</span>
                    <strong>{workflowTemplate.title}</strong>
                    <span>
                      {guided
                        ? workflow.planApproved
                          ? "Plan validé · production"
                          : "Plan à valider"
                        : "Premier projet"}
                    </span>
                  </div>
                  <details>
                    <summary>Consulter les faits et les pièces</summary>
                    <Markdown
                      text={workflowBrief(workflow, state.teamTemplates)}
                    />
                    <ol>
                      {[
                        ...workflow.documentIds.filter((id) =>
                          attached.some((p) => p.id === id),
                        ),
                        ...attached
                          .map((p) => p.id)
                          .filter((id) => !workflow.documentIds.includes(id)),
                      ].map((id, i) => (
                        <li key={id}>
                          {workflow.templateId === "comparaison-contrats"
                            ? `Version ${i === 0 ? "A — référence" : "B — à comparer"} : `
                            : ""}
                          {attached.find((p) => p.id === id)?.name}
                        </li>
                      ))}
                    </ol>
                  </details>
                </div>
              )}
              <div className="conversation">
                {!messages.length && (
                  <div className="conversation-welcome">
                    <span className="welcome-icon">
                      <task.icon size={36} weight="light" />
                    </span>
                    <h2>
                      {guided
                        ? "Construisons votre raisonnement."
                        : "Par où commençons-nous ?"}
                    </h2>
                    <p>
                      {guided
                        ? "L’assistant précise les faits, propose un plan et attend votre validation avant la rédaction."
                        : task.description}
                    </p>
                    <div className="starter-prompts">
                      {(task.id === "research"
                        ? [
                            "Identifier les textes applicables à ma situation",
                            "Rechercher une jurisprudence sur une question précise",
                          ]
                        : [
                            "Commencer à partir de mes pièces",
                            "M’aider à structurer mon travail",
                          ]
                      ).map((s) => (
                        <button key={s} onClick={() => setPrompt(s)}>
                          {s}
                          <ArrowUpRight size={16} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {messages.map((m, i) => (
                  <article className={`message ${m.role}`} key={i}>
                    <div className="message-avatar">
                      {m.role === "user" ? "MO" : <Scales size={18} />}
                    </div>
                    <div className="message-body">
                      <span className="message-author">
                        {m.role === "user" ? "Vous" : "Peritumia"}
                        {m.role === "assistant" && m.provider && (
                          <small>{names[m.provider]}</small>
                        )}
                      </span>
                      <Markdown
                        text={m.content}
                        pieceReferences={
                          m.pieceReferences ??
                          attached.map((p) => ({
                            id: p.id,
                            name: p.name,
                            pages: p.pages.map((page) => page.number),
                          }))
                        }
                        availablePieceIds={[...state.pieces, ...tempPieces].map(
                          (p) => p.id,
                        )}
                        onCitation={(id, page) => {
                          const piece = [...state.pieces, ...tempPieces].find(
                            (p) => p.id === id,
                          );
                          if (piece) openPiece(piece, page);
                        }}
                      />
                      {m.sources && <Sources sources={m.sources} />}{" "}
                      {m.role === "assistant" && (
                        <div className="message-actions">
                          <button
                            onClick={() =>
                              void navigator.clipboard
                                .writeText(m.content)
                                .then(() => setNotice("Réponse copiée."))
                                .catch(() =>
                                  setError(
                                    "Copie impossible dans ce navigateur.",
                                  ),
                                )
                            }
                          >
                            <Files size={14} />
                            Copier
                          </button>
                          <button
                            onClick={() =>
                              void createDraft(
                                m.content,
                                workflowTemplate?.title || task.title,
                                matterId,
                              )
                            }
                          >
                            <PenNib size={14} />
                            Ouvrir dans l’éditeur
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
                {guided &&
                  workflow &&
                  !workflow.planApproved &&
                  messages.at(-1)?.role === "assistant" && (
                    <button
                      className="primary workflow-approve"
                      disabled={!!busy}
                      onClick={() => {
                        void send(
                          "Je valide le plan proposé. Produis maintenant le livrable complet en signalant les informations restant à compléter.",
                          undefined,
                          false,
                          { ...workflow, planApproved: true },
                        );
                      }}
                    >
                      <CheckCircle size={18} />
                      {workflowTemplate?.kind === "analysis"
                        ? "Valider le plan et lancer l’analyse"
                        : "Valider le plan et rédiger"}
                    </button>
                  )}
                {busy && <Busy text={busy} />}
                <div ref={bottom} />
              </div>
            </div>
            <div className="assistant-composer">
              {composer()}
              <p className="input-hint">
                {temporary
                  ? "Session temporaire : échanges et nouveaux imports non enregistrés."
                  : "Les échanges sont conservés localement après chaque réponse."}{" "}
                Les projets doivent être relus.
              </p>
            </div>
          </div>
        )}
        {page === "matters" && (
          <div className="standard-content">
            <div className="page-heading">
              <div>
                <span className="eyebrow">VOTRE PRATIQUE, ORGANISÉE</span>
                <h1>{currentMatter ? currentMatter.title : "Mes dossiers"}</h1>
                <p>
                  {currentMatter
                    ? `${currentMatter.reference} · ${currentMatter.client} · ${currentMatter.area}`
                    : "Les pièces, les analyses et les actes. Au même endroit."}
                </p>
              </div>
              <button
                className="primary"
                disabled={readOnly}
                onClick={() =>
                  currentMatter
                    ? newSession(tasks[0], currentMatter.id)
                    : setModal("matter")
                }
              >
                <Plus size={17} />
                {currentMatter
                  ? "Travailler sur ce dossier"
                  : "Nouveau dossier"}
              </button>
            </div>
            {!currentMatter ? (
              <>
                <div className="list-controls">
                  <label className="search-input">
                    <MagnifyingGlass size={18} />
                    <input
                      aria-label="Rechercher un dossier"
                      placeholder="Rechercher par client, titre ou matière…"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    />
                  </label>
                  <span>
                    {state.matters.length} dossier
                    {state.matters.length > 1 ? "s" : ""}
                  </span>
                </div>
                {!state.matters.length ? (
                  <Empty
                    title="Ouvrez votre premier dossier"
                    description="Un dossier rassemble le contexte client, les pièces et tous les travaux associés."
                    action={
                      <button
                        className="primary"
                        disabled={readOnly}
                        onClick={() => setModal("matter")}
                      >
                        <Plus size={16} />
                        Créer un dossier
                      </button>
                    }
                  />
                ) : (
                  <div className="matter-list">
                    {state.matters
                      .filter((m) =>
                        `${m.title} ${m.client} ${m.area}`
                          .toLowerCase()
                          .includes(filter.toLowerCase()),
                      )
                      .map((m) => (
                        <button
                          key={m.id}
                          className="matter-row"
                          onClick={() => setSelectedMatter(m.id)}
                        >
                          <span className="folder-tile">
                            <FolderOpen size={25} weight="duotone" />
                          </span>
                          <div>
                            <small>{m.reference}</small>
                            <h3>{m.title}</h3>
                            <p>{m.client}</p>
                          </div>
                          <span className="area-badge">{m.area}</span>
                          <span className="row-meta">
                            {
                              state.pieces.filter((p) => p.matterId === m.id)
                                .length
                            }{" "}
                            pièces
                          </span>
                          <span className="row-meta">
                            {formatDate(m.updatedAt)}
                          </span>
                          <ArrowUpRight size={18} />
                        </button>
                      ))}
                    {state.matters.length > 0 &&
                      !state.matters.some((m) =>
                        `${m.title} ${m.client} ${m.area}`
                          .toLowerCase()
                          .includes(filter.toLowerCase()),
                      ) && (
                        <Empty
                          title="Aucun dossier trouvé"
                          description="Essayez un autre nom ou une autre matière."
                        />
                      )}
                  </div>
                )}
              </>
            ) : (
              <>
                <button
                  className="text-button back-button"
                  onClick={() => setSelectedMatter("")}
                >
                  ← Tous les dossiers
                </button>
                <div className="matter-info">
                  <span>
                    <LockSimple size={16} />
                    {currentMatter.visibility === "private"
                      ? "Privé"
                      : "Partagé avec le cabinet"}
                  </span>
                  <span>Accès limité aux membres autorisés de cet espace</span>
                  <button
                    className="danger-text"
                    disabled={readOnly}
                    onClick={() =>
                      setDeleting({
                        kind: "matters",
                        id: currentMatter.id,
                        label: "ce dossier et tous ses travaux",
                      })
                    }
                  >
                    <Trash size={15} />
                    Supprimer le dossier
                  </button>
                </div>
                <MatterPieces
                  key={`pieces-${currentMatter.id}`}
                  matter={currentMatter}
                  pieces={state.pieces.filter(
                    (p) => p.matterId === currentMatter.id,
                  )}
                  readOnly={readOnly}
                  uploading={uploading}
                  onImport={() => importFiles(currentMatter.id, false, false)}
                  onOpen={openPiece}
                  onDelete={(p) =>
                    setDeleting({
                      kind: "pieces",
                      id: p.id,
                      label: p.label || p.name,
                    })
                  }
                  onChange={(piece) =>
                    setState((old) => ({
                      ...old,
                      pieces: [
                        piece,
                        ...old.pieces.filter((p) => p.id !== piece.id),
                      ],
                    }))
                  }
                />
                <MatterNotebook
                  key={"notes-" + currentMatter.id}
                  matterId={currentMatter.id}
                  pieces={state.pieces.filter(
                    (p) => p.matterId === currentMatter.id,
                  )}
                  drafts={state.drafts.filter(
                    (d) => d.matterId === currentMatter.id,
                  )}
                  refreshKey={notebookRevision}
                  readOnly={readOnly}
                  onEdit={setNoteEditor}
                  onPiece={openPiece}
                  onVersion={(d, id) => {
                    setHistoryVersion(id);
                    setHistoryDraft(d);
                  }}
                />
                <MatterWorkList
                  custom={state.teamTemplates}
                  key={currentMatter.id}
                  drafts={state.drafts.filter(
                    (d) => d.matterId === currentMatter.id,
                  )}
                  conversations={state.conversations.filter(
                    (c) => c.matterId === currentMatter.id,
                  )}
                  onDraft={openDraft}
                  onConversation={loadConversation}
                  onCreate={() =>
                    void createDraft("", "Nouveau document", currentMatter.id)
                  }
                  onModel={() => navigate("templates")}
                />
              </>
            )}
          </div>
        )}
        {page === "documents" && (
          <div className="standard-content">
            <div className="page-heading">
              <div>
                <span className="eyebrow">DE L’IDÉE À L’ACTE</span>
                <h1>Mes documents</h1>
                <p>Rédigez, affinez et exportez vos projets.</p>
              </div>
              <button
                className="primary"
                disabled={readOnly}
                onClick={() => void createDraft()}
              >
                <Plus size={17} />
                Nouveau document
              </button>
            </div>
            {dirty && draft && (
              <button
                className="unsaved-row"
                onClick={() => navigate("editor")}
              >
                <PenNib size={18} />
                Reprendre « {draft.title} » — modifications non enregistrées
                <ArrowRight size={16} />
              </button>
            )}
            {state.drafts.length ? (
              <div className="document-grid">
                {state.drafts.map((d) => (
                  <div className="document-card" key={d.id}>
                    <button
                      className="document-preview"
                      onClick={() => {
                        openDraft(d);
                      }}
                    >
                      <div>
                        <FileText size={30} weight="thin" />
                        <span>DOCUMENT DE TRAVAIL</span>
                        <h3>{d.title}</h3>
                        <p className="document-excerpt">
                          {d.html
                            .replace(/<[^>]*>/g, " ")
                            .replace(/&nbsp;/g, " ")
                            .trim() ||
                            "Votre document est prêt pour la rédaction."}
                        </p>
                      </div>
                    </button>
                    <div className="document-card-footer">
                      <div>
                        <strong>{d.title}</strong>
                        <small>
                          {state.matters.find((m) => m.id === d.matterId)
                            ?.title || "Sans dossier"}{" "}
                          · {formatDate(d.updatedAt)}
                        </small>
                      </div>
                      <button
                        className="icon-button"
                        aria-label={`Historique de ${d.title}`}
                        title="Historique du document"
                        onClick={() => setHistoryDraft(d)}
                      >
                        <ClockCounterClockwise size={17} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Supprimer ${d.title}`}
                        disabled={readOnly}
                        onClick={() =>
                          setDeleting({
                            kind: "drafts",
                            id: d.id,
                            label: d.title,
                          })
                        }
                      >
                        <Trash size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <Empty
                title="Votre prochain acte commence ici"
                description="Créez un document libre ou ouvrez une réponse de l’assistant dans l’éditeur."
                action={
                  <button
                    className="primary"
                    disabled={readOnly}
                    onClick={() => void createDraft()}
                  >
                    <PenNib size={17} />
                    Commencer à rédiger
                  </button>
                }
              />
            )}
          </div>
        )}
        {draft && (
          <div hidden={page !== "editor"}>
            <div className="draft-banner">
              <span>
                {dirty
                  ? "Modifications non enregistrées"
                  : "Document enregistré"}
              </span>
              {dirty && temporary && (
                <span>Enregistrer conservera ce document localement.</span>
              )}
            </div>
            <Suspense fallback={<Busy text="Ouverture de l’éditeur…" />}>
              <Editor
                role={identity.workspace.role}
                readOnly={readOnly}
                key={`${draft.id}:${editorRevision}`}
                onHistory={() => setHistoryDraft(draft)}
                historyAvailable={state.drafts.some((d) => d.id === draft.id)}
                draft={draft}
                matters={state.matters}
                onChange={(d) => {
                  draftVersion.current++;
                  setDraft(d);
                  setDirty(true);
                }}
                onSaved={(d) => void officeDraftSaved(d)}
                onAsk={(q, t) => void send(q, t)}
                busy={busy}
                answer={editorAnswer}
              />
            </Suspense>
          </div>
        )}
        {page === "sources" && (
          <div className="standard-content sources-page">
            <div className="page-heading">
              <div>
                <span className="eyebrow">LE DROIT À LA SOURCE</span>
                <h1>Sources juridiques</h1>
                <p>
                  Consultez la bibliothèque LEGI locale ou interrogez Openlegi.
                  Aucune clé IA n’est nécessaire.
                </p>
              </div>
              <span
                className={`status-badge ${status?.openlegi.connected ? "connected" : ""}`}
              >
                <span />
                {sourceMode === "local"
                  ? "LEGI · bibliothèque locale"
                  : status?.openlegi.connected
                    ? "Openlegi connecté"
                    : status?.openlegi.configured
                      ? "Connexion à vérifier"
                      : "Connexion personnelle requise"}
              </span>
            </div>
            <div className="source-tabs" aria-label="Source documentaire">
              <button
                aria-pressed={sourceMode === "local"}
                onClick={() => setSourceMode("local")}
              >
                Bibliothèque LEGI locale
              </button>
              <button
                aria-pressed={sourceMode === "openlegi"}
                onClick={() => setSourceMode("openlegi")}
              >
                Openlegi en ligne
              </button>
            </div>
            {legiArticles.length > 0 && (
              <button
                className="secondary"
                onClick={() => navigate("assistant")}
              >
                Continuer avec l’assistant · {legiArticles.length} source(s)
                LEGI
              </button>
            )}
            {sourceMode === "local" ? (
              <LegiBrowser
                readOnly={readOnly}
                selectedIds={legiArticles.map((a) => a.id)}
                onSelect={(a) =>
                  setLegiArticles((old) =>
                    old.some((v) => v.id === a.id)
                      ? old
                      : [...old, a].slice(0, 10),
                  )
                }
                onCreate={(a) =>
                  void createDraft(
                    legiCitation(a),
                    `Citation — ${a.title}, article ${a.num}`,
                    matterId,
                  )
                }
              />
            ) : (
              <>
                {!status?.openlegi.configured && (
                  <div className="sources-connection-prompt">
                    <div>
                      <h2>Connectez votre compte Openlegi</h2>
                      <p>
                        Chaque utilisateur ajoute sa propre connexion MCP. Aucun
                        accès partagé n’est fourni par Peritumia.
                      </p>
                    </div>
                    <button
                      className="primary"
                      onClick={() => {
                        setSettingsTab("data");
                        navigate("settings");
                      }}
                    >
                      Configurer Openlegi
                    </button>
                  </div>
                )}
                <form className="source-search" onSubmit={searchSources}>
                  <div className="source-filters">
                    <label>
                      Fonds documentaire
                      <select
                        value={sourceKind}
                        onChange={(e) => setSourceKind(e.target.value)}
                      >
                        <option value="code">Codes juridiques</option>
                        <option value="judicial">
                          Jurisprudence judiciaire
                        </option>
                        <option value="administrative">
                          Jurisprudence administrative
                        </option>
                        <option value="collective">
                          Conventions collectives
                        </option>
                        <option value="jorf">Journal officiel</option>
                      </select>
                    </label>
                    {sourceKind === "code" && (
                      <label>
                        Code
                        <input
                          aria-label="Nom du code"
                          value={sourceCode}
                          onChange={(e) => setSourceCode(e.target.value)}
                          list="codes"
                        />
                        <datalist id="codes">
                          {[
                            "Code civil",
                            "Code du travail",
                            "Code de procédure civile",
                            "Code pénal",
                            "Code de commerce",
                            "Code de justice administrative",
                          ].map((c) => (
                            <option key={c}>{c}</option>
                          ))}
                        </datalist>
                      </label>
                    )}
                  </div>
                  <div className="source-query">
                    <MagnifyingGlass size={21} />
                    <input
                      aria-label="Recherche Openlegi"
                      placeholder="Une notion juridique, une expression, des mots-clés…"
                      value={sourceQuery}
                      onChange={(e) => setSourceQuery(e.target.value)}
                    />
                    <button
                      className="primary"
                      disabled={
                        searching ||
                        !sourceQuery.trim() ||
                        !status?.openlegi.configured
                      }
                    >
                      Rechercher
                      <ArrowRight size={16} />
                    </button>
                  </div>
                </form>
                {searching ? (
                  <Busy text="Consultation des sources officielles via Openlegi…" />
                ) : sourceResult ? (
                  <section className="source-results">
                    <div className="section-heading">
                      <h2>Résultats Openlegi</h2>
                      <span className="subtle-label">
                        RÉSULTATS BRUTS · NON SYNTHÉTISÉS PAR IA
                      </span>
                    </div>
                    <Sources sources={sourceResult.sources} />
                    <pre>{sourceResult.text}</pre>
                  </section>
                ) : (
                  <div className="sources-intro">
                    <BookOpen size={43} weight="thin" />
                    <h2>Des références que vous pouvez consulter.</h2>
                    <p>
                      Codes, décisions et textes officiels. Les résultats
                      conservent les métadonnées et les liens transmis par
                      Openlegi.
                    </p>
                    <div>
                      <span>Codes & textes</span>
                      <span>Jurisprudence</span>
                      <span>Conventions collectives</span>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
        {page === "settings" && (
          <div className="standard-content settings-page">
            <div className="page-heading">
              <div>
                <span className="eyebrow">VOTRE ESPACE, VOS CHOIX</span>
                <h1>Paramètres</h1>
                <p>Connectez vos services et adaptez votre environnement.</p>
                <button
                  className="secondary"
                  onClick={() => void resumeSetup()}
                >
                  Assistant de configuration
                </button>
              </div>
            </div>
            <div className="settings-tabs">
              {[
                { id: "ai", name: "Connexions IA", icon: Key },
                { id: "data", name: "Données & Openlegi", icon: ShieldCheck },
                { id: "team", name: "Compte & équipe", icon: Users },
              ].map((t) => (
                <button
                  key={t.id}
                  className={settingsTab === t.id ? "active" : ""}
                  onClick={() => setSettingsTab(t.id)}
                >
                  <t.icon size={17} />
                  {t.name}
                </button>
              ))}
            </div>
            {settingsTab === "ai" && aiSettings}
            {settingsTab === "data" && (
              <>
                <OpenlegiSettings
                  canManage={canManage}
                  team={scope === "team"}
                  status={status?.openlegi}
                  onChange={(openlegi) => {
                    setStatus((current) =>
                      current ? { ...current, openlegi } : current,
                    );
                    setSourceResult(undefined);
                  }}
                />
                <section className="settings-panel">
                  <h2>Conservation et confidentialité</h2>
                  <div className="data-facts">
                    <div>
                      <Buildings size={23} />
                      <strong>Sur cette machine</strong>
                      <p>
                        Le pilote fonctionne sur votre machine. Vous choisissez
                        l’infrastructure de votre installation.
                      </p>
                    </div>
                    <div>
                      <ClockCounterClockwise size={23} />
                      <strong>Sessions temporaires</strong>
                      <p>
                        Les nouveaux échanges et imports temporaires restent en
                        mémoire. Un enregistrement explicite dans l’éditeur les
                        conserve.
                      </p>
                    </div>
                    <div>
                      <Globe size={23} />
                      <strong>Fournisseurs externes</strong>
                      <p>
                        Les demandes et extraits joints sont transmis au
                        fournisseur IA sélectionné. Ses conditions de traitement
                        s’appliquent séparément.
                      </p>
                    </div>
                  </div>
                  <p className="field-help">
                    Les pièces conservées sont stockées sous forme de texte
                    extrait ; les fichiers originaux ne sont pas archivés par ce
                    pilote. L’OCR est exécuté localement. Conservez vos
                    originaux.
                  </p>
                </section>
              </>
            )}
            {settingsTab === "team" && (
              <AccountSettings
                identity={identity}
                onIdentityChange={onIdentityChange}
                onLogout={onLogout}
              />
            )}
          </div>
        )}
      </main>
      {modal === "matter" && (
        <Modal title="Nouveau dossier" onClose={() => setModal(null)}>
          <form onSubmit={createMatter} className="modal-form">
            <p>
              Créez un espace pour le contexte client, les pièces et les
              travaux.
            </p>
            <label>
              Intitulé du dossier
              <input
                name="title"
                autoFocus
                required
                maxLength={200}
                placeholder="Ex. Litige commercial — Société Martin"
              />
            </label>
            <label>
              Client ou organisation
              <input
                name="client"
                required
                maxLength={200}
                placeholder="Nom du client"
              />
            </label>
            <div className="form-grid">
              <label>
                Matière
                <select name="area">
                  {[
                    "Droit civil",
                    "Droit commercial",
                    "Droit social",
                    "Droit pénal",
                    "Droit administratif",
                    "Droit immobilier",
                    "Droit de la famille",
                    "Autre",
                  ].map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              <label>
                Organisation prévue
                <select name="visibility">
                  <option value="private">Privé</option>
                  {scope === "team" && (
                    <option value="team">Partagé avec le cabinet</option>
                  )}
                </select>
              </label>
            </div>
            <div className="modal-footer">
              <button
                type="button"
                className="secondary"
                onClick={() => setModal(null)}
              >
                Annuler
              </button>
              <button className="primary">
                Créer le dossier
                <ArrowRight size={16} />
              </button>
            </div>
          </form>
        </Modal>
      )}
      {modal === "pieces" && (
        <Modal title="Pièces de la conversation" onClose={() => setModal(null)}>
          <div className="modal-form">
            <p>
              Sélectionnez les pièces à transmettre à votre fournisseur IA avec
              la demande.
            </p>
            {state.pieces.map((p) => (
              <label className="piece-checkbox" key={p.id}>
                <input
                  type="checkbox"
                  checked={pieceIds.includes(p.id)}
                  onChange={(e) =>
                    setPieceIds((prev) =>
                      e.target.checked
                        ? [...prev, p.id]
                        : prev.filter((id) => id !== p.id),
                    )
                  }
                />
                <FileText size={18} />
                <span>
                  {p.name}
                  <small>{p.pages.length} page(s)</small>
                </span>
              </label>
            ))}
            {tempPieces.map((p) => (
              <div className="piece-checkbox" key={p.id}>
                <Check size={18} />
                <span>
                  {p.name}
                  <small>Import temporaire</small>
                </span>
              </div>
            ))}
            {!state.pieces.length && !tempPieces.length && (
              <p className="muted">Aucune pièce importée.</p>
            )}
            <button
              className="secondary"
              disabled={readOnly || uploading}
              onClick={() => importFiles(matterId, temporary, true)}
            >
              <Paperclip size={16} />
              Importer des pièces
            </button>
            <div className="modal-footer">
              <button className="primary" onClick={() => setModal(null)}>
                Terminer
              </button>
            </div>
          </div>
        </Modal>
      )}
      {pieceView && (
        <PieceViewer
          key={`${pieceView.id}:${piecePage}`}
          piece={pieceView}
          initialPage={piecePage}
          highlight={highlight}
          attaching={!!attaching}
          onNote={
            readOnly ||
            !pieceView.matterId ||
            !state.pieces.some((p) => p.id === pieceView.id)
              ? undefined
              : (kind, source) => {
                  const content = attaching
                    ? { ...attaching, source }
                    : newMatterNote(kind, source);
                  setNoteEditor({
                    matterId: pieceView.matterId,
                    original: attaching,
                    content,
                  });
                }
          }
          onClose={() => setPieceView(undefined)}
        />
      )}
      {historyDraft && (
        <DocumentHistory
          readOnly={readOnly}
          draft={historyDraft}
          initialVersion={historyVersion}
          onReserve={
            historyDraft.matterId && !readOnly
              ? (versionId, text) =>
                  setNoteEditor({
                    matterId: historyDraft.matterId,
                    content: {
                      kind: "check",
                      category: "Réserve de relecture",
                      text,
                      resolved: false,
                      source: {
                        kind: "version",
                        draftId: historyDraft.id,
                        versionId,
                      },
                    },
                  })
              : undefined
          }
          dirty={dirty && draft?.id === historyDraft.id}
          onClose={() => {
            setHistoryDraft(undefined);
            setHistoryVersion(undefined);
          }}
          onRestored={(restored) => {
            setDraft(restored);
            setDirty(false);
            setEditorAnswer("");
            setEditorRevision((n) => n + 1);
            setNotice(
              "Version restaurée. L’état précédent reste disponible dans l’historique.",
            );
            void refresh().catch((e) => setError(e.message));
          }}
        />
      )}
      {noteEditor && (
        <MatterNoteForm
          editor={noteEditor}
          onClose={() => {
            setNoteEditor(undefined);
            setNotebookRevision((n) => n + 1);
          }}
          onSaved={() => {
            setNoteEditor(undefined);
            setPieceView(undefined);
            setAttaching(undefined);
            setNotebookRevision((n) => n + 1);
            setNotice(
              noteEditor.content.kind === "fact"
                ? "Fait enregistré dans la chronologie."
                : "Point enregistré dans À vérifier.",
            );
          }}
        />
      )}
      {deleting && (
        <Modal
          title="Confirmer la suppression"
          onClose={() => setDeleting(undefined)}
        >
          <div className="modal-form">
            <p>
              Supprimer définitivement {deleting.label} de cet espace local ?
            </p>
            <div className="modal-footer">
              <button
                className="secondary"
                onClick={() => setDeleting(undefined)}
              >
                Annuler
              </button>
              <button
                className="danger"
                onClick={() => {
                  api(`/${deleting.kind}/${deleting.id}`, undefined, "DELETE")
                    .then(() => {
                      if (deleting.kind === "matters") setSelectedMatter("");
                      setPieceIds((prev) =>
                        prev.filter((id) => id !== deleting.id),
                      );
                      setDeleting(undefined);
                      return refresh();
                    })
                    .catch((e) => setError(e.message));
                }}
              >
                Supprimer
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
