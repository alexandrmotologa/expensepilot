import {
  AiEngineUsed,
  AiNoticeReason,
  ClaimStatus,
  ClaimVerdict,
  ExpenseCategory,
  LineItemEligibility,
  PolicyFlagCode,
} from "../storage/types";

export function formatVerdictLabel(verdict: ClaimVerdict): string {
  switch (verdict) {
    case "AUTO_APPROVED":
      return "Auto-Approved";
    case "NEEDS_FINANCE_REVIEW":
      return "Needs Finance Review";
    case "POLICY_VIOLATION":
      return "Policy Violation";
  }
}

export function formatStatusLabel(status: ClaimStatus): string {
  switch (status) {
    case "pending_review":
      return "Pending Review";
    case "approved_full":
      return "Approved Full";
    case "approved_subset":
      return "Approved Compliant Subset";
    case "rejected":
      return "Rejected";
  }
}

export function formatFlagLabel(code: PolicyFlagCode): string {
  switch (code) {
    case "DUPLICATE_RECEIPT":
      return "Duplicate Receipt";
    case "PROHIBITED_ITEM":
      return "Prohibited Line Item";
    case "OUTSIDE_TRIP_WINDOW":
      return "Outside Trip Window";
    case "WEEKEND_OUTSIDE_TRIP":
      return "Weekend Charge Outside Trip";
    case "OVER_PER_DIEM":
      return "Exceeds Daily Per-Diem Cap";
    case "OVER_AUTO_APPROVE_CAP":
      return "Above Auto-Approve Ceiling";
    case "MISSING_VAT_RECEIPT":
      return "Missing VAT / Fiscal Reference";
  }
}

export function formatCategoryLabel(category: ExpenseCategory): string {
  switch (category) {
    case "lodging":
      return "Lodging";
    case "transport":
      return "Transport";
    case "meals":
      return "Meals & Per-Diem";
    case "conference":
      return "Conference & Events";
    case "supplies":
      return "Business Supplies";
    case "other":
      return "Other";
  }
}

export function formatEligibilityLabel(eligibility: LineItemEligibility): string {
  switch (eligibility) {
    case "eligible":
      return "Eligible";
    case "partial":
      return "Capped by Per-Diem";
    case "excluded":
      return "Excluded";
  }
}

export function formatAiEngineLabel(engine: AiEngineUsed): string {
  switch (engine) {
    case "openai":
      return "OpenAI Structured Parser";
    case "anthropic":
      return "Anthropic Structured Parser";
    case "gemini":
      return "Gemini Structured Parser";
    case "deterministic-fallback":
      return "Deterministic Rule Parser";
  }
}

export function formatAiNoticeMessage(reason?: AiNoticeReason): string | null {
  switch (reason) {
    case "rate_limit_2m":
      return "Server AI burst limit reached (5 requests per 2 minutes). Switched to the deterministic parser.";
    case "rate_limit_daily":
      return "Daily server AI cap reached. Switched to the deterministic parser or add your own key in Settings.";
    case "provider_quota":
      return "Configured AI provider returned a quota error. Switched to the deterministic parser.";
    case "provider_auth":
      return "Configured AI key was rejected by the provider. Switched to the deterministic parser.";
    case "provider_unavailable":
      return "AI provider timed out or was unreachable. Switched to the deterministic parser.";
    default:
      return null;
  }
}
