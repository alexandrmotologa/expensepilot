import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  isSupabaseConfigured,
  loadWorkspaceFromSupabase,
  mutateWorkspaceInSupabase,
  sanitizeWorkspaceId,
} from "@/lib/storage/supabase-server";
import {
  EmployeeProfileSchema,
  OutboxMessageSchema,
  PolicyConfigSchema,
  SubmitClaimPayloadSchema,
} from "@/lib/storage/types";

const WorkspaceActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("submit_claim"),
    payload: SubmitClaimPayloadSchema,
  }),
  z.object({
    type: z.literal("decide_claim"),
    claimId: z.string().min(1),
    decision: z.enum(["approve_full", "approve_subset", "reject"]),
    decidedBy: z.string().max(120).optional(),
    note: z.string().max(600).optional(),
  }),
  z.object({
    type: z.literal("update_policy"),
    policy: PolicyConfigSchema,
  }),
  z.object({
    type: z.literal("add_employee"),
    employee: EmployeeProfileSchema.omit({ id: true }),
  }),
  z.object({
    type: z.literal("update_outbox_status"),
    outboxId: z.string().min(1),
    deliveryStatus: OutboxMessageSchema.shape.deliveryStatus,
  }),
  z.object({
    type: z.literal("reset_workspace"),
  }),
]);

export async function GET(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({
      mode: "local",
      state: null,
    });
  }

  try {
    const workspaceId = sanitizeWorkspaceId(req.nextUrl.searchParams.get("workspaceId"));
    const state = await loadWorkspaceFromSupabase(workspaceId);
    return NextResponse.json({
      mode: "supabase",
      workspaceId,
      state,
    });
  } catch (err) {
    return NextResponse.json(
      {
        mode: "error",
        error: err instanceof Error ? err.message : "Failed to load workspace.",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { mode: "local", error: "Supabase is not configured on the server." },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const workspaceId = sanitizeWorkspaceId(
      typeof body?.workspaceId === "string"
        ? body.workspaceId
        : req.nextUrl.searchParams.get("workspaceId")
    );
    const parsedAction = WorkspaceActionSchema.safeParse(body?.action);
    if (!parsedAction.success) {
      return NextResponse.json(
        { error: "Invalid workspace action payload.", details: parsedAction.error.flatten() },
        { status: 400 }
      );
    }

    const result = await mutateWorkspaceInSupabase(workspaceId, parsedAction.data);
    return NextResponse.json({
      mode: "supabase",
      workspaceId,
      ...result,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Workspace mutation failed.",
      },
      { status: 400 }
    );
  }
}
