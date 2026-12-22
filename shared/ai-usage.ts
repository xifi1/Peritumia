import type { OpenAIAuthMode, Provider } from "./providers";

// Costs are integral billionths of one USD, including fractions of a cent.
export type TokenCounts = {
  input: number | null;
  cached: number | null;
  output: number | null;
};
export type AICall = TokenCounts & {
  state: "pending" | "failed" | "tools" | "answer" | "incomplete";
  model: string | null;
  costNano: number | null;
  heldNano: number | null;
};
export type AITotals = TokenCounts & {
  provider: Provider;
  mode: OpenAIAuthMode;
  requests: number;
  attempts: number;
  failed: number;
  partial: number;
  estimatedNano: number | null;
  unpriced: number;
  heldNano: number;
  unbounded: number;
};
export type AIUsageReport = {
  workspaceId: string;
  month: string;
  currentMonth: string;
  previousMonth: string;
  limitCents: number | null;
  revision: number;
  totals: AITotals[];
  requests: Array<
    TokenCounts & {
      id: string;
      started: string;
      provider: Provider;
      mode: OpenAIAuthMode;
      calls: AICall[];
      estimatedNano: number | null;
      unpriced: number;
      partial: number;
    }
  >;
  page: number;
  more: boolean;
};
