export type Colleague = { id: string; name: string };
export type ThreadEvent = {
  action: "comment" | "resolve" | "reopen";
  author: string;
  at: string;
  message: string;
  mentions: Colleague[];
};
export type DocumentThread = {
  id: string;
  versionId: string;
  number: number;
  quote: string;
  resolved: boolean;
  revision: number;
  events: ThreadEvent[];
  mentionsMe: boolean;
};
export type DocumentDiscussion = {
  candidates: Colleague[];
  writable: boolean;
  head?: { id: string; number: number; updatedAt: string };
  threads: DocumentThread[];
};
export type DocumentMention = {
  draftId: string;
  title: string;
  matterTitle: string;
  openCount: number;
};
