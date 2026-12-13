import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { extractExpenseWithAi } from "@/lib/ai/client";
import { readAiConfigFromRequest } from "@/lib/ai/request-config";

const ParseExpenseBodySchema = z.object({
  rawText: z.string().trim().min(5, "Provide at least 5 characters of receipt text.").max(20_000),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ParseExpenseBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid receipt text payload." },
        { status: 400 }
      );
    }

    const config = readAiConfigFromRequest(req);
    const result = await extractExpenseWithAi(parsed.data.rawText, config);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to parse receipt text." },
      { status: 400 }
    );
  }
}
