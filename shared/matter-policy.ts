import type { Provider } from "./providers";
export type MatterPolicy = {
  revision: number;
  members: string[] | null;
  ai: "allowed" | "none" | "local";
  providers: Provider[];
  maskClient: boolean;
  confidential?: boolean;
  exporter: string | null;
  doubleApproval: boolean;
};
export type PolicyView = {
  policy: MatterPolicy;
  editable: boolean;
  ownerId: string;
  members: { id: string; name: string; role: string }[];
  audit: { id: number; at: string; who: string; event: string }[];
};
