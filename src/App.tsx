import { legiCitation, type LegiArticle } from "../shared/legi";
import "./styles.css";
import "./beta4.css";
import type { WorkspaceHit } from "../shared/workspace-search";
import { TrialGuide } from "./TrialWorkspace";
import { InternalDocument } from "./InternalDocument";
import { DocumentMentions } from "./DocumentThreads";
import { AgentInbox } from "./MatterAgents";
import ResearchInbox from "./ResearchInbox";
import "./workflow-journeys.css";
import "./legi.css";
import "./desk.css";
import type { JudilibreDecision } from "../shared/judilibre";
import {
  judilibreSelectionLimit,
  judilibreExcerptLimit,
} from "../shared/chat-review";
import AccountSettings from "./AccountSettings";
import { IntakeEditor, IntakePanel } from "./Intake";
import type { IntakeSummary } from "../shared/intake";
import Onboarding from "./Onboarding";
import type { Identity, OnboardingProgress } from "./types";
import {
  providerNames as names,
  providerIds,
  customProvider,
  defaultProviderUrls,
  type OpenAIAuthMode,
} from "../shared/providers";
import OpenlegiSettings from "./OpenlegiSettings";
import { ChatGPTConnection, ChatGPTUsageLink } from "./ChatGPTConnection";
import MatterNotebook from "./MatterNotebook";
import ClientFollowup from "./ClientFollowup";
import MatterFees from "./MatterFees";
import { LegalAid } from "./LegalAid";
import ResolutionSheetPanel from "./ResolutionSheet";
import SignedContracts from "./SignedContracts";
import PendingActions from "./PendingActions";
import {
  deadlinesChanged,
  DeadlinePanel,
  DeadlineReminders,
} from "./Deadlines";
import MatterNoteForm, { type NoteEditor } from "./MatterNoteForm";
import {
  newMatterNote,
  type MatterNote,
  type PiecePassage,
} from "../shared/matter-notes";
import PieceViewer from "./PieceViewer";
import { ActiveTimer } from "./TimeTracking";
import MatterControls from "./MatterControls";
import { CabinetMemory } from "./CabinetMemory";
import { AssignedApprovals } from "./VersionApprovalPanel";
import DocumentHistory from "./DocumentHistory";
import { documentText } from "./DocumentText";
import MatterPieces from "./MatterPieces";
import MatterWorkspace, {
  isLitigationSection,
  type MatterSection,
} from "./MatterWorkspace";
import { samePieces, type PreparedMatterRequest } from "./matterRequest";
import MatterDirectory, { type DirectoryView } from "./MatterDirectory";
import MatterWorkList from "./MatterWorkList";
import type { ContractAssemblyRequest } from "../shared/contract-assembly";
import {
  findWorkflow,
  workflowBrief,
  workflowOutline,
  type WorkflowRun,
  type PreparedWorkflow,
  type WorkflowTemplate,
} from "../shared/workflows";
import {
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useState,
  lazy,
  Suspense,
} from "react";
import {
  Scales,
  House,
  ChartBar,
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
  Folders,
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
  OpenAIOAuthStatus,
  TemporaryTemplateWord,
} from "./types";
import { Busy, Empty, Markdown, Modal, Sources } from "./components";
import ChatReviewDialog from "./ChatReviewDialog";
import AIUsage from "./AIUsage";
import AssistantSources from "./AssistantSources";
import FileCheckSelect from "./FileCheckSelect";
import type { FileCheck } from "../shared/assistant-checks";
import {
  useInputDraft,
  useDraftNavigation,
  type ResumeRequest,
} from "./inputDrafts";
import ResumeWork, { DraftPreview } from "./ResumeWork";
import { destination } from "./draftDestinations";
const CabinetHub = lazy(() => import("./CabinetHub"));
const PracticeDashboard = lazy(() => import("./PracticeDashboard"));
import {
  nameSubstitution,
  type Alias,
  type ChatPreview,
  type ChatReview,
  type PassageEdit,
} from "../shared/chat-review";
import { markdownForWord, markdownHtml, workflowForWord } from "./markdown";
const MatterCompanies = lazy(() => import("./MatterCompanies"));
const InpiSettings = lazy(() => import("./InpiSettings"));
const SecurityCenter = lazy(() => import("./SecurityCenter"));
const AccountSecurity = lazy(() => import("./AccountSecurity"));
const LitigationTools = lazy(() => import("./LitigationTools"));
const JudilibreSearch = lazy(() => import("./JudilibreSearch"));
const OfficialSources = lazy(() => import("./OfficialSources"));
const JudilibreSettings = lazy(() => import("./JudilibreSettings"));
const LegiBrowser = lazy(() => import("./LegiBrowser"));
const DocumentReviews = lazy(() => import("./DocumentReviews"));
const HearingBundle = lazy(() => import("./HearingBundle"));
const MatterDelivery = lazy(() => import("./MatterDelivery"));
const MatterClosure = lazy(() => import("./MatterClosure"));
const MailTriage = lazy(() => import("./MailTriage"));
const WorkspaceSearch = lazy(() => import("./WorkspaceSearch"));
const CaseAnalysis = lazy(() => import("./CaseAnalysis"));
const Editor = lazy(() => import("./Editor"));
const WorkflowLibrary = lazy(() => import("./WorkflowLibrary"));

type CabinetView = "clients" | "billing" | "absences";
type Page =
  | "cabinet"
  | "pilotage"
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
  const trial = !!identity.workspace.isTrial;
  const canManage = identity.workspace.role === "admin";
  const [page, setPage] = useState<Page>("home");
  const [cabinetView, setCabinetView] = useState<CabinetView>("clients");
  function showCabinet(view: CabinetView) {
    setCabinetView(view);
    navigate("cabinet");
  }
  const { request: resumeRequest, select: requestResume } =
    useDraftNavigation();
  const [unavailable, showUnavailable] = useState<ResumeRequest>();
  const [contractTarget, setContractTarget] = useState<{
    matterId: string;
    contractId: string;
    obligationId?: string;
  }>();
  useEffect(() => {
    if (!resumeRequest) return;
    const timer = window.setTimeout(() => {
      showUnavailable(resumeRequest);
      requestResume();
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [resumeRequest, requestResume]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page]);
  const legiLoad = useRef(0);
  const [sourceMode, setSourceMode] = useState<
    "local" | "openlegi" | "judilibre" | "official"
  >("local");
  const [decisions, setDecisions] = useState<JudilibreDecision[]>([]);
  function attachDecision(decision: JudilibreDecision, fromMatter?: string) {
    if (
      !decision.sourceToken ||
      !decision.text.trim() ||
      decision.text.length > judilibreExcerptLimit
    ) {
      setError(
        "Rouvrez la décision et sélectionnez un passage de 40 000 caractères maximum.",
      );
      return;
    }
    const switchMatter = fromMatter && fromMatter !== matterId;
    if (switchMatter) {
      if (
        (prompt.trim() ||
          messages.length ||
          pieceIds.length ||
          tempPieces.length ||
          workflow ||
          decisions.length ||
          legiArticles.length) &&
        !window.confirm(
          "Ouvrir une nouvelle conversation pour ce dossier ? Les éléments non enregistrés de la session en cours seront perdus.",
        )
      )
        return;
      newSession(tasks[0], fromMatter);
      // Joining public case law must never silently select the matter's files.
      setPieceIds([]);
    }
    const others = switchMatter
      ? []
      : decisions.filter((d) => d.id !== decision.id);
    if (others.length >= judilibreSelectionLimit) {
      setError(
        "Vous avez déjà sélectionné trois décisions. Retirez-en une avant d’en ajouter une autre.",
      );
      return;
    }
    setError("");
    setDecisions([...others, decision]);
    if (fromMatter) navigate("assistant");
    setNotice(
      "Décision jointe à votre prochaine demande. Vous pourrez relire le passage avant l’envoi.",
    );
  }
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
  const [selectedMatter, selectMatter] = useState("");
  const [matterSection, changeSection] = useState<MatterSection>("overview");
  const [focusRowId, setFocusRowId] = useState<string>();
  function setMatterSection(section: MatterSection, rowId?: string) {
    changeSection(section);
    setFocusRowId(rowId);
  }
  const [directoryView, setDirectoryView] = useState<DirectoryView>("list");
  function setSelectedMatter(
    id: string,
    section: MatterSection = "overview",
    rowId?: string,
  ) {
    selectMatter(id);
    setMatterSection(section, rowId);
    if (!id) setDirectoryView("list");
  }
  const [pieceIds, setPieceIds] = useState<string[]>([]);
  const [tempPieces, setTempPieces] = useState<Piece[]>([]);
  const [temporary, setTemporary] = useState(false);
  const [guided, setGuided] = useState(false);
  const [fileCheck, setFileCheck] = useState<FileCheck>();
  const allowCheck = !workflow && !guided && !legiArticles.length &&
    !decisions.length && !!(pieceIds.length || tempPieces.length);
  useEffect(() => { setFileCheck(undefined); }, [allowCheck, matterId, task.id]);
  const [requestOrigin, setRequestOrigin] = useState("new");
  const [matterRequest, setMatterRequest] = useState<PreparedMatterRequest>();
  const requestDraft = useInputDraft(
    readOnly || temporary
      ? null
      : "assistant:" +
          (conversationId ?? workflow?.templateId ?? requestOrigin),
    matterId,
    { prompt },
    (saved) => setPrompt(saved.prompt),
  );
  const accountPreference = `${identity.user.id}.${identity.workspace.id}`;
  const expectedMember = {
    userId: identity.user.id,
    workspaceId: identity.workspace.id,
  };
  // Les anciennes préférences globales ne permettent pas d'identifier le
  // membre ou le cabinet qui a choisi le modèle sur un poste partagé.
  const providerKey = `pt.provider.${accountPreference}`;
  const [provider, setProvider] = useState<Provider>(() => {
    const saved = getPreference(providerKey, "") as Provider;
    return providerIds.includes(saved) ? saved : "openai";
  });
  const authModeKey = `pt.auth.openai.${accountPreference}`;
  const [openaiAuthMode, setOpenaiAuthMode] = useState<OpenAIAuthMode>(() =>
    getPreference(authModeKey, "apiKey") === "oauth" ? "oauth" : "apiKey",
  );
  const usesChatGPT = provider === "openai" && openaiAuthMode === "oauth";
  const openaiRequest =
    provider === "openai"
      ? {
          openaiAuthMode,
          ...(usesChatGPT && {
            openaiAccountId: status?.openaiOAuth?.accountId,
          }),
        }
      : {};
  const modelKey = usesChatGPT
    ? `pt.model.openai.oauth.${accountPreference}.${status?.openaiOAuth?.accountId || "disconnected"}`
    : `pt.model.${provider}.${accountPreference}`;
  // Résoudre le choix dès le rendu, y compris au changement de compte OAuth.
  const savedModel = useMemo(() => getPreference(modelKey, ""), [modelKey]);
  const [modelEdits, setModelEdits] = useState<Record<string, string>>({});
  const modelInput = modelEdits[modelKey] ?? savedModel;
  const model = modelInput.trim();
  const scope = identity.workspace.kind === "team" ? "team" : "personal";
  const connectionConfigured = usesChatGPT
    ? !!status?.openaiOAuth?.available &&
      !!status.openaiOAuth.connected &&
      !readOnly
    : !!status?.keys[provider]?.[scope];
  const [showPlanWelcome, setShowPlanWelcome] = useState(false);
  const planWelcomeKey = `pt.chatgpt.welcome.${identity.user.id}`;
  useEffect(() => {
    if (
      usesChatGPT &&
      status?.openaiOAuth?.connected &&
      !readOnly &&
      !getPreference(planWelcomeKey, "")
    ) {
      setShowPlanWelcome(true);
      try {
        localStorage.setItem(planWelcomeKey, "1");
      } catch {}
    }
  }, [usesChatGPT, status?.openaiOAuth?.connected, planWelcomeKey, readOnly]);
  const updateOpenAIOAuth = useCallback((openaiOAuth: OpenAIOAuthStatus) => {
    setStatus((previous) =>
      previous ? { ...previous, openaiOAuth } : previous,
    );
  }, []);
  const [busy, setBusy] = useState("");
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [showClosed, setShowClosed] = useState(false);
  const [triage, showTriage] = useState<
    boolean | { matterId: string; fileId: string }
  >(false);
  const [finder, showFinder] = useState(false);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.key.toLowerCase() !== "k" ||
        document.querySelector("dialog[open]")
      )
        return;
      e.preventDefault();
      setMenuOpen(false);
      showFinder(true);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  const [modal, setModal] = useState<"matter" | "pieces" | null>(null);
  const [openingContact, setOpeningContact] = useState<IntakeSummary>();
  const [pieceView, setPieceView] = useState<Piece>();
  const [piecePage, setPiecePage] = useState<number>();
  const [historyDraft, setHistoryDraft] = useState<Draft>();
  const [editorRevision, setEditorRevision] = useState(0);
  const [noteEditor, setNoteEditor] = useState<NoteEditor>();
  const [companyRevision, setCompanyRevision] = useState(0);
  const [notebookRevision, setNotebookRevision] = useState(0);
  const [highlight, setHighlight] = useState<PiecePassage>();
  const [attaching, setAttaching] = useState<MatterNote>();
  const [approvalRevision, setApprovalRevision] = useState(0);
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
  const temporaryWord = useRef<TemporaryTemplateWord | null>(null);
  useEffect(() => {
    if (temporaryWord.current?.draftId !== draft?.id)
      temporaryWord.current = null;
  }, [draft?.id]);
  const [editorAnswer, setEditorAnswer] =
    useState<Pick<Message, "content" | "notices">>();
  const [editorAliases, setEditorAliases] = useState<Alias[]>([]);
  const [editorEdits, setEditorEdits] = useState<PassageEdit[]>([]);
  const [editorSession, setEditorSession] = useState<AbortSignal>();
  const [chatReview, setChatReview] = useState<{
    draftMatterId: string | null;
    preview: ChatPreview;
    aliases: Alias[];
    passages: PassageEdit[];
    destination: string;
    client?: string;
    finish: (value?: ChatReview, clear?: () => Promise<void>) => void;
  }>();
  const [dirty, setDirty] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const desk =
    page === "home" ||
    page === "matters" ||
    page === "pilotage" ||
    page === "cabinet";
  const [railOnly, setRailOnly] = useState(false);
  const [wideDesk, setWideDesk] = useState(
    () => matchMedia("(min-width: 1152px)").matches,
  );
  useEffect(() => {
    const screen = matchMedia("(min-width: 1152px)");
    const update = () => setWideDesk(screen.matches);
    screen.addEventListener("change", update);
    return () => screen.removeEventListener("change", update);
  }, []);
  const pinned = desk && wideDesk && !railOnly && !menuOpen;
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeMenuButton = useRef<HTMLButtonElement>(null);
  const mainContent = useRef<HTMLElement>(null);
  const matterSearchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    closeMenuButton.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [menuOpen]);
  function closeMenu() {
    setMenuOpen(false);
    requestAnimationFrame(() => menuButton.current?.focus());
  }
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
  const [catalog, setCatalog] = useState<{
    key: string;
    models: { id: string; name: string }[];
  }>();
  const models = catalog?.key === modelKey ? catalog.models : undefined;
  const unlistedModel = !!model && models && !models.some((m) => m.id === model);
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [sourceResult, setSourceResult] = useState<any>();
  const [searching, setSearching] = useState(false);
  useEffect(() => setSourceResult(undefined), [matterId, temporary]);
  const fileInput = useRef<HTMLInputElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const requestInFlight = useRef<{
    controller: AbortController;
    editorSession?: AbortSignal;
  } | undefined>(undefined);
  // The editor stays mounted while hidden. Reopening the same document must
  // start a new writing session too, without discarding unsaved Word edits.
  const startWritingSession = useCallback(() => {
    const session = new AbortController();
    setEditorSession(session.signal);
    return () => {
      session.abort();
      if (requestInFlight.current?.editorSession === session.signal) {
        requestInFlight.current.controller.abort();
        requestInFlight.current = undefined;
        setChatReview(undefined);
        setBusy("");
      }
      setEditorSession(undefined);
      setEditorAnswer(undefined);
      setEditorAliases([]);
      setEditorEdits([]);
    };
  }, []);
  const uploadTarget = useRef({
    matterId: "",
    temporary: false,
    attach: false,
  });
  const draftVersion = useRef(0);
  function updatePiece(piece: Piece) {
    setState((old) => ({
      ...old,
      pieces: [piece, ...old.pieces.filter((p) => p.id !== piece.id)],
    }));
  }
  async function refresh() {
    const data = await api<State>("/state");
    setState(data);
  }
  async function openVersion(draftId: string, versionId: string) {
    try {
      const doc =
        state.drafts.find((d) => d.id === draftId) ||
        (await api<State>("/state")).drafts.find((d) => d.id === draftId);
      if (!doc) throw new Error("Ce document est indisponible.");
      setHistoryVersion(versionId);
      setHistoryDraft(doc);
    } catch (e) {
      setError((e as Error).message);
    }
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
      requestInFlight.current?.controller.abort();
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
    setCatalog(undefined);
    setKeyInput("");
  }, [modelKey]);
  function chooseProvider(value: Provider) {
    setProvider(value);
    try {
      localStorage.setItem(providerKey, value);
    } catch {}
  }
  function chooseModel(value: string) {
    setModelEdits((edits) => ({ ...edits, [modelKey]: value }));
    try {
      if (value.trim()) localStorage.setItem(modelKey, value.trim());
      else localStorage.removeItem(modelKey);
    } catch {}
  }
  function chooseOpenAIAuthMode(value: OpenAIAuthMode) {
    setOpenaiAuthMode(value);
    setError("");
    try {
      localStorage.setItem(authModeKey, value);
    } catch {}
  }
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
    requestResume();
    setContractTarget(undefined);
    if (readOnly && (p === "assistant" || p === "templates")) {
      setNotice(
        "Votre rôle permet la consultation des dossiers et documents partagés.",
      );
      return;
    }
    setPage(p);
    setMenuOpen(false);
    if (menuOpen)
      requestAnimationFrame(() =>
        mainContent.current?.focus({ preventScroll: true }),
      );
    setError("");
  }
  function newSession(
    t = tasks[0],
    mid = "",
    preparation?: PreparedMatterRequest,
    origin = preparation ? "matter" : "new",
  ) {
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
    setFileCheck(undefined);
    setTask(t);
    setMessages([]);
    setConversationId(undefined);
    legiLoad.current++;
    setLegiArticles([]);
    setDecisions([]);
    setRequestOrigin(origin);
    setMatterRequest(preparation);
    if (
      preparation ||
      conversationId ||
      workflow ||
      matterId !== mid ||
      requestOrigin !== origin
    )
      setPrompt(preparation?.text ?? "");
    setMatterId(mid);
    setPieceIds(
      state.pieces
        .filter(
          (p) =>
            mid &&
            p.matterId === mid &&
            (!preparation || preparation.pieces.includes(p.id)),
        )
        .map((p) => p.id),
    );
    setTempPieces([]);
    setError("");
    navigate("assistant");
  }
  function switchTemporary() {
    if (busy || uploading) return;
    setMatterRequest(undefined);
    setRequestOrigin("new");
    setWorkflow(undefined);
    setTemporary(!temporary);
    setMessages([]);
    setConversationId(undefined);
    legiLoad.current++;
    setLegiArticles([]);
    setDecisions([]);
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
    setMatterRequest(undefined);
    setTemporary(false);
    setFileCheck(undefined);
    setWorkflow(c.workflow);
    setGuided(c.guided ?? false);
    setPrompt("");
    setMessages(c.messages);
    setTask(tasks.find((t) => t.title === c.task) || tasks[0]);
    setConversationId(c.id);
    setLegiArticles([]);
    setDecisions([]);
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
    const storedIds =
      c.pieceIds ??
      state.pieces
        .filter((p) => p.matterId === c.matterId && c.matterId)
        .map((p) => p.id);
    const shared = state.matters.some(
      (m) => m.id === c.matterId && m.visibility === "team",
    );
    const allowedIds = shared
      ? storedIds.filter((id) =>
          state.pieces.some((p) => p.id === id && p.matterId === c.matterId),
        )
      : storedIds;
    setPieceIds(allowedIds);
    if (allowedIds.length < storedIds.length)
      setNotice(
        "Les pièces absentes de ce dossier partagé ont été retirées de la sélection pour le prochain envoi.",
      );
    setTempPieces([]);
    navigate("assistant");
  }
  function prepareWork(value: PreparedWorkflow) {
    setMatterRequest(undefined);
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
    setDecisions([]);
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
    onSuccess?: () => void,
  ) {
    if (readOnly || !text.trim() || busy || requestInFlight.current) return;
    if (editorText !== undefined) {
      if (!editorSession || editorSession.aborted) return;
      setEditorAnswer(undefined);
    }
    const check = allowCheck && !fresh && editorText === undefined ? fileCheck : undefined;
    if (check?.kind === "contract" && (!check.start || !check.end || check.start > check.end)) {
      setError("Choisissez le premier et le dernier mois de la période, dans cet ordre.");
      return;
    }
    if (trial) {
      setNotice("L’envoi à l’IA est désactivé dans le cabinet d’essai.");
      return;
    }
    if (!connectionConfigured || !model) {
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
    requestInFlight.current = {
      controller,
      editorSession: editorText !== undefined ? editorSession : undefined,
    };
    const current = () => requestInFlight.current?.controller === controller;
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
    const request = {
      expectedMember,
      provider,
      ...openaiRequest,
      model,
      scope,
      messages: history.map(({ role, content }) => ({ role, content })),
      fileCheck: check,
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
      judilibre:
        editorText !== undefined
          ? []
          : decisions.map(({ id, sourceToken, text }) => ({
              id,
              sourceToken,
              text,
            })),
      temporaryPieces: editorText !== undefined ? [] : tempPieces,
      editorText,
      workflow: submittedWorkflow,
    };
    try {
      const preview = await api<ChatPreview>(
        "/chat/preview",
        request,
        "POST",
        controller.signal,
      );
      if (!current() || controller.signal.aborted) return;
      const previous = fresh
        ? undefined
        : [...messages].reverse().find((m) => m.role === "assistant");
      let clearReview: (() => Promise<void>) | undefined;
      const review = await new Promise<ChatReview | undefined>((resolve) => {
        function cancel() {
          resolve(undefined);
        }
        controller.signal.addEventListener("abort", cancel, { once: true });
        setChatReview({
          draftMatterId: request.temporary ? null : request.matterId,
          preview,
          aliases:
            editorText !== undefined
              ? editorAliases
              : previous?.privateAliases || [],
          passages:
            editorText !== undefined
              ? editorEdits
              : previous?.privateEdits || [],
          destination: [
            names[provider],
            ...(provider === "openai"
              ? [usesChatGPT ? "Forfait ChatGPT" : "Clé API"]
              : []),
            model,
            ...(preview.providerOrigin ? [preview.providerOrigin] : []),
          ].join(" · "),
          client: state.matters.find((m) => m.id === request.matterId)?.client,
          finish: (value, clear) => {
            clearReview = clear;
            controller.signal.removeEventListener("abort", cancel);
            resolve(value);
          },
        });
      });
      if (!current()) return;
      setChatReview(undefined);
      if (!review || controller.signal.aborted) return;
      if (fresh) {
        setTask(tasks[0]);
        setWorkflow(undefined);
      } else if (editorText === undefined) setWorkflow(submittedWorkflow);
      if (editorText === undefined) {
        setMessages(history);
        setPage("assistant");
      }
      await chat(
        { ...request, review },
        (event) => {
          if (!current() || controller.signal.aborted) return;
          if (event.type === "status") setBusy(event.text);
          if (event.type === "done") {
            if (check) setFileCheck(undefined);
            void clearReview?.();
            onSuccess?.();
            if (editorText !== undefined) {
              setEditorAnswer({
                content: event.message.content,
                notices: event.message.notices,
              });
              setEditorAliases(review.aliases);
              setEditorEdits(event.message.privateEdits || []);
            } else {
              setMessages([...history, event.message]);
              setDecisions((current) =>
                current.filter(
                  (d) =>
                    !request.judilibre.some(
                      (s) => s.sourceToken === d.sourceToken,
                    ),
                ),
              );
              if (!override) {
                if (
                  !temporary &&
                  matterRequest?.clearSubmitted &&
                  matterRequest.text === text &&
                  samePieces(matterRequest.pieces, request.pieceIds)
                ) {
                  void matterRequest.clearSubmitted().then((cleared) => {
                    if (!cleared)
                      setNotice(
                        "Réponse enregistrée. Le brouillon du dossier a changé ou n’a pas pu être effacé.",
                      );
                  });
                }
                setMatterRequest(undefined);
                void requestDraft.clear();
                setPrompt("");
              } else if (
                override.planApproved &&
                previous?.documentStage === "plan" &&
                prompt === previous.documentRetry
              ) {
                // Approval supersedes an unedited shortening request only.
                void requestDraft.clear();
                setPrompt("");
              }
              setConversationId(event.conversationId);
              if (!temporary) void refresh();
            }
          }
        },
        controller.signal,
      );
    } catch (e) {
      if (!current()) return;
      if (e instanceof Error && e.name === "AbortError")
        setNotice("Demande arrêtée.");
      else {
        setError(e instanceof Error ? e.message : "La demande a échoué.");
        if (usesChatGPT) void refreshStatus().catch(() => {});
      }
    } finally {
      if (current()) {
        setBusy("");
        requestInFlight.current = undefined;
      }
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
      let unread = 0;
      for (const file of Array.from(files)) {
        setNotice(`Import de ${file.name}…`);
        const p = await uploadPiece(file, target.matterId, target.temporary);
        unread += p.pages.filter((page) => page.mixedPdf).length;
        if (target.temporary) setTempPieces((prev) => [...prev, p]);
        else if (target.attach) setPieceIds((prev) => [...prev, p.id]);
      }
      if (!target.temporary) await refresh();
      setNotice(
        unread
          ? `Pièces importées. Image non lue sur ${unread} page${unread > 1 ? "s" : ""}. Vérifiez le PDF et relancez l’OCR avant l’analyse.`
          : "Pièces importées. Vérifiez le texte extrait avant l’analyse.",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }
  function confirmDraftReplacement() {
    return (
      !dirty ||
      window.confirm(
        "Le document en cours contient des modifications non enregistrées. Les abandonner pour ouvrir un autre document ?",
      )
    );
  }
  async function createDraft(
    content: string | { html: string } = "",
    title = "Nouveau document",
    mid = "",
    temporaryDraft = temporary,
    internalOnly = false,
  ) {
    if (readOnly) {
      setNotice("Votre rôle ne permet pas de créer un document.");
      return false;
    }
    if (!confirmDraftReplacement()) return false;
    if (dirty && draft) {
      try {
        await api(`/office/drafts/${draft.id}/discard`, {});
      } catch (e) {
        setError((e as Error).message);
        return false;
      }
    }
    const html =
      typeof content === "string"
        ? content
          ? markdownHtml(content)
          : ""
        : content.html;
    if (temporaryDraft && content) {
      setDraft({
        id: crypto.randomUUID(),
        title,
        html,
        matterId: mid,
        updatedAt: new Date().toISOString(),
      });
      setDirty(true);
      navigate("editor");
      return true;
    }
    try {
      const d = await api<Draft>("/drafts", {
        title,
        ...(internalOnly && { internalOnly: true }),
        html,
        matterId: mid,
      });
      setDraft(d);
      setDirty(false);
      await refresh();
      navigate("editor");
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  }
  async function officeDraftSaved(d: Draft, automatic = false) {
    temporaryWord.current = null;
    setDraft(d);
    setDirty(false);
    if (!automatic)
      setNotice("Document Euro-Office enregistré sur cette machine.");
    try {
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function openTemplateWord(
    template: WorkflowTemplate,
    answers: WorkflowRun["answers"],
    mid: string,
    isTemporary: boolean,
    contentHtml?: string,
  ) {
    if (!confirmDraftReplacement()) throw new Error("Création annulée.");
    const path = `/team-templates/${template.id}/render`;
    const request = {
      answers,
      matterId: mid,
      temporary: isTemporary,
      contentHtml,
    };
    if (isTemporary) {
      const rendered = await api<{ base64: string; html: string }>(
        path,
        request,
      );
      const pending = {
        id: crypto.randomUUID(),
        title: contentHtml ? template.title : template.title + " — trame",
        html: rendered.html,
        matterId: mid,
        updatedAt: new Date().toISOString(),
      };
      if (
        !(await openDraft(pending, true, {
          draftId: pending.id,
          source: { templateId: template.id, answers, contentHtml },
          base64: rendered.base64,
        }))
      )
        throw new Error("Le document temporaire n’a pas pu être ouvert.");
      return;
    }
    const saved = await api<Draft>(path, request);
    setState((old) => ({ ...old, drafts: [saved, ...old.drafts] }));
    if (!(await openDraft(saved, true)))
      setNotice("Le document Word est disponible dans Mes documents.");
  }

  async function openAssistantResponse(
    message: Message,
    content = message.content,
  ) {
    if (message.documentStage && message.documentStage !== "draft") return;
    if (
      !message.documentStage &&
      workflowTemplate?.kind === "draft" &&
      !window.confirm(
        "Cette ancienne réponse peut inclure le plan et des commentaires de relecture. Ouvrir la réponse entière dans l’éditeur ?",
      )
    )
      return;
    const transfer = markdownForWord(
      content,
      referencesFor(message),
      availablePieceIds,
    );
    if (
      transfer.unavailable.length &&
      !window.confirm(
        "Certaines références sont indisponibles. Elles seront signalées dans le document.\n\n" +
          transfer.unavailable.slice(0, 5).join("\n") +
          (transfer.unavailable.length > 5 ? "\n…" : "") +
          "\n\nOuvrir quand même dans l’éditeur ?",
      )
    )
      return;
    if (workflow && workflowTemplate?.wordFile) {
      try {
        await openTemplateWord(
          workflowTemplate,
          workflow.answers,
          matterId,
          temporary,
          transfer.html,
        );
      } catch (e) {
        setError((e as Error).message);
      }
    } else
      await createDraft(
        transfer,
        workflowTemplate?.title || task.title,
        matterId,
      );
  }
  async function assembleContract(request: ContractAssemblyRequest) {
    if (readOnly)
      throw new Error("Votre rôle ne permet pas de créer un document.");
    if (!confirmDraftReplacement())
      throw new Error("Création annulée. Votre préparation est conservée.");
    const saved = await api<Draft>("/drafts/assemble", request);
    setState((old) => ({ ...old, drafts: [saved, ...old.drafts] }));
    if (!(await openDraft(saved, true)))
      setNotice(
        "Le contrat a été enregistré. Vous le retrouverez dans Documents.",
      );
  }
  async function openDraft(
    d: Draft,
    confirmed = false,
    native?: TemporaryTemplateWord,
  ) {
    if (!confirmed && draft?.id !== d.id && !confirmDraftReplacement())
      return false;
    if (dirty && draft && draft.id !== d.id) {
      try {
        await api(`/office/drafts/${draft.id}/discard`, {});
      } catch (e) {
        setError((e as Error).message);
        return false;
      }
    }
    if (!dirty || draft?.id !== d.id) {
      draftVersion.current++;
      temporaryWord.current = native ?? null;
      setDraft(d);
      setDirty(Boolean(native));
    }
    navigate("editor");
    return true;
  }
  function visitMatter(
    id: string,
    section: MatterSection = "overview",
    rowId?: string,
  ) {
    setFilter("");
    setDirectoryView("list");
    setSelectedMatter(id, section, rowId);
    setShowClosed(!!state.matters.find((m) => m.id === id)?.closedAt);
    navigate("matters");
  }
  function visitContract(
    mid: string,
    contractId: string,
    obligationId?: string,
  ) {
    visitMatter(mid, "contrats-signes");
    setContractTarget({ matterId: mid, contractId, obligationId });
  }
  async function resumeForm(row: ResumeRequest) {
    const { key, matterId: mid, draftId } = row;
    const section = destination(key).section;
    const [, id] = key.split(":");
    if (mid && !state.matters.some((m) => m.id === mid))
      throw new Error(
        "Ce dossier n’est plus disponible. Actualisez votre espace.",
      );
    if (/^(workflow|assembly|template-editor|clause-guide):/.test(key)) {
      setSelectedMatter(mid);
      navigate("templates");
    } else if (key.startsWith("intake:matter:")) {
      const fileId = key.split(":")[2];
      const contact = fileId
        ? await api<IntakeSummary>(
            "/intake/files/" + encodeURIComponent(fileId),
          )
        : undefined;
      if (contact && String(contact.revision) !== key.split(":")[3])
        return showUnavailable(row);
      setOpeningContact(contact);
      setModal("matter");
    } else if (
      key.startsWith("intake:") ||
      key.startsWith("intake-decision:")
    ) {
      visitMatter(mid);
    } else if (key.startsWith("review-rules:") && canManage) {
      const active = state.matters.find((m) => !m.closedAt);
      if (!active) return showUnavailable(row);
      visitMatter(active.id, "revue");
    } else if (key.startsWith("legi-alert-")) {
      setSourceMode("local");
      navigate("sources");
    } else if (section && mid) {
      visitMatter(mid, section);
    } else if (
      /^(editor-title|editor-request|editor-case|clausier|passages|word-negotiation):/.test(
        key,
      ) ||
      key.startsWith("search:legi:editor")
    ) {
      const available = state.drafts.filter((d) => d.matterId === mid);
      const doc =
        key === "search:legi:editor"
          ? (available.find((d) => d.id === draft?.id) ??
            (available.length === 1 ? available[0] : undefined))
          : available.find(
              (d) =>
                d.id ===
                (key.startsWith("search:legi:editor:")
                  ? key.split(":")[3]
                  : id),
            );
      if (
        !doc ||
        doc.matterId !== mid ||
        (key.startsWith("editor-title:") &&
          key !== "editor-title:" + doc.id + ":" + doc.updatedAt)
      )
        return showUnavailable(row);
      if (!(await openDraft(doc))) return;
    } else if (draftId) {
      await openVersion(draftId, id);
    } else if (
      key.startsWith("assistant:") ||
      key.startsWith("search:") ||
      key === "openlegi-search"
    ) {
      if (busy || uploading)
        throw new Error("Terminez d’abord la demande ou l’import en cours.");
      const assistant = key.startsWith("assistant:");
      if (
        temporary &&
        !window.confirm(
          "Quitter le mode temporaire et perdre cette conversation pour reprendre ce brouillon enregistré ?",
        )
      )
        return;
      const conversation =
        assistant &&
        state.conversations.find((c) => c.id === id && c.matterId === mid);
      const current =
        "assistant:" +
        (conversationId ?? workflow?.templateId ?? requestOrigin);
      if (temporary) switchTemporary();
      if (assistant && !temporary && current === key && mid === matterId) {
        navigate("assistant");
      } else if (conversation) {
        loadConversation(conversation);
        setPieceIds([]);
        setNotice(
          "Demande reprise. Vérifiez les sources et sélectionnez les pièces à joindre avant l’envoi.",
        );
      } else if (assistant || mid !== matterId || temporary) {
        newSession(
          tasks[0],
          mid,
          { text: "", pieces: [] },
          assistant ? key.slice(10) : "new",
        );
        if (assistant)
          setNotice(
            "Texte repris seul. Vérifiez les sources, la fiche de préparation et les pièces à joindre avant l’envoi.",
          );
      }
      if (!assistant) {
        setSourceMode(
          key === "openlegi-search"
            ? "openlegi"
            : key.startsWith("search:judilibre:")
              ? "judilibre"
              : key === "search:official"
                ? "official"
                : "local",
        );
        navigate("sources");
      }
    } else if (/^(account-|security-control-|deposit-notice-)/.test(key)) {
      setSettingsTab(key.startsWith("security-") ? "security" : "team");
      navigate("settings");
    } else if (key === "imap-setup") {
      showTriage(true);
    } else if (key.startsWith("mail-reply:")) {
      showTriage({ matterId: mid, fileId: id });
      return;
    } else if (key.startsWith("onboarding-") && onboarding) {
      navigate("setup");
    } else return showUnavailable(row);
    requestResume(row);
  }
  async function openHit(hit: WorkspaceHit) {
    showFinder(false);
    try {
      if (hit.kind === "conversation" && busy) {
        setNotice("Terminez ou arrêtez la demande en cours.");
        return;
      }
      const fresh = await api<State>("/state");
      setState(fresh);
      if (hit.kind === "memory" && hit.version) {
        const doc = fresh.drafts.find((d) => d.id === hit.id);
        if (doc) {
          await api(`/office/drafts/${doc.id}/versions/${hit.version}`);
          setHistoryVersion(hit.version);
          setHistoryDraft(doc);
          return;
        }
      } else if (hit.kind === "draft") {
        const d = fresh.drafts.find((x) => x.id === hit.id);
        if (d) {
          await openDraft(d);
          return;
        }
      } else if (hit.kind === "piece") {
        const p = fresh.pieces.find((x) => x.id === hit.id);
        if (p) {
          openPiece(p, hit.page);
          return;
        }
      } else if (hit.kind === "conversation") {
        const c = fresh.conversations.find((x) => x.id === hit.id);
        if (c) {
          loadConversation(c);
          return;
        }
      } else if (hit.mid && fresh.matters.some((m) => m.id === hit.mid)) {
        visitMatter(
          hit.mid,
          hit.kind === "email"
            ? "pieces"
            : hit.kind === "decision"
              ? "citations"
              : "overview",
        );
        if (hit.kind === "email") {
          const anchor = "message-" + hit.id;
          const root = mainContent.current;
          if (root) {
            const show = () => {
              const el = document.getElementById(anchor);
              if (!el || el.closest("[hidden]")) return false;
              if (el instanceof HTMLDetailsElement) el.open = true;
              el.scrollIntoView({ block: "start" });
              return true;
            };
            const observer = new MutationObserver(() => {
              if (show()) observer.disconnect();
            });
            observer.observe(root, { childList: true, subtree: true });
            requestAnimationFrame(() => {
              if (show()) observer.disconnect();
            });
            setTimeout(() => observer.disconnect(), 3500);
          }
        }
        return;
      }
      setNotice("Cet élément n’est plus disponible dans cet espace.");
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function afterMatterCreation(m: Matter) {
    setModal(null);
    setOpeningContact(undefined);
    setState((old) => ({
      ...old,
      matters: [m, ...old.matters.filter((x) => x.id !== m.id)],
    }));
    const synced = await refresh().then(
      () => true,
      () => false,
    );
    setShowClosed(false);
    setFilter("");
    setDirectoryView("list");
    setSelectedMatter(m.id);
    navigate("matters");
    setNotice(
      synced
        ? "Dossier créé."
        : "Dossier créé. Rechargez la page pour retrouver les pièces.",
    );
    window.dispatchEvent(new Event(deadlinesChanged));
  }
  async function saveKey() {
    setSettingsBusy(true);
    setError("");
    try {
      await api("/keys", {
        expectedMember,
        provider,
        key: isCustomProvider ? keyInput.trim() || undefined : keyInput,
        ...(isCustomProvider ? { baseUrl: baseUrlInput.trim() } : {}),
      });
      setKeyInput("");
      setCatalog(undefined);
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
      const r = await api("/models", {
        expectedMember,
        provider,
        scope,
        ...openaiRequest,
      });
      setCatalog({ key: modelKey, models: r.models });
      setNotice(
        model
          ? "Connexion validée. Votre choix de modèle est conservé."
          : "Connexion validée. Choisissez un modèle de texte dans la liste.",
      );
    } catch (e) {
      setError((e as Error).message);
      if (usesChatGPT) void refreshStatus().catch(() => {});
    } finally {
      setSettingsBusy(false);
    }
  }
  async function searchSources(
    sourceQuery: string,
    sourceKind: string,
    sourceCode: string,
  ) {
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
  const conversationShared = state.matters.some(
    (m) => m.id === matterId && m.visibility === "team",
  );
  const currentMatter = state.matters.find((m) => m.id === selectedMatter);
  const activeMatters = state.matters.filter((m) => !m.closedAt);
  const matterPieces = useMemo(
    () => state.pieces.filter((p) => p.matterId === selectedMatter),
    [state.pieces, selectedMatter],
  );
  const matterDrafts = state.drafts.filter(
    (d) => d.matterId === selectedMatter,
  );
  const matterConversations = state.conversations.filter(
    (c) => c.matterId === selectedMatter,
  );
  const attached = [
    ...state.pieces.filter((p) => pieceIds.includes(p.id)),
    ...tempPieces,
  ];
  const availablePieces = new Map(
    [...state.pieces, ...tempPieces].map((p) => [p.id, p]),
  );
  const availablePieceIds = [...availablePieces.keys()];
  function referencesFor(message: Message) {
    return (
      message.pieceReferences?.map((ref) => ({
        ...ref,
        number: ref.number ?? availablePieces.get(ref.id)?.number,
      })) ??
      attached.map((p) => ({
        id: p.id,
        name: p.name,
        number: p.number,
        pages: p.pages.map((page) => page.number),
      }))
    );
  }
  const workflowTemplate =
    workflow && findWorkflow(workflow.templateId, state.teamTemplates);
  const pageTitles: Record<Page, string> = {
    cabinet: "Clients et cabinet",
    pilotage: "Pilotage",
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
  const keyConfigured = !!status?.keys[provider]?.[scope];
  const aiSettings = trial ? (
    <section className="settings-panel">
      <h2>Cabinet d’essai</h2>
      <p>
        Les connexions à l’IA et à la messagerie sont désactivées dans cet
        espace fictif.
      </p>
    </section>
  ) : (
    <>
      <div className="settings-intro">
        <h2>Votre IA, à votre adresse.</h2>
        <p>
          Connectez un fournisseur IA, votre serveur Ollama ou votre instance
          Open WebUI. Les membres d’un cabinet peuvent utiliser les accès
          partagés par leur administrateur.
        </p>
      </div>
      <div className="provider-grid">
        {(Object.keys(names) as Provider[]).map((p) => (
          <button
            className={`provider-card ${provider === p ? "selected" : ""}`}
            key={p}
            disabled={settingsBusy || !!busy}
            onClick={() => chooseProvider(p)}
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
              {p === "openai" && openaiAuthMode === "oauth"
                ? status?.openaiOAuth?.available && status.openaiOAuth.connected
                  ? "Compte ChatGPT connecté"
                  : "À connecter"
                : status?.keys[p]?.[scope]
                  ? "Connexion configurée"
                  : "À connecter"}
            </span>
            {provider === p && <CheckCircle size={19} weight="fill" />}
          </button>
        ))}
      </div>
      <section className="settings-panel">
        <h3>Connexion {names[provider]}</h3>
        {provider === "openai" && (
          <fieldset
            className="openai-methods"
            disabled={settingsBusy || !!busy}
          >
            <legend>Comment souhaitez-vous utiliser OpenAI ?</legend>
            <div className="setup-choices">
              <label>
                <input
                  type="radio"
                  name="openai-method"
                  checked={openaiAuthMode === "apiKey"}
                  onChange={() => chooseOpenAIAuthMode("apiKey")}
                />
                <strong>Clé API OpenAI</strong>
                <span>Facturation des tokens sur le projet API.</span>
              </label>
              <label>
                <input
                  type="radio"
                  name="openai-method"
                  checked={openaiAuthMode === "oauth"}
                  onChange={() => chooseOpenAIAuthMode("oauth")}
                />
                <strong>Forfait ChatGPT (OAuth)</strong>
                <span>Utilisation du quota de votre compte personnel.</span>
              </label>
            </div>
          </fieldset>
        )}
        {usesChatGPT ? (
          <ChatGPTConnection
            status={status?.openaiOAuth}
            readOnly={readOnly}
            disabled={settingsBusy || !!busy}
            onChange={updateOpenAIOAuth}
          />
        ) : (
          <>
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
                        ? "Ollama local utilise http://localhost:11434/v1 sans clé. Pour un traitement local, désactivez les fonctions cloud et vérifiez les alias de modèles et les relais réseau. L’adresse locale seule ne garantit pas la destination. Ollama Cloud utilise https://ollama.com/v1 avec votre clé."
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
                  <LockSimple size={14} /> La clé est chiffrée sur le serveur.
                  Elle n’est jamais renvoyée au navigateur.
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
          </>
        )}
        <div className="button-row">
          {!usesChatGPT && canManage && (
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
            disabled={
              !connectionConfigured ||
              settingsBusy ||
              (usesChatGPT && status?.openaiOAuth?.pending)
            }
            onClick={() => void fetchModels()}
          >
            Tester et lister les modèles
          </button>
          {!usesChatGPT && canManage && keyConfigured && (
            <button
              className="danger-text"
              disabled={settingsBusy}
              onClick={() => {
                setSettingsBusy(true);
                api("/keys", { expectedMember, provider, remove: true })
                  .then(async () => {
                    setKeyInput("");
                    setCatalog(undefined);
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
            autoComplete="off"
            maxLength={150}
            aria-describedby={
              unlistedModel ? "model-help model-unlisted" : "model-help"
            }
            placeholder="Choisissez ou saisissez l’identifiant du modèle"
            value={modelInput}
            disabled={!!busy || (usesChatGPT && !connectionConfigured)}
            onChange={(e) => chooseModel(e.target.value)}
          />
          <datalist id="available-models">
            {models?.map((m) => (
              <option value={m.id} key={m.id}>
                {m.name}
              </option>
            ))}
          </datalist>
        </label>
        {unlistedModel && (
          <p className="field-help" id="model-unlisted" role="status">
            Ce modèle ne figure pas dans la liste du fournisseur. Vérifiez son
            identifiant ou choisissez un autre modèle.
          </p>
        )}
        <p className="field-help" id="model-help">
          Aucun modèle n’est présélectionné. Votre choix est mémorisé sur ce
          navigateur pour votre compte et cet espace. Le test de connexion
          liste les modèles sans lancer de génération. Pour les recherches
          avec Openlegi, choisissez un modèle qui accepte les appels d’outils.
        </p>
        {settingsBusy && <Busy text="Vérification de la connexion…" />}
      </section>
      {canManage && <AIUsage key={identity.workspace.id} workspaceId={identity.workspace.id} />}
    </>
  );
  const decisionChips = decisions.length > 0 && (
    <div
      className="legi-selected judilibre-selected"
      role="group"
      aria-label="Décisions Judilibre sélectionnées"
    >
      <span>
        Judilibre · prochain envoi ({decisions.length}/{judilibreSelectionLimit}
        )
      </span>
      {decisions.map((d) => (
        <button
          key={d.id}
          type="button"
          aria-label={`Retirer ${d.title}`}
          title="Retirer cette décision"
          disabled={!!busy}
          onClick={() =>
            setDecisions((items) => items.filter((item) => item.id !== d.id))
          }
        >
          {d.environment === "sandbox" ? "Essai · " : ""}
          {d.title} ×
        </button>
      ))}
    </div>
  );
  function composer(home = false) {
    return (
      <div className={`composer ${home ? "home-composer" : ""}`}>
        {decisionChips}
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
            id={home ? undefined : "assistant-request"}
            aria-label="Votre demande juridique"
            aria-describedby={trial ? "trial-assistant-hint" : undefined}
            disabled={readOnly || !!busy || !requestDraft.ready}
            placeholder={
              home
                ? "Posez votre question juridique ou décrivez votre besoin…"
                : task.prompt
            }
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                if (!busy && !uploading) void send(prompt, undefined, home);
              }
            }}
          />
          {requestDraft.status}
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
              {!trial && (
                <>
                  <span className="separator" />
                  <select
                    aria-label="Fournisseur IA"
                    value={provider}
                    onChange={(e) => chooseProvider(e.target.value as Provider)}
                    disabled={!!busy || settingsBusy}
                  >
                    {providerIds.map((p) => (
                      <option key={p} value={p}>
                        {names[p]}
                      </option>
                    ))}
                  </select>
                  <span
                    className={`connection-dot ${connectionConfigured ? "ready" : ""}`}
                    title={
                      connectionConfigured
                        ? "Connexion configurée"
                        : "Connexion à configurer"
                    }
                  />
                </>
              )}
            </div>
            <div className="composer-controls">
              <button
                type="button"
                disabled={!!busy || uploading}
                className={`temporary-button ${temporary ? "active" : ""}`}
                aria-pressed={temporary}
                title="Activer ou désactiver la session temporaire"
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
                  onClick={() => requestInFlight.current?.controller.abort()}
                >
                  <Stop size={18} />
                </button>
              ) : (
                <button
                  className="send-button"
                  aria-label="Envoyer la demande"
                  disabled={trial || readOnly || !prompt.trim() || uploading}
                >
                  <ArrowUp size={21} />
                </button>
              )}
            </div>
          </div>
        </form>
        {usesChatGPT && connectionConfigured && (
          <p className="chatgpt-usage">
            Forfait ChatGPT utilisé <ChatGPTUsageLink />
          </p>
        )}
      </div>
    );
  }
  const reminders = (
    <DeadlineReminders
      key={identity.workspace.id}
      compact={desk}
      onMatter={(id, row) => visitMatter(id, "echeances", row)}
    />
  );
  return (
    <div
      className={`app-shell${desk ? " desk" : ""}${pinned ? " desk-pinned" : ""}`}
    >
      {showPlanWelcome && (
        <Modal
          title="Votre forfait ChatGPT est connecté"
          onClose={() => setShowPlanWelcome(false)}
        >
          <div className="chatgpt-welcome">
            <p>
              Les demandes envoyées avec ce mode utilisent le quota ou les
              crédits de votre compte ChatGPT. Vous pouvez suivre leur
              consommation dans les réglages de ChatGPT.
            </p>
            <div className="button-row">
              <button
                type="button"
                className="primary"
                onClick={() => setShowPlanWelcome(false)}
              >
                Compris
              </button>
              <ChatGPTUsageLink />
            </div>
          </div>
        </Modal>
      )}
      {chatReview && (
        <ChatReviewDialog
          draftMatterId={chatReview.draftMatterId}
          preview={chatReview.preview}
          destination={chatReview.destination}
          initialAliases={chatReview.aliases}
          initialPassages={chatReview.passages}
          client={chatReview.client}
          onClose={() => chatReview.finish()}
          onConfirm={chatReview.finish}
        />
      )}
      {!menuOpen && (
        <a className="workspace-skip" href="#workspace-main">
          Aller au contenu
        </a>
      )}
      <input
        type="file"
        ref={fileInput}
        hidden
        multiple
        accept=".pdf,.docx,.txt,.md"
        onChange={(e) => void handleUpload(e.target.files)}
      />
      {menuOpen && (
        <div className="sidebar-scrim" onClick={closeMenu} aria-hidden="true" />
      )}
      <div
        id="workspace-menu"
        onClick={(event) => {
          if (event.detail > 0 && (event.target as Element).closest("button"))
            event.currentTarget.dataset.dismissed = "true";
        }}
        onPointerLeave={(event) => {
          delete event.currentTarget.dataset.dismissed;
        }}
        role={menuOpen ? "dialog" : "complementary"}
        aria-modal={menuOpen || undefined}
        aria-label="Navigation de l’espace de travail"
        className={`sidebar ${menuOpen ? "open" : pinned ? "pinned" : ""}`}
        onKeyDown={(event) => {
          if (!menuOpen) return;
          if (event.key === "Escape") {
            event.preventDefault();
            closeMenu();
          } else if (event.key === "Tab") {
            const buttons = event.currentTarget.querySelectorAll<HTMLElement>(
              "button:not(:disabled), a[href]",
            );
            const first = buttons[0],
              last = buttons[buttons.length - 1];
            if (
              (event.shiftKey && event.target === first) ||
              (!event.shiftKey && event.target === last)
            ) {
              event.preventDefault();
              (event.shiftKey ? last : first).focus();
            }
          }
        }}
      >
        {menuOpen && (
          <button
            ref={closeMenuButton}
            className="sidebar-close"
            aria-label="Fermer le menu"
            onClick={closeMenu}
          >
            <X size={20} />
          </button>
        )}
        <button
          className="brand"
          aria-label="Peritumia"
          onClick={() => navigate("home")}
        >
          <span className="brand-mark" aria-hidden="true">
            P
          </span>
          <span className="brand-name">Peritumia</span>
          {pinned && (
            <span className="test-badge">{trial ? "Essai" : "Pilote"}</span>
          )}
        </button>
        <div className="workspace-label">
          <span className="workspace-avatar" aria-hidden="true">
            {scope === "team" ? <Buildings size={17} /> : <House size={17} />}
          </span>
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
          aria-label="Nouvelle recherche"
          title="Nouvelle recherche"
          disabled={readOnly || !!busy}
          onClick={() => newSession()}
        >
          <Plus size={18} />
          <span className="nav-text">Nouvelle recherche</span>
        </button>
        <nav aria-label="Navigation principale">
          <span className="nav-label">ESPACE DE TRAVAIL</span>
          {(
            [
              { id: "home", label: "Vue d’ensemble", icon: House },
              ...(canManage
                ? [{ id: "pilotage", label: "Pilotage", icon: ChartBar }]
                : []),
              { id: "assistant", label: "Assistant juridique", icon: Sparkle },
              { id: "templates", label: "Modèles juridiques", icon: Files },
              { id: "matters", label: "Mes dossiers", icon: FolderOpen },
              { id: "documents", label: "Mes documents", icon: FileText },
              { id: "cabinet", label: "Clients et cabinet", icon: Users },
              { id: "sources", label: "Sources juridiques", icon: BookOpen },
            ] as { id: Page; label: string; icon: Icon }[]
          ).map((n) => (
            <button
              key={n.id}
              aria-label={n.label}
              title={n.label}
              className={page === n.id ? "active" : ""}
              aria-current={page === n.id ? "page" : undefined}
              disabled={
                readOnly && (n.id === "assistant" || n.id === "templates")
              }
              onClick={() => {
                if (n.id === "matters") setSelectedMatter("");
                if (n.id === "cabinet") setCabinetView("clients");
                navigate(n.id);
              }}
            >
              <n.icon size={19} weight="regular" />
              <span className="nav-text">{n.label}</span>
              {n.id === "matters" && activeMatters.length > 0 && (
                <span className="nav-count">{activeMatters.length}</span>
              )}
            </button>
          ))}
        </nav>
        {state.conversations.length > 0 && (
          <div className="sidebar-history">
            <span className="nav-label">CONVERSATIONS RÉCENTES</span>
            {state.conversations.slice(0, 4).map((c) => (
              <button key={c.id} onClick={() => loadConversation(c)}>
                <ChatsCircle size={15} />
                <span>{c.title}</span>
              </button>
            ))}
          </div>
        )}
        <div className="sidebar-bottom">
          <button
            aria-label="Paramètres"
            title="Paramètres"
            aria-current={page === "settings" ? "page" : undefined}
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
            <div className="profile-avatar" aria-hidden="true">
              {identity.user.name.trim().slice(0, 1)}
            </div>
            <div>
              {identity.user.name}
              <small>{identity.user.email}</small>
            </div>
          </button>
        </div>
      </div>
      <main
        id="workspace-main"
        ref={mainContent}
        tabIndex={-1}
        inert={menuOpen}
        className={`main ${page === "editor" ? "editor-page" : page === "assistant" ? "assistant-main" : ""}`}
      >
        <header className="topbar">
          <div className="breadcrumb">
            <button
              ref={menuButton}
              className="workspace-menu-trigger"
              aria-label={pinned ? "Réduire le menu" : "Ouvrir le menu"}
              title={pinned ? "Réduire le menu" : "Ouvrir le menu"}
              aria-controls="workspace-menu"
              aria-expanded={menuOpen || pinned}
              onClick={() => {
                if (desk && wideDesk) setRailOnly(!railOnly);
                else setMenuOpen(true);
              }}
            >
              <SidebarSimple size={19} /> {!pinned && "Menu"}
            </button>
            <span className="workspace-divider" aria-hidden="true" />
            {page === "editor" ? (
              <h1>{pageTitles[page]}</h1>
            ) : (
              <strong title={pageTitles[page]}>{pageTitles[page]}</strong>
            )}
          </div>
          <div className="topbar-actions">
            <button
              className="workspace-finder"
              aria-label="Recherche dans tout l’espace"
              title="Rechercher ou lancer une commande · Ctrl K ou ⌘ K"
              aria-keyshortcuts="Control+k Meta+k"
              onClick={() => showFinder(true)}
            >
              <MagnifyingGlass size={17} />
              <span>Recherche et commandes</span>
              <kbd>
                {/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}
              </kbd>
            </button>
            <button
              className="top-search"
              aria-label="Rechercher un dossier"
              title="Rechercher un dossier"
              onClick={() => {
                setSelectedMatter("");
                setFilter("");
                navigate("matters");
                requestAnimationFrame(() => matterSearchRef.current?.focus());
              }}
            >
              <Folders size={18} />
              <span>Rechercher un dossier</span>
            </button>
            {desk && reminders}
            <span className="top-divider" />
            <button
              className="workspace-wordmark"
              aria-label="Peritumia, revenir à l’accueil"
              onClick={() => navigate("home")}
            >
              Peritumia <small>{trial ? "Essai" : "Pilote"}</small>
            </button>
          </div>
        </header>
        {!desk && reminders}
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
            <span>
              {error}
              {usesChatGPT && /limite d’usage ChatGPT/i.test(error) && (
                <>
                  {" "}
                  <ChatGPTUsageLink />
                </>
              )}
            </span>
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
              void refresh().catch((e) => setError(e.message));
              navigate("editor");
            }}
          />
        )}
        {page === "cabinet" && (
          <Suspense fallback={<Busy text="Ouverture du cabinet…" />}>
            <CabinetHub
              view={cabinetView}
              onView={setCabinetView}
              onMatter={visitMatter}
              onContract={visitContract}
              onVersion={openVersion}
            />
          </Suspense>
        )}
        {page === "pilotage" && canManage && (
          <Suspense fallback={<Busy text="Ouverture du pilotage…" />}>
            <PracticeDashboard
              onMatter={visitMatter}
              onContract={visitContract}
              onVersion={openVersion}
            />
          </Suspense>
        )}
        {page === "home" && (
          <div className="home-content">
            <div className="home-intro">
              <div>
                <h1>Votre espace de travail</h1>
                <p className="home-introduction">
                  {readOnly
                    ? "Retrouvez les dossiers et les documents partagés par le cabinet."
                    : "Retrouvez vos dossiers, traitez les demandes en attente ou commencez un document."}
                </p>
              </div>
              <div className="home-links">
                {canManage && (
                  <button
                    className="secondary"
                    aria-label="Pilotage du cabinet"
                    onClick={() => navigate("pilotage")}
                  >
                    <ChartBar size={17} aria-hidden />
                    <span>
                      Pilotage
                      <span className="home-link-detail"> du cabinet</span>
                    </span>
                  </button>
                )}
                <button
                  className="primary"
                  aria-label={
                    readOnly
                      ? "Consulter les documents"
                      : "Parcourir les modèles"
                  }
                  onClick={() => navigate(readOnly ? "documents" : "templates")}
                >
                  {readOnly ? <FileText size={17} /> : <Files size={17} />}
                  {readOnly ? (
                    "Consulter les documents"
                  ) : (
                    <span>
                      <span className="home-link-detail">Parcourir les </span>
                      modèles
                    </span>
                  )}
                </button>
              </div>
            </div>
            {trial && (
              <TrialGuide
                matters={state.matters}
                onMatter={visitMatter}
                onBilling={canManage ? () => showCabinet("billing") : undefined}
                onAccount={() => {
                  setSettingsTab("team");
                  navigate("settings");
                }}
              />
            )}
            <DocumentMentions
              onOpen={(id) =>
                void openHit({ kind: "draft", id, title: "", excerpt: "" })
              }
            />
            {!readOnly && (
              <>
                <AgentInbox onOpen={(id) => visitMatter(id, "gestion")} />
                <ResearchInbox onOpen={(id) => visitMatter(id, "citations")} />
              </>
            )}
            {!readOnly && !trial && (
              <div className="home-question">
                {composer(true)}
                <div className="composer-caption">
                  <span>
                    {temporary
                      ? "Session temporaire"
                      : connectionConfigured && model
                        ? `IA sélectionnée · ${names[provider]} · ${model}`
                        : connectionConfigured
                          ? "Choisissez un modèle IA pour envoyer votre demande."
                          : "Une connexion IA est nécessaire pour envoyer votre demande."}
                  </span>
                  <button
                    disabled={!!busy}
                    onClick={() => {
                      setSettingsTab("ai");
                      navigate("settings");
                    }}
                  >
                    {connectionConfigured
                      ? model ? "Changer de modèle" : "Choisir un modèle"
                      : canManage ? "Configurer mon IA" : "Voir la connexion IA"}
                    <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            )}
            {!readOnly && <ResumeWork state={state} onResume={resumeForm} />}
            <div className="home-bottom">
              {!readOnly && (
                <PendingActions
                  onContract={visitContract}
                  pieces={state.pieces}
                  revision={approvalRevision}
                  onAccepted={() =>
                    void refresh().catch((e) =>
                      setError(
                        "Pièce acceptée. Actualisation du dossier impossible. " +
                          e.message,
                      ),
                    )
                  }
                  onPiece={openPiece}
                  onProcedure={(id) => visitMatter(id, "gestion")}
                  onVersion={openVersion}
                />
              )}
              <section className="recent-section">
                <div className="section-heading compact">
                  <h2>Vos dossiers récents</h2>
                  <button
                    className="text-button"
                    onClick={() => {
                      setSelectedMatter("");
                      setFilter("");
                      setShowClosed(false);
                      navigate("matters");
                    }}
                  >
                    Voir les dossiers
                    <ArrowRight size={14} />
                  </button>
                </div>
                {activeMatters.length ? (
                  activeMatters.slice(0, 3).map((m) => (
                    <button
                      className="recent-row"
                      key={m.id}
                      onClick={() => {
                        visitMatter(m.id);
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
                ) : state.matters.length ? (
                  <div className="first-matter">
                    <FolderOpen size={27} weight="light" />
                    <strong>Aucun dossier actif</strong>
                    <button
                      className="secondary"
                      onClick={() => {
                        setSelectedMatter("");
                        setFilter("");
                        setShowClosed(true);
                        navigate("matters");
                      }}
                    >
                      Voir les dossiers clos
                    </button>
                  </div>
                ) : (
                  <div className="first-matter">
                    <FolderOpen size={27} weight="light" />
                    <div>
                      <strong>
                        {readOnly
                          ? "Aucun dossier partagé"
                          : "Aucun dossier pour le moment"}
                      </strong>
                      <p>
                        {readOnly
                          ? "Les dossiers partagés par le cabinet apparaîtront ici."
                          : "Réunissez les pièces et les travaux d’un même client."}
                      </p>
                    </div>
                    {!readOnly && (
                      <button
                        className="secondary"
                        onClick={() => setModal("matter")}
                      >
                        <Plus size={16} /> Créer un dossier
                      </button>
                    )}
                  </div>
                )}
              </section>
            </div>
            {!readOnly && (
              <>
                <div className="section-heading">
                  <h2>Choisir un parcours</h2>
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
              </>
            )}
            <section className="openlegi-card">
              <div className="openlegi-heading">
                <BookOpen size={21} />
                <span>Sources juridiques</span>
                <span
                  className={`connection-dot ${status?.openlegi.connected ? "ready" : ""}`}
                />
              </div>
              <p>
                Consultez la bibliothèque LEGI locale ou recherchez une
                référence en ligne avec Openlegi.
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
            {onboarding && onboarding.status !== "completed" && (
              <div className="setup-invitation home-setup">
                <div>
                  <strong>Configuration de l’espace</strong>
                  <p>Reprenez les premiers pas là où vous les avez laissés.</p>
                </div>
                <button
                  className="secondary"
                  onClick={() => void resumeSetup()}
                >
                  Reprendre la configuration
                </button>
              </div>
            )}
          </div>
        )}
        {page === "templates" && (
          <Suspense fallback={<Busy text="Ouverture des modèles…" />}>
            <WorkflowLibrary
              custom={state.teamTemplates ?? []}
              manageTemplates={canManage}
              team={scope === "team"}
              onPublish={(template) => {
                setState((old) => ({
                  ...old,
                  teamTemplates: [
                    template,
                    ...(old.teamTemplates ?? []).filter(
                      (t) => t.id !== template.id,
                    ),
                  ],
                }));
                setNotice(
                  `Modèle publié dans ${scope === "team" ? "le cabinet" : "votre espace personnel"} · ${template.title} (v${template.revision}).`,
                );
              }}
              matters={state.matters}
              pieces={state.pieces}
              defaultMatterId={
                resumeRequest?.matterId ?? (selectedMatter || matterId)
              }
              disabled={!!busy || uploading}
              onPrepare={prepareWork}
              onAssemble={assembleContract}
              onImport={async (file, mid, temp) => {
                const piece = await uploadPiece(file, mid, temp);
                if (!temp) await refresh();
                return piece;
              }}
              onOutline={async (value) => {
                const template = findWorkflow(
                  value.workflow.templateId,
                  state.teamTemplates,
                )!;
                if (template.wordFile) {
                  await openTemplateWord(
                    template,
                    value.workflow.answers,
                    value.matterId,
                    value.temporary,
                  );
                  return;
                }
                if (
                  !(await createDraft(
                    workflowForWord(
                      workflowOutline(value.workflow, state.teamTemplates),
                    ),
                    `${template.title} — trame`,
                    value.matterId,
                    value.temporary,
                  ))
                )
                  throw new Error(
                    "La trame n’a pas été ouverte. Votre préparation est conservée dans ce formulaire.",
                  );
              }}
            />
          </Suspense>
        )}
        {page === "assistant" && (
          <div className="assistant-page">
            <div className="assistant-scroll">
              <div className="assistant-top">
                <div>
                  <h1>
                    {workflowTemplate?.title ||
                      (messages.length ? task.title : "Assistant juridique")}
                  </h1>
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
                {!workflow && !messages.length && (
                  <label className="assistant-option">
                    <span>Mission</span>
                    <select
                      aria-label="Mission juridique"
                      disabled={!!busy}
                      value={task.id}
                      onChange={(e) => {
                        const next = tasks.find(
                          (item) => item.id === e.target.value,
                        );
                        if (next) setTask(next);
                      }}
                    >
                      {tasks.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="assistant-option">
                  <span>Dossier</span>
                  <select
                    aria-label="Dossier de la conversation"
                    disabled={!!busy || messages.length > 0}
                    value={matterId}
                    onChange={(e) => {
                      setMatterRequest(undefined);
                      setMatterId(e.target.value);
                      setPrompt("");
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
                <div
                  className="segmented"
                  role="group"
                  aria-label="Mode de réponse"
                >
                  <button
                    className={!guided ? "selected" : ""}
                    aria-pressed={!guided}
                    onClick={() => setGuided(false)}
                    disabled={!!busy}
                  >
                    Mode direct
                  </button>
                  <button
                    className={guided ? "selected" : ""}
                    aria-pressed={guided}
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
                  Pièces ({attached.length})
                </button>
              </div>
              {allowCheck && (
                <FileCheckSelect
                  value={fileCheck}
                  disabled={!!busy}
                  onChange={setFileCheck}
                />
              )}
              {workflow && workflowTemplate && (
                <div className="workflow-context">
                  <div>
                    <strong>Fiche de préparation</strong>
                    <span>
                      {guided
                        ? workflow.planApproved
                          ? "Plan validé · production"
                          : messages.some((m) => m.role === "assistant")
                            ? "Plan à valider"
                            : "Plan à préparer"
                        : workflowTemplate.kind === "analysis"
                          ? "Analyse directe"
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
                    <h2>{workflow ? "Relire la demande" : task.title}</h2>
                    <p>
                      {workflow
                        ? "Votre demande reprend la fiche et les pièces sélectionnées. Vous pouvez la modifier avant l’envoi."
                        : guided
                          ? "Décrivez votre situation. L’assistant précise les faits et vous propose un plan à valider."
                          : task.description}
                    </p>
                    {!workflow && (
                      <div
                        className="starter-prompts"
                        role="group"
                        aria-label="Exemples de demandes"
                      >
                        {(
                          {
                            research: [
                              "Identifier les textes applicables à ma situation",
                              "Rechercher une jurisprudence sur une question précise",
                            ],
                            analysis: [
                              "Repérer les clauses à négocier pour mon client",
                              "Comparer les obligations dans deux versions du contrat",
                            ],
                            contract: [
                              "Préparer le plan d’un contrat de prestation",
                              "Rédiger les obligations des parties à partir de mes notes",
                            ],
                            procedure: [
                              "Préparer un projet d’assignation à partir des faits",
                              "Organiser les demandes et les pièces de mon acte",
                            ],
                            response: [
                              "Recenser les arguments des conclusions adverses",
                              "Préparer une réponse à chaque moyen soulevé",
                            ],
                            summary: [
                              "Établir la chronologie des faits et des pièces",
                              "Résumer les points établis et ceux à vérifier",
                            ],
                          }[task.id] || []
                        ).map((s) => (
                          <button
                            key={s}
                            onClick={() => {
                              setPrompt(s);
                              document
                                .getElementById("assistant-request")
                                ?.focus();
                            }}
                          >
                            {s}
                            <ArrowUpRight size={16} />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {messages.map((m, i) => (
                  <article className={`message ${m.role}`} key={i}>
                    <div className="message-avatar" aria-hidden="true">
                      {m.role === "user" ? (
                        identity.user.name.trim().slice(0, 1)
                      ) : (
                        <Scales size={18} />
                      )}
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
                        pieceReferences={referencesFor(m)}
                        availablePieceIds={availablePieceIds}
                        onCitation={(id, page) => {
                          const piece = availablePieces.get(id);
                          if (piece) openPiece(piece, page);
                        }}
                      />
                      {m.sources && (
                        <AssistantSources
                          text={m.content}
                          sources={m.sources}
                        />
                      )}
                      {m.notices && (
                        <aside
                          className="document-notices"
                          role="note"
                          aria-labelledby={`message-notices-${i}`}
                        >
                          <strong id={`message-notices-${i}`}>
                            {m.documentStage === "invalid"
                              ? "Projet à reprendre avant l’ouverture dans Word"
                              : m.documentStage
                                ? "Points à vérifier · hors document"
                                : "Points à vérifier · exclus de la copie et de Word"}
                          </strong>
                          <Markdown
                            text={m.notices}
                            pieceReferences={referencesFor(m)}
                            availablePieceIds={availablePieceIds}
                            onCitation={(id, page) => {
                              const piece = availablePieces.get(id);
                              if (piece) openPiece(piece, page);
                            }}
                          />
                        </aside>
                      )}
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
                            {m.notices && !m.documentStage
                              ? "Copier la réponse"
                              : "Copier"}
                          </button>
                          {(m.documentStage === "invalid" ||
                            (m.documentStage === "plan" &&
                              guided && workflow && !workflow.planApproved)) &&
                            m.documentRetry &&
                            i === messages.length - 1 && !prompt.trim() && (
                              <button
                                disabled={readOnly || !!busy || !requestDraft.ready}
                                onClick={() => {
                                  setPrompt(m.documentRetry!);
                                  document.getElementById("assistant-request")?.focus();
                                }}
                              >
                                <PenNib size={14} />{" "}
                                {m.documentStage === "plan"
                                  ? "Raccourcir le plan"
                                  : "Préparer une correction"}
                              </button>
                            )}
                          {(!m.documentStage ||
                            m.documentStage === "draft") && (
                            <>
                              <button
                                onClick={() => void openAssistantResponse(m)}
                              >
                                <PenNib size={14} />
                                Ouvrir dans l’éditeur
                              </button>
                              {!!m.privateAliases?.length && (
                                <button
                                  onClick={() =>
                                    void openAssistantResponse(
                                      m,
                                      nameSubstitution(
                                        m.privateAliases!,
                                        true,
                                      )(m.content),
                                    )
                                  }
                                >
                                  <PenNib size={14} /> Ouvrir avec les noms
                                  rétablis
                                </button>
                              )}
                            </>
                          )}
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
                  ? "Session temporaire · les échanges et nouveaux imports ne sont pas enregistrés."
                  : !trial &&
                    "Les échanges sont enregistrés après chaque réponse."}{" "}
                {trial ? (
                  <span id="trial-assistant-hint">
                    Envoi à l’IA désactivé dans le cabinet d’essai.
                  </span>
                ) : (
                  status && (
                    <button
                      type="button"
                      className="text-button"
                      disabled={!!busy}
                      onClick={() => {
                        setSettingsTab("ai");
                        navigate("settings");
                      }}
                    >
                      {connectionConfigured && model
                        ? "Changer de modèle"
                        : "Configurer l’IA pour envoyer"}
                    </button>
                  )
                )}
              </p>
            </div>
          </div>
        )}
        {page === "matters" &&
          (currentMatter ? (
            <MatterWorkspace
              temporary={temporary}
              key={currentMatter.id}
              matter={currentMatter}
              pieces={matterPieces}
              drafts={matterDrafts}
              conversations={matterConversations}
              readOnly={readOnly}
              uploading={uploading}
              section={matterSection}
              onSelect={setMatterSection}
              onBack={() => {
                setShowClosed(!!currentMatter.closedAt);
                selectMatter("");
                requestAnimationFrame(() => {
                  const row = document.querySelector<HTMLElement>(
                    '.matter-directory [data-matter-id="' +
                      currentMatter.id +
                      '"]',
                  );
                  if (row) {
                    row.focus({ preventScroll: true });
                    row.scrollIntoView({ block: "nearest" });
                  } else mainContent.current?.focus({ preventScroll: true });
                });
              }}
              onStart={(preparation) =>
                newSession(tasks[0], currentMatter.id, preparation)
              }
              preparingDisabled={!!busy || uploading}
              onCreate={() =>
                void createDraft("", "Nouveau document", currentMatter.id)
              }
              onImport={() => importFiles(currentMatter.id, false, false)}
              onDraft={openDraft}
              onPiece={openPiece}
              onConversation={loadConversation}
              panels={{
                gestion: (
                  <section className="matter-management">
                    <h2>Gestion du dossier</h2>
                    <div>
                      <h3>Parties et coordonnées</h3>
                      {currentMatter.contacts && (
                        <details className="matter-contact">
                          <summary>Coordonnées du dossier</summary>
                          {currentMatter.contacts}
                        </details>
                      )}

                      {readOnly && !currentMatter.contacts && (
                        <p>Coordonnées non renseignées.</p>
                      )}
                      {!readOnly && (
                        <IntakePanel
                          onChange={() => setCompanyRevision((n) => n + 1)}
                          key={currentMatter?.id ?? "registry"}
                          matter={currentMatter}
                          team={scope === "team"}
                          onCreate={(file) => {
                            setOpeningContact(file);
                            setModal("matter");
                          }}
                        />
                      )}
                    </div>
                    <div>
                      <h3>Accès et organisation</h3>
                      <MatterControls
                        key={"controls-" + currentMatter.id}
                        onAsk={
                          busy || uploading || readOnly
                            ? undefined
                            : (text) => {
                                newSession(
                                  tasks[0],
                                  currentMatter.id,
                                  undefined,
                                  "analysis",
                                );
                                setPrompt(text);
                                setPieceIds([]);
                              }
                        }
                        matter={currentMatter}
                        user={identity.user.id}
                        drafts={matterDrafts}
                        readOnly={readOnly}
                        refresh={async () => {
                          setNotebookRevision((n) => n + 1);
                          await refresh();
                        }}
                        onDraft={openDraft}
                        onVersion={openVersion}
                      />
                    </div>
                    <div>
                      <h3>Clôture et conservation</h3>
                      <Suspense
                        fallback={<Busy text="Ouverture de la rubrique…" />}
                      >
                        <MatterClosure
                          key={"closure-" + currentMatter.id}
                          matter={currentMatter}
                          readOnly={readOnly}
                          onChanged={(updated) => {
                            setState((old) => ({
                              ...old,
                              matters: old.matters.map((m) =>
                                m.id === updated.id ? updated : m,
                              ),
                            }));
                            window.dispatchEvent(new Event(deadlinesChanged));
                          }}
                        />
                      </Suspense>
                    </div>
                    {!readOnly && (
                      <div className="matter-delete">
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
                    )}
                  </section>
                ),
                analyse: (
                  <Suspense
                    fallback={<Busy text="Ouverture de la rubrique…" />}
                  >
                    <CaseAnalysis
                      onSection={setMatterSection}
                      key={currentMatter.id}
                      matter={currentMatter}
                      pieces={matterPieces}
                      readOnly={readOnly}
                      onOpen={openPiece}
                      onDraft={(text, title, internalOnly) =>
                        createDraft(
                          text,
                          title,
                          currentMatter.id,
                          false,
                          internalOnly,
                        )
                      }
                      onAsk={
                        busy || uploading || readOnly
                          ? undefined
                          : (prompt, ids) => {
                              newSession(
                                tasks[0],
                                currentMatter.id,
                                undefined,
                                "analysis",
                              );
                              setPrompt(prompt);
                              setPieceIds(ids);
                            }
                      }
                    />
                  </Suspense>
                ),
                entreprises: (
                  <Suspense
                    fallback={<Busy text="Ouverture de la rubrique…" />}
                  >
                    <MatterCompanies
                      key={currentMatter.id}
                      matter={currentMatter}
                      revision={companyRevision}
                      readOnly={readOnly}
                      team={scope === "team"}
                      onImport={updatePiece}
                      onSettings={() => {
                        setSettingsTab("inpi");
                        navigate("settings");
                      }}
                      onDraft={(text, title) =>
                        createDraft(text, title, currentMatter.id, false)
                      }
                    />
                  </Suspense>
                ),
                pieces: (
                  <MatterPieces
                    key={`pieces-${currentMatter.id}`}
                    matter={currentMatter}
                    pieces={matterPieces}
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
                    onChange={updatePiece}
                  />
                ),
                revue: (
                  <Suspense
                    fallback={<Busy text="Ouverture de la rubrique…" />}
                  >
                    <DocumentReviews
                      key={"reviews-" + currentMatter.id}
                      matterId={currentMatter.id}
                      pieces={matterPieces}
                      readOnly={readOnly}
                      onPiece={openPiece}
                    />
                  </Suspense>
                ),
                audience: (
                  <Suspense
                    fallback={<Busy text="Ouverture de la rubrique…" />}
                  >
                    <HearingBundle
                      key={"hearing-" + currentMatter.id}
                      matter={currentMatter}
                      readOnly={readOnly}
                      onSaved={refresh}
                      onDraft={openDraft}
                    />
                  </Suspense>
                ),
                remises: (
                  <Suspense
                    fallback={<Busy text="Ouverture de la rubrique…" />}
                  >
                    <MatterDelivery
                      onDraft={openDraft}
                      onPiece={openPiece}
                      drafts={matterDrafts}
                      key={"delivery-" + currentMatter.id}
                      matterId={currentMatter.id}
                      pieces={matterPieces}
                      readOnly={readOnly}
                    />
                  </Suspense>
                ),
                suivi: (
                  <MatterNotebook
                    key={"notes-" + currentMatter.id}
                    matterId={currentMatter.id}
                    pieces={matterPieces}
                    drafts={matterDrafts}
                    refreshKey={notebookRevision}
                    readOnly={readOnly}
                    onEdit={setNoteEditor}
                    onPiece={openPiece}
                    onVersion={(d, id) => {
                      setHistoryVersion(id);
                      setHistoryDraft(d);
                    }}
                  />
                ),
                litige: (
                  <Suspense
                    fallback={<Busy text="Ouverture de la rubrique…" />}
                  >
                    <LitigationTools
                      onDraft={(text: string, title: string) =>
                        createDraft(text, title, currentMatter.id, false)
                      }
                      section={
                        isLitigationSection(matterSection)
                          ? matterSection
                          : undefined
                      }
                      onAttach={
                        readOnly || busy || uploading
                          ? undefined
                          : (d) => attachDecision(d, currentMatter.id)
                      }
                      drafts={matterDrafts}
                      key={"litigation-" + currentMatter.id}
                      matterId={currentMatter.id}
                      pieces={matterPieces}
                      readOnly={readOnly}
                    />
                  </Suspense>
                ),
                client: (
                  <ClientFollowup
                    onPiecesChanged={refresh}
                    key={"client-" + currentMatter.id}
                    focusId={
                      matterSection === "client" ? focusRowId : undefined
                    }
                    matter={currentMatter}
                    pieces={matterPieces}
                    templates={state.teamTemplates ?? []}
                    readOnly={readOnly}
                    refreshKey={notebookRevision}
                  />
                ),
                "contrats-signes": (
                  <SignedContracts
                    target={
                      contractTarget?.matterId === currentMatter.id
                        ? {
                            ...contractTarget,
                            onDone: () => setContractTarget(undefined),
                          }
                        : undefined
                    }
                    key={"contracts-" + currentMatter.id}
                    matterId={currentMatter.id}
                    matters={state.matters}
                    readOnly={readOnly}
                  />
                ),
                options: (
                  <ResolutionSheetPanel
                    key={"options-" + currentMatter.id}
                    matterId={currentMatter.id}
                    readOnly={readOnly}
                  />
                ),
                echeances: (
                  <DeadlinePanel
                    key={"dates-" + currentMatter.id}
                    focusId={
                      matterSection === "echeances" ? focusRowId : undefined
                    }
                    matter={currentMatter}
                    pieces={state.pieces}
                    readOnly={readOnly}
                    onPiece={openPiece}
                    onVersion={openVersion}
                  />
                ),
                honoraires: (
                  <MatterFees
                    key={"fees-" + currentMatter.id}
                    matter={currentMatter}
                    readOnly={readOnly}
                  />
                ),
                aide: (
                  <LegalAid
                    key={"aid-" + currentMatter.id}
                    matters={state.matters}
                    matterId={currentMatter.id}
                    readOnly={readOnly}
                  />
                ),
                travaux: (
                  <MatterWorkList
                    custom={state.teamTemplates}
                    readOnly={readOnly}
                    key={currentMatter.id}
                    drafts={matterDrafts}
                    conversations={matterConversations}
                    onDraft={openDraft}
                    onConversation={loadConversation}
                    onCreate={() =>
                      void createDraft("", "Nouveau document", currentMatter.id)
                    }
                    onModel={() => navigate("templates")}
                  />
                ),
              }}
            />
          ) : (
            <div className="standard-content matter-journey">
              <MatterDirectory
                state={state}
                readOnly={readOnly}
                team={scope === "team"}
                showClosed={showClosed}
                setShowClosed={setShowClosed}
                filter={filter}
                setFilter={setFilter}
                searchRef={matterSearchRef}
                onNew={() => setModal("matter")}
                onTriage={() => showTriage(true)}
                onContact={(file) => {
                  setOpeningContact(file);
                  setModal("matter");
                }}
                onPiece={openPiece}
                onVersion={openVersion}
                onMatter={setSelectedMatter}
                view={directoryView}
                onView={setDirectoryView}
              />
            </div>
          ))}
        {page === "documents" && (
          <div className="standard-content document-journey">
            <div className="page-heading">
              <div>
                <h1>Mes documents</h1>
              </div>
              {!readOnly && (
                <button className="primary" onClick={() => void createDraft()}>
                  <Plus size={17} />
                  Nouveau document
                </button>
              )}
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
            {scope === "team" && !readOnly && (
              <AssignedApprovals
                revision={approvalRevision}
                onOpen={(request) =>
                  openVersion(request.draftId, request.versionId)
                }
              />
            )}
            <CabinetMemory onOpen={openVersion} />
            {state.drafts.length ? (
              <div className="document-register">
                {state.drafts.map((d) => (
                  <div className="document-card" key={d.id}>
                    <button
                      className="document-preview"
                      aria-label={`Ouvrir ${d.title}`}
                      onClick={() => {
                        openDraft(d);
                      }}
                    >
                      <FileText size={24} weight="light" aria-hidden="true" />
                      <div>
                        <h2>{d.title}</h2>
                        {d.internalOnly && (
                          <small>Note interne · diffusion bloquée</small>
                        )}
                        <p className="document-excerpt">
                          {documentText(d.html.slice(0, 2500)).slice(0, 180) ||
                            "Document vide"}
                        </p>
                      </div>
                    </button>
                    <div className="document-card-footer">
                      <div>
                        <span>
                          {state.matters.find((m) => m.id === d.matterId)
                            ?.title || "Sans dossier"}
                        </span>
                        <time dateTime={d.updatedAt}>
                          {formatDate(d.updatedAt)}
                        </time>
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
                title={
                  readOnly
                    ? "Aucun document partagé"
                    : "Aucun document pour le moment"
                }
                description={
                  readOnly
                    ? "Les documents des dossiers partagés apparaîtront ici."
                    : "Les actes rédigés dans l’éditeur ou préparés à partir d’un modèle apparaîtront ici avec leur historique."
                }
              />
            )}
          </div>
        )}
        {draft && (
          <div hidden={page !== "editor"}>
            <div className="draft-banner">
              <button
                className="text-button editor-back"
                onClick={() => navigate("documents")}
              >
                ← Mes documents
              </button>
              {draft.matterId &&
                state.matters.some((m) => m.id === draft.matterId) && (
                  <button
                    className="text-button draft-matter"
                    onClick={() => visitMatter(draft.matterId, "travaux")}
                  >
                    <FolderOpen size={16} />
                    Retour au dossier
                  </button>
                )}
              <span role="status">
                {dirty
                  ? "Modifications non enregistrées"
                  : "Document enregistré"}
              </span>
              {dirty && !state.drafts.some((item) => item.id === draft.id) && (
                <span>Enregistrer conservera ce document localement.</span>
              )}
            </div>
            {draft.internalOnly && (
              <InternalDocument
                key={draft.id}
                draft={draft}
                disabled={readOnly || dirty || !!busy}
                onCreated={async (copy) => {
                  await openDraft(copy);
                  await refresh();
                  setNotice(
                    "Projet distinct créé. Vérifiez le contenu et faites viser cette version si nécessaire.",
                  );
                }}
              />
            )}
            <Suspense fallback={<Busy text="Ouverture de l’éditeur…" />}>
              <Editor
                role={identity.workspace.role}
                trial={trial}
                readOnly={readOnly}
                key={`${draft.id}:${editorRevision}`}
                onHistory={() => setHistoryDraft(draft)}
                historyAvailable={state.drafts.some((d) => d.id === draft.id)}
                draft={draft}
                savedDraft={state.drafts.find((d) => d.id === draft.id)}
                dirty={dirty}
                temporaryWord={
                  temporaryWord.current?.draftId === draft.id
                    ? temporaryWord.current
                    : undefined
                }
                matters={state.matters}
                onChange={(d) => {
                  draftVersion.current++;
                  setDraft(d);
                  setDirty(true);
                }}
                onSaved={(d, automatic) => void officeDraftSaved(d, automatic)}
                startWritingSession={
                  page === "editor" ? startWritingSession : undefined
                }
                writingSession={editorSession}
                onAsk={(q, t, onSuccess) =>
                  void send(q, t, false, undefined, onSuccess)
                }
                busy={busy}
                answer={editorAnswer?.content ?? ""}
                notices={editorAnswer?.notices}
                aliases={editorAliases}
                onRestoreNames={
                  editorAnswer && editorAliases.length && editorSession
                    ? () => {
                        if (editorSession.aborted) return;
                        setEditorAnswer({
                          ...editorAnswer,
                          content: nameSubstitution(
                            editorAliases,
                            true,
                          )(editorAnswer.content),
                        });
                      }
                    : undefined
                }
              />
            </Suspense>
          </div>
        )}
        {page === "sources" && (
          <div className="standard-content sources-page">
            <div className="page-heading">
              <div>
                <h1>Sources juridiques</h1>
                <p>
                  Consultez les textes, décisions et publications officielles
                  sans clé IA.
                </p>
              </div>
              {sourceMode === "openlegi" && (
                <span className="status-badge">
                  <span />
                  {status?.openlegi.connected
                    ? "Openlegi connecté"
                    : status?.openlegi.configured
                      ? "Connexion à vérifier"
                      : scope === "team"
                        ? "Connexion du cabinet requise"
                        : "Connexion personnelle requise"}
                </span>
              )}
            </div>
            <div
              className="source-tabs"
              role="group"
              aria-label="Source documentaire"
            >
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
              <button
                aria-pressed={sourceMode === "judilibre"}
                onClick={() => setSourceMode("judilibre")}
              >
                Judilibre
              </button>
              <button
                aria-pressed={sourceMode === "official"}
                onClick={() => setSourceMode("official")}
              >
                BOFiP, EUR-Lex et régulateurs
              </button>
            </div>
            {decisionChips}
            {(legiArticles.length > 0 || decisions.length > 0) && (
              <button
                className="secondary"
                onClick={() => navigate("assistant")}
              >
                Continuer avec l’assistant ·{" "}
                {legiArticles.length + decisions.length} source(s)
                {decisions.length === 0 && " LEGI"}
              </button>
            )}
            {sourceMode === "local" ? (
              <Suspense
                fallback={<Busy text="Ouverture de la bibliothèque LEGI…" />}
              >
                <LegiBrowser
                  key={matterId + ":" + temporary}
                  temporary={temporary}
                  matterId={matterId}
                  onOpenVersion={(id, version) => {
                    const doc = state.drafts.find((d) => d.id === id);
                    if (doc) {
                      setHistoryVersion(version);
                      setHistoryDraft(doc);
                    } else {
                      setError("Le document a changé. Rechargez votre espace.");
                    }
                  }}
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
              </Suspense>
            ) : sourceMode === "official" ? (
              <Suspense fallback={<Busy text="Ouverture des publications…" />}>
                <OfficialSources
                  key={matterId + ":" + temporary}
                  matterId={matterId}
                  matters={activeMatters}
                  temporary={temporary}
                  create={readOnly ? undefined : createDraft}
                />
              </Suspense>
            ) : sourceMode === "judilibre" ? (
              <Suspense fallback={<Busy text="Ouverture de Judilibre…" />}>
                <JudilibreSearch
                  key={matterId + ":" + temporary}
                  temporary={temporary}
                  matterId={matterId}
                  onAttach={readOnly || busy ? undefined : attachDecision}
                  onSettings={() => {
                    setSettingsTab("judilibre");
                    navigate("settings");
                  }}
                />
              </Suspense>
            ) : (
              <>
                {!status?.openlegi.configured && (
                  <div className="sources-connection-prompt">
                    <div>
                      <h2>
                        {scope === "team"
                          ? "Connexion Openlegi du cabinet"
                          : "Connectez votre compte Openlegi"}
                      </h2>
                      <p>
                        {scope === "team"
                          ? canManage
                            ? "Configurez la connexion du cabinet pour permettre aux membres de consulter les sources en ligne."
                            : "Demandez à un administrateur du cabinet de configurer l’accès aux sources en ligne."
                          : "Ajoutez la connexion MCP fournie avec votre accès Openlegi pour interroger les sources en ligne."}
                      </p>
                    </div>
                    <button
                      className="primary"
                      onClick={() => {
                        setSettingsTab("data");
                        navigate("settings");
                      }}
                    >
                      {canManage
                        ? "Configurer Openlegi"
                        : "Consulter les paramètres"}
                    </button>
                  </div>
                )}
                <OpenlegiSearch
                  key={matterId + ":" + temporary}
                  temporary={temporary}
                  matterId={matterId}
                  searching={searching}
                  configured={!!status?.openlegi.configured}
                  onSearch={searchSources}
                />
                {searching ? (
                  <Busy text="Consultation des sources officielles via Openlegi…" />
                ) : sourceResult ? (
                  <section className="source-results">
                    <div className="section-heading">
                      <h2>Résultats Openlegi</h2>
                      <span className="subtle-label">
                        Réponse originale d’Openlegi
                      </span>
                    </div>
                    <Sources sources={sourceResult.sources} />
                    <pre>{sourceResult.text}</pre>
                  </section>
                ) : (
                  status?.openlegi.configured && (
                    <p className="source-search-help">
                      Choisissez un fonds documentaire et recherchez un terme
                      pour consulter les textes et leurs références.
                    </p>
                  )
                )}
              </>
            )}
          </div>
        )}
        {page === "settings" && (
          <div className="standard-content settings-page">
            <div className="page-heading">
              <div>
                <h1>Paramètres</h1>
                <p>
                  Gérez vos connexions, votre compte et les accès de votre
                  équipe.
                </p>
              </div>
              <button className="secondary" onClick={() => void resumeSetup()}>
                Assistant de configuration
              </button>
            </div>
            <div
              className="settings-tabs"
              role="group"
              aria-label="Rubriques des paramètres"
            >
              {[
                { id: "ai", name: "Connexions IA", icon: Key },
                { id: "data", name: "Données & Openlegi", icon: ShieldCheck },
                { id: "judilibre", name: "Judilibre", icon: Scales },
                { id: "inpi", name: "INPI", icon: Buildings },
                { id: "team", name: "Compte & équipe", icon: Users },
                ...(canManage
                  ? [{ id: "security", name: "Sécurité", icon: LockSimple }]
                  : []),
              ].map((t) => (
                <button
                  key={t.id}
                  className={settingsTab === t.id ? "active" : ""}
                  aria-pressed={settingsTab === t.id}
                  onClick={() => setSettingsTab(t.id)}
                >
                  <t.icon size={17} />
                  {t.name}
                </button>
              ))}
            </div>
            {settingsTab === "ai" && aiSettings}
            {settingsTab === "security" && canManage && (
              <Suspense fallback={<Busy text="Ouverture de la sécurité…" />}>
                <SecurityCenter
                  key={identity.workspace.id}
                  server={status?.localOnly === false}
                />
              </Suspense>
            )}
            {settingsTab === "inpi" && (
              <Suspense fallback={<Busy text="Ouverture des réglages INPI…" />}>
                <InpiSettings canManage={canManage} />
              </Suspense>
            )}
            {settingsTab === "judilibre" && (
              <Suspense
                fallback={<Busy text="Ouverture des réglages Judilibre…" />}
              >
                <JudilibreSettings
                  canManage={canManage}
                  onSearch={() => {
                    setSourceMode("judilibre");
                    navigate("sources");
                  }}
                />
              </Suspense>
            )}
            {settingsTab === "data" && (
              <>
                <OpenlegiSettings
                  onSources={() => {
                    setSourceMode("openlegi");
                    navigate("sources");
                  }}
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
                    Un import ordinaire conserve le texte extrait, les
                    métadonnées et l’empreinte du fichier. Gardez l’original ou
                    rattachez-le au dossier. Le cabinet conserve aussi les
                    courriels .eml classés, leurs pièces jointes, les fichiers
                    des échanges e-Barreau et l’original de chaque justificatif
                    accepté depuis un lien de dépôt. L’OCR s’exécute sur votre
                    installation.
                  </p>
                </section>
              </>
            )}
            {settingsTab === "team" && !canManage && (
              <Suspense fallback={null}>
                <AccountSecurity key={identity.workspace.id} />
              </Suspense>
            )}
            {settingsTab === "team" && (
              <AccountSettings
                blockTrial={dirty || !!busy || uploading}
                identity={identity}
                onIdentityChange={onIdentityChange}
                onLogout={onLogout}
              />
            )}
          </div>
        )}
      </main>
      {triage && !readOnly && (
        <Suspense fallback={null}>
          <MailTriage
            resume={typeof triage === "object" ? triage : undefined}
            matters={state.matters}
            onPiece={updatePiece}
            visit={(id) => {
              showTriage(false);
              visitMatter(id);
            }}
            onClose={() => showTriage(false)}
            onAsk={
              busy || uploading
                ? undefined
                : (mid, ids, task) => {
                    showTriage(false);
                    newSession(tasks[0], mid, undefined, "mail");
                    setPrompt(task);
                    setPieceIds(ids);
                  }
            }
          />
        </Suspense>
      )}
      {unavailable && (
        <DraftPreview
          draft={unavailable}
          unavailable
          onClose={() => showUnavailable(undefined)}
        />
      )}
      {finder && (
        <Suspense fallback={null}>
          <WorkspaceSearch
            matters={state.matters}
            onClose={() => showFinder(false)}
            onOpen={openHit}
            activeMatterId={
              page === "matters"
                ? selectedMatter
                : page === "editor"
                  ? draft?.matterId
                  : page === "assistant"
                    ? matterId
                    : undefined
            }
            onMatter={async (id, section) => {
              try {
                const fresh = await api<State>("/state");
                setState(fresh);
                if (fresh.matters.some((m) => m.id === id))
                  visitMatter(id, section);
                else
                  setNotice(
                    "Ce dossier n’est plus disponible dans cet espace.",
                  );
              } catch (e) {
                setError((e as Error).message);
              }
            }}
            commands={[
              ...(!readOnly
                ? [
                    {
                      label: "Nouveau dossier",
                      terms: "créer ouvrir affaire",
                      run: () => setModal("matter"),
                    },
                    {
                      label: "Parcourir les modèles",
                      terms: "rédiger contrat acte trame",
                      run: () => navigate("templates"),
                    },
                    {
                      label: "Classer un message",
                      terms: "mail courriel eml outlook",
                      run: () => showTriage(true),
                    },
                    {
                      label: "Assistant juridique",
                      terms: "ia recherche",
                      run: () => navigate("assistant"),
                    },
                  ]
                : []),
              {
                label: "Fiches clients",
                terms: "cabinet coordonnées",
                run: () => showCabinet("clients"),
              },
              ...(canManage
                ? [
                    {
                      label: "Facturation du cabinet",
                      terms: "impayés provisions répartir règlement",
                      run: () => showCabinet("billing"),
                    },
                    {
                      label: "Pilotage du cabinet",
                      terms: "budget charge équipe",
                      run: () => navigate("pilotage"),
                    },
                  ]
                : []),
              ...(scope === "team" && !readOnly
                ? [
                    {
                      label: "Mes absences",
                      terms: "congés déléguer délégation remplacement",
                      run: () => showCabinet("absences"),
                    },
                  ]
                : []),
              {
                label: "Mes dossiers",
                terms: "affaires",
                run: () => {
                  setSelectedMatter("");
                  navigate("matters");
                },
              },
              {
                label: "Échéancier",
                terms: "échéances agenda dates rappels",
                run: () => {
                  setSelectedMatter("");
                  setDirectoryView("echeances");
                  navigate("matters");
                },
              },
              {
                label: "Contrats signés du cabinet",
                terms: "avenants obligations",
                run: () => {
                  setSelectedMatter("");
                  setDirectoryView("contrats-signes");
                  navigate("matters");
                },
              },
              {
                label: "Mes documents",
                terms: "word éditeur",
                run: () => navigate("documents"),
              },
              {
                label: "Bibliothèque LEGI",
                terms: "codes articles sources",
                run: () => {
                  setSourceMode("local");
                  navigate("sources");
                },
              },
              {
                label: "Rechercher dans Judilibre",
                terms: "décisions jurisprudence",
                run: () => {
                  setSourceMode("judilibre");
                  navigate("sources");
                },
              },
              {
                label: "Compte et équipe",
                terms: "paramètres changer espace cabinet essai",
                run: () => {
                  setSettingsTab("team");
                  navigate("settings");
                },
              },
              {
                label: "Accueil de l’espace",
                terms: "vue d’ensemble",
                run: () => navigate("home"),
              },
            ]}
          />
        </Suspense>
      )}
      {modal === "matter" && (
        <IntakeEditor
          mode="matter"
          team={scope === "team"}
          file={openingContact}
          onClose={() => {
            setModal(null);
            setOpeningContact(undefined);
          }}
          onMatter={afterMatterCreation}
        />
      )}
      {modal === "pieces" && (
        <Modal title="Pièces de la conversation" onClose={() => setModal(null)}>
          <div className="modal-form">
            <p>
              Sélectionnez les pièces à transmettre à votre fournisseur IA avec
              la demande.
            </p>
            {conversationShared && (
              <p>
                Cette conversation partagée peut utiliser les pièces de son
                dossier.
              </p>
            )}
            {state.pieces
              .filter(
                (piece) => !conversationShared || piece.matterId === matterId,
              )
              .map((p) => (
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
      <ActiveTimer key={identity.workspace.id + identity.user.id} />
      {historyDraft && (
        <DocumentHistory
          key={historyDraft.id}
          identity={identity}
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
            setApprovalRevision((n) => n + 1);
          }}
          onRestored={(restored) => {
            setDraft(restored);
            setDirty(false);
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

function OpenlegiSearch({
  matterId,
  temporary,
  searching,
  configured,
  onSearch,
}: {
  matterId: string;
  temporary: boolean;
  searching: boolean;
  configured: boolean;
  onSearch: (query: string, kind: string, code: string) => Promise<void>;
}) {
  const [sourceQuery, setSourceQuery] = useState("");
  const [sourceKind, setSourceKind] = useState("code");
  const [sourceCode, setSourceCode] = useState("Code civil");
  const draft = useInputDraft(
    temporary ? null : "openlegi-search",
    matterId,
    { sourceQuery, sourceKind, sourceCode },
    (saved) => {
      setSourceQuery(saved.sourceQuery);
      setSourceKind(saved.sourceKind);
      setSourceCode(saved.sourceCode);
    },
  );
  return (
    <form
      className="source-search"
      onSubmit={(event) => {
        event.preventDefault();
        if (draft.ready) void onSearch(sourceQuery, sourceKind, sourceCode);
      }}
    >
      <div className="source-filters">
        <label>
          Fonds documentaire
          <select
            value={sourceKind}
            onChange={(e) => setSourceKind(e.target.value)}
          >
            <option value="code">Codes juridiques</option>
            <option value="judicial">Jurisprudence judiciaire</option>
            <option value="administrative">Jurisprudence administrative</option>
            <option value="collective">Conventions collectives</option>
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
          aria-describedby="openlegi-transmission"
          spellCheck={false}
          placeholder="Une notion juridique, une expression, des mots-clés…"
          value={sourceQuery}
          onChange={(e) => setSourceQuery(e.target.value)}
        />
        <button
          className="primary"
          disabled={
            searching || !sourceQuery.trim() || !configured || !draft.ready
          }
        >
          Rechercher
          <ArrowRight size={16} />
        </button>
      </div>
      <p className="field-help" id="openlegi-transmission">
        La requête
        {sourceKind === "code"
          ? " et le nom du code sont transmis"
          : " est transmise"}{" "}
        au serveur Openlegi configuré. Retirez les noms des parties et toute
        information confidentielle.
      </p>
      {draft.status}
    </form>
  );
}
