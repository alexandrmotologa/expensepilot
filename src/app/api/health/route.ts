import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/storage/supabase-server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "expensepilot",
    supabaseConfigured: isSupabaseConfigured(),
    aiProvidersConfigured: {
      openai: Boolean(process.env.OPENAI_API_KEY?.trim()),
      anthropic: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      gemini: Boolean(process.env.GEMINI_API_KEY?.trim()),
    },
    timestamp: new Date().toISOString(),
  });
}
