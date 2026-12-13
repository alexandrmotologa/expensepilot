import { NextRequest } from "next/server";
import { AiProviderChoiceSchema } from "../storage/types";
import { AiRuntimeConfig } from "./client";
import { getClientIpFromRequest, hashClientIp } from "./rate-limit";

export function readAiConfigFromRequest(req: NextRequest): AiRuntimeConfig {
  const providerRaw = req.headers.get("x-expensepilot-ai-provider") ?? undefined;
  const parsedProvider = AiProviderChoiceSchema.safeParse(providerRaw);

  return {
    provider: parsedProvider.success ? parsedProvider.data : undefined,
    apiKey: req.headers.get("x-expensepilot-ai-key") ?? undefined,
    model: req.headers.get("x-expensepilot-ai-model") ?? undefined,
    clientIpHash: hashClientIp(getClientIpFromRequest(req)),
  };
}
