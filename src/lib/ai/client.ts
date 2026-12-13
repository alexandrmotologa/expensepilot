import { z } from "zod";
import {
  AiEngineUsed,
  AiNoticeReason,
  AiProviderChoice,
  ParsedExpenseInput,
  ParsedExpenseInputSchema,
} from "../storage/types";
import { parseExpenseFallback } from "./fallback";
import { consumeAiRateLimit, RateLimitInfo } from "./rate-limit";

export interface AiRuntimeConfig {
  provider?: AiProviderChoice;
  apiKey?: string;
  model?: string;
  clientIpHash?: string;
}

interface ResolvedProvider {
  engine: Exclude<AiEngineUsed, "deterministic-fallback">;
  apiKey: string;
  model: string;
  usingServerKey: boolean;
}

const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

function resolveProvider(config?: AiRuntimeConfig): ResolvedProvider | null {
  const preferred =
    config?.provider && config.provider !== "auto"
      ? config.provider
      : ((process.env.EXPENSEPILOT_AI_PROVIDER as AiProviderChoice | undefined) ?? "auto");

  if (preferred === "deterministic") return null;

  const userKey = config?.apiKey?.trim();
  if (userKey && preferred !== "auto") {
    return {
      engine: preferred,
      apiKey: userKey,
      model:
        config?.model?.trim() ||
        (preferred === "openai"
          ? "gpt-4o-mini"
          : preferred === "anthropic"
            ? "claude-3-5-haiku-latest"
            : DEFAULT_GEMINI_MODEL),
      usingServerKey: false,
    };
  }

  if (preferred === "openai" || (preferred === "auto" && process.env.OPENAI_API_KEY)) {
    const key = userKey || process.env.OPENAI_API_KEY;
    if (key) {
      return {
        engine: "openai",
        apiKey: key,
        model: config?.model?.trim() || "gpt-4o-mini",
        usingServerKey: !userKey,
      };
    }
  }

  if (preferred === "anthropic" || (preferred === "auto" && process.env.ANTHROPIC_API_KEY)) {
    const key = userKey || process.env.ANTHROPIC_API_KEY;
    if (key) {
      return {
        engine: "anthropic",
        apiKey: key,
        model: config?.model?.trim() || "claude-3-5-haiku-latest",
        usingServerKey: !userKey,
      };
    }
  }

  if (preferred === "gemini" || (preferred === "auto" && process.env.GEMINI_API_KEY)) {
    const key = userKey || process.env.GEMINI_API_KEY;
    if (key) {
      return {
        engine: "gemini",
        apiKey: key,
        model: config?.model?.trim() || DEFAULT_GEMINI_MODEL,
        usingServerKey: !userKey,
      };
    }
  }

  return null;
}

function extractJsonBlock(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  }
  return JSON.parse(candidate);
}

async function callLlmJson<T>(
  resolved: ResolvedProvider,
  systemPrompt: string,
  userPrompt: string,
  schema: z.ZodType<T>
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  const safePrompt = userPrompt.slice(0, 6000);

  try {
    let rawText = "";

    if (resolved.engine === "openai") {
      const res = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${resolved.apiKey}`,
        },
        body: JSON.stringify({
          model: resolved.model,
          temperature: 0.1,
          max_tokens: 900,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: safePrompt },
          ],
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = json.choices?.[0]?.message?.content ?? "";
    } else if (resolved.engine === "anthropic") {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": resolved.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: resolved.model,
          max_tokens: 900,
          temperature: 0.1,
          system: systemPrompt,
          messages: [{ role: "user", content: safePrompt }],
        }),
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Anthropic HTTP ${res.status}`);
      const json = (await res.json()) as {
        content?: Array<{ text?: string }>;
      };
      rawText = json.content?.[0]?.text ?? "";
    } else {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        resolved.model
      )}:generateContent`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": resolved.apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: `${systemPrompt}\n\nINPUT:\n${safePrompt}` }],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 900,
            responseMimeType: "application/json",
          },
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        throw new Error(`Gemini HTTP ${res.status} ${errBody.slice(0, 160)}`);
      }
      const json = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    }

    const parsedJson = extractJsonBlock(rawText);
    return schema.parse(parsedJson);
  } finally {
    clearTimeout(timer);
  }
}

export function classifyProviderError(err: unknown): AiNoticeReason {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  if (/\b(429|402|quota|rate.?limit|resource.?exhausted)\b/i.test(msg)) {
    return "provider_quota";
  }
  if (/\b(401|403|unauthorized|forbidden|invalid.?api.?key|api_key_invalid|api key not valid)\b/i.test(msg)) {
    return "provider_auth";
  }
  return "provider_unavailable";
}

export async function extractExpenseWithAi(
  rawText: string,
  config?: AiRuntimeConfig
): Promise<{
  data: ParsedExpenseInput;
  engine: AiEngineUsed;
  rateLimited?: boolean;
  rateLimitInfo?: RateLimitInfo;
  noticeReason?: AiNoticeReason;
  fallbackReason?: string;
}> {
  const safeText = rawText.trim().slice(0, 20_000);
  const resolved = resolveProvider(config);
  if (!resolved) {
    return {
      data: parseExpenseFallback(safeText),
      engine: "deterministic-fallback",
    };
  }

  if (resolved.usingServerKey) {
    const rateLimitInfo = await consumeAiRateLimit(config?.clientIpHash ?? "anonymous");
    if (!rateLimitInfo.allowed) {
      return {
        data: parseExpenseFallback(safeText),
        engine: "deterministic-fallback",
        rateLimited: true,
        rateLimitInfo,
        noticeReason:
          rateLimitInfo.limitReason === "daily_cap" ? "rate_limit_daily" : "rate_limit_2m",
        fallbackReason: "Rate limit exceeded; switched cleanly to deterministic parser.",
      };
    }
  }

  const systemPrompt = `You are a corporate travel and expense receipt parser.
Extract structured expense fields from the receipt text (which may be in English, Romanian, or German) into strictly valid JSON matching:
{
  "merchant": string,
  "receiptDate": "YYYY-MM-DD",
  "originalCurrency": "EUR" | "MDL" | "USD" | "RON",
  "tripTitle": string,
  "destinationCountry": "Moldova" | "Romania" | "EU Standard" | "US",
  "tripStart": "YYYY-MM-DD",
  "tripEnd": "YYYY-MM-DD",
  "vatNumberPresent": boolean,
  "notes": string,
  "lineItems": [
    {
      "description": string,
      "category": "lodging" | "transport" | "meals" | "conference" | "supplies" | "other",
      "amount": number,
      "currency": "EUR" | "MDL" | "USD" | "RON",
      "date": "YYYY-MM-DD"
    }
  ]
}
Keep every line item separated cleanly (do not merge minibar/alcohol or weekend charges into hotel room items).`;

  try {
    const data = await callLlmJson<ParsedExpenseInput>(
      resolved,
      systemPrompt,
      safeText,
      ParsedExpenseInputSchema as z.ZodType<ParsedExpenseInput>
    );
    return {
      data,
      engine: resolved.engine,
    };
  } catch (err) {
    return {
      data: parseExpenseFallback(safeText),
      engine: "deterministic-fallback",
      noticeReason: classifyProviderError(err),
      fallbackReason: err instanceof Error ? err.message : "LLM fallback",
    };
  }
}
