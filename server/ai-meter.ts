import type { Provider } from "../shared/providers";
import type { TokenCounts } from "../shared/ai-usage";

// OpenAI standard processing. Integer billionths of one USD per token.
// https://developers.openai.com/api/docs/models/gpt-5.4
// https://developers.openai.com/api/docs/models/gpt-5.4-mini
// https://developers.openai.com/api/docs/models/gpt-6.2-sol
type Rate = {
  input: number;
  read: number;
  write30m?: number;
  output: number;
  longContext: boolean;
};
const main = { input: 2500, read: 250, output: 15000, longContext: true };
const mini = { input: 750, read: 75, output: 4500, longContext: false };
const rates = new Map<string, Rate>([
  ["gpt-5.4", main],
  ["gpt-5.4-2026-03-05", main],
  ["gpt-5.4-mini", mini],
  ["gpt-5.4-mini-2026-03-17", mini],
  [
    "gpt-6.2-sol",
    {
      input: 2000,
      read: 100,
      write30m: 2500,
      output: 10000,
      longContext: true,
    },
  ],
]);

// Both the selected and the returned model are untrusted free text.
export function knownModel(model: unknown) {
  return typeof model === "string" && rates.has(model) ? model : null;
}

export function estimateNano(model: string | null, counts: Receipt) {
  const rate = model && rates.get(model);
  if (!rate) return null;
  const input = count(counts.input);
  const cached = count(counts.cached);
  const output = count(counts.output);
  // Sol uses explicit mode without breakpoints. An omitted write counter
  // means zero only if the provider also reports no reads.
  const noCache = counts.written === undefined && cached === 0;
  const written =
    rate.write30m === undefined || noCache ? 0 : count(counts.written);
  if (
    input === null ||
    cached === null ||
    output === null ||
    written === null ||
    cached + written > input
  )
    return null;
  const long = rate.longContext && input > 272_000;
  const inputCost =
    (input - cached - written) * rate.input +
    cached * rate.read +
    written * (rate.write30m ?? 0);
  return inputCost * (long ? 2 : 1) + output * rate.output * (long ? 1.5 : 1);
}

export const openAIOutputLimit = 7000;
export function reserveNano(model: string | null, bytes: number) {
  // Serialized text-only payload, including tools and their previous results.
  // Allow for framing, all inputs billed as writes where applicable, and full output.
  const input = bytes + 1024;
  return estimateNano(model, {
    input,
    cached: 0,
    written: input,
    output: openAIOutputLimit,
  });
}

function count(value: unknown): number | null {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= 100_000_000
    ? value
    : null;
}

// Cache writes are used only to settle this call. They are already part of input.
export type Receipt = TokenCounts & {
  model?: string | null;
  written?: number | null;
};
export type CallMeter = {
  start: (bodyBytes: number) => void;
  receive: (counts: Receipt) => void;
};

// Project a provider result onto counters only, even when it contains an error.
export function receipt(provider: Provider, result: any): Receipt {
  const u = result?.usage;
  if (provider === "anthropic") {
    const raw = count(u?.input_tokens);
    const cached = count(u?.cache_read_input_tokens);
    const created = count(u?.cache_creation_input_tokens);
    return {
      input: raw === null ? null : raw + (cached ?? 0) + (created ?? 0),
      cached,
      output: count(u?.output_tokens),
    };
  }
  const openai = provider === "openai";
  const input = count(openai ? u?.input_tokens : u?.prompt_tokens);
  const details = openai ? u?.input_tokens_details : u?.prompt_tokens_details;
  const cached = count(details?.cached_tokens);
  const written = count(details?.cache_write_tokens);
  const ttl = details?.cache_write_tokens_details;
  const hasWrites =
    openai && (details?.cache_write_tokens !== undefined || ttl !== undefined);
  // Sol requests explicitly use 30m. A contradictory breakdown is unpriced.
  const validTTL =
    ttl === undefined ||
    (ttl?.ttl_30m_tokens === written && ttl?.ttl_12h_tokens === 0);
  const output = count(openai ? u?.output_tokens : u?.completion_tokens);
  const standard =
    result?.service_tier === undefined ||
    ["default", "auto"].includes(result.service_tier);
  return {
    input,
    cached:
      input !== null && cached !== null && cached <= input ? cached : null,
    ...(hasWrites ? { written: validTTL ? written : null } : {}),
    output,
    model:
      !openai || !standard
        ? null
        : result?.model === undefined
          ? undefined
          : knownModel(result.model),
  };
}
