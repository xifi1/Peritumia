export type Provider = "openai" | "anthropic" | "mistral";
export type Matter = {
  id: string;
  title: string;
  client: string;
  area: string;
  reference: string;
  visibility: "private" | "team";
  createdAt: string;
  updatedAt: string;
};
export type Piece = {
  id: string;
  matterId: string;
  name: string;
  pages: { number: number; text: string; ocr?: boolean }[];
  createdAt: string;
  size: number;
};
export type Draft = {
  id: string;
  matterId: string;
  title: string;
  html: string;
  updatedAt: string;
};
export type Source = { title: string; url: string };
export type Message = {
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  tools?: string[];
  provider?: Provider;
  model?: string;
};
export type Conversation = {
  id: string;
  title: string;
  matterId: string;
  task: string;
  messages: Message[];
  updatedAt: string;
};
export type State = {
  matters: Matter[];
  pieces: Piece[];
  drafts: Draft[];
  conversations: Conversation[];
};
export type Status = {
  openlegi: { configured: boolean; connected: boolean; tools: number };
  keys: Record<Provider, { personal: boolean; team: boolean }>;
  localOnly: boolean;
};
