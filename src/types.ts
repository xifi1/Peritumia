import type { OpenlegiStatus } from "../shared/openlegi";
import type { WorkflowRun } from "../shared/workflows";
import type { Provider } from "../shared/providers";
export type { Provider } from "../shared/providers";
export type Matter = {
  court?: string;
  docket?: string;
  contacts?: string;
  restricted?: boolean;
  id: string;
  title: string;
  client: string;
  area: string;
  reference: string;
  visibility: "private" | "team";
  closedAt?: string | null;
  createdAt: string;
  updatedAt: string;
};
export type Piece = {
  communicationLabel?: string | null;
  folderImport?: import("../shared/folder-import").ImportedFolderPiece;
  id: string;
  matterId: string;
  name: string;
  number?: number;
  opponentNumber?: number | null;
  contentHash?: string;
  label?: string;
  date?: string;
  pages: {
    number: number;
    text: string;
    ocr?: boolean;
    mixedPdf?: boolean;
  }[];
  ocrRevision?: {
    sourceId: string;
    sourceNumber: number;
    version: number;
    pages: number[];
  };
  createdAt: string;
  size: number;
};
export type Draft = {
  internalOnly?: boolean;
  id: string;
  matterId: string;
  title: string;
  html: string;
  updatedAt: string;
};
export type TemporaryTemplateWord = {
  draftId: string;
  source: Pick<WorkflowRun, "templateId" | "answers"> & {
    contentHtml?: string;
  };
  base64: string;
};
export type DraftVersion = {
  id: string;
  draftId: string;
  number: number;
  createdAt: string;
  title: string;
  restoredFrom?: string;
};
export type PieceReference = {
  id: string;
  name: string;
  number?: number;
  originalName?: string;
  pages: number[];
};
export type Source = {
  title: string;
  url: string;
  origin?: "legi" | "openlegi" | "judilibre";
};
export type Message = {
  role: "user" | "assistant";
  content: string;
  /** Reviewer information kept outside the proposed text. */
  notices?: string;
  documentStage?: "plan" | "draft" | "invalid";
  /** Locally prepared follow-up. Never submitted without another review. */
  documentRetry?: string;
  sources?: Source[];
  pieceReferences?: PieceReference[];
  privateEdits?: import("../shared/chat-review").PassageEdit[];
  privateAliases?: import("../shared/chat-review").Alias[];
  tools?: string[];
  provider?: Provider;
  model?: string;
};
export type Conversation = {
  id: string;
  title: string;
  matterId: string;
  task: string;
  workflow?: WorkflowRun;
  pieceIds?: string[];
  legiIds?: string[];
  guided?: boolean;
  messages: Message[];
  updatedAt: string;
};
export type State = {
  teamTemplates?: import("../shared/workflows").TeamTemplate[];
  matters: Matter[];
  pieces: Piece[];
  drafts: Draft[];
  conversations: Conversation[];
};
export type OpenAIOAuthStatus = {
  available: boolean;
  connected: boolean;
  pending: boolean;
  registered?: boolean;
  accountId?: string;
  email?: string;
  error?: string;
  unavailableReason?: string;
};
export type Status = {
  credentialScope: "personal" | "team";
  canManageCredentials: boolean;
  openlegi: OpenlegiStatus;
  openaiOAuth?: OpenAIOAuthStatus;
  legi?: import("../shared/legi").LegiStatus;
  keys: Record<Provider, { personal: boolean; team: boolean }>;
  connections?: Partial<Record<Provider, { baseUrl: string; hasKey: boolean }>>;
  localOnly: boolean;
};

export type Role = "admin" | "editor" | "reader";
export type OnboardingProgress = {
  step: number;
  status: "active" | "deferred" | "completed";
};
export type Workspace = {
  isTrial?: boolean;
  id: string;
  name: string;
  kind: "individual" | "team";
  role: Role;
};
export type Identity = {
  localTrial?: boolean;
  trialWorkspaceId?: string;
  accessEpoch?: number;
  user: { id: string; name: string; email: string };
  workspace: Workspace;
  workspaces: Workspace[];
};
