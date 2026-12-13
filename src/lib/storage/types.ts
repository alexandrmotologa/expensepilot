import { z } from "zod";

export const CurrencySchema = z.enum(["EUR", "MDL", "USD", "RON"]);
export type Currency = z.infer<typeof CurrencySchema>;

export const TripCountrySchema = z.enum(["Moldova", "Romania", "EU Standard", "US"]);
export type TripCountry = z.infer<typeof TripCountrySchema>;

export const ExpenseCategorySchema = z.enum([
  "lodging",
  "transport",
  "meals",
  "conference",
  "supplies",
  "other",
]);
export type ExpenseCategory = z.infer<typeof ExpenseCategorySchema>;

export const LineItemEligibilitySchema = z.enum(["eligible", "partial", "excluded"]);
export type LineItemEligibility = z.infer<typeof LineItemEligibilitySchema>;

export const ClaimVerdictSchema = z.enum([
  "AUTO_APPROVED",
  "NEEDS_FINANCE_REVIEW",
  "POLICY_VIOLATION",
]);
export type ClaimVerdict = z.infer<typeof ClaimVerdictSchema>;

export const ClaimStatusSchema = z.enum([
  "pending_review",
  "approved_full",
  "approved_subset",
  "rejected",
]);
export type ClaimStatus = z.infer<typeof ClaimStatusSchema>;

export const PolicyFlagCodeSchema = z.enum([
  "DUPLICATE_RECEIPT",
  "PROHIBITED_ITEM",
  "OUTSIDE_TRIP_WINDOW",
  "WEEKEND_OUTSIDE_TRIP",
  "OVER_PER_DIEM",
  "OVER_AUTO_APPROVE_CAP",
  "MISSING_VAT_RECEIPT",
]);
export type PolicyFlagCode = z.infer<typeof PolicyFlagCodeSchema>;

export const AiProviderChoiceSchema = z.enum([
  "auto",
  "openai",
  "anthropic",
  "gemini",
  "deterministic",
]);
export type AiProviderChoice = z.infer<typeof AiProviderChoiceSchema>;

export const AiEngineUsedSchema = z.enum([
  "openai",
  "anthropic",
  "gemini",
  "deterministic-fallback",
]);
export type AiEngineUsed = z.infer<typeof AiEngineUsedSchema>;

export const AiNoticeReasonSchema = z.enum([
  "rate_limit_2m",
  "rate_limit_daily",
  "provider_quota",
  "provider_auth",
  "provider_unavailable",
]);
export type AiNoticeReason = z.infer<typeof AiNoticeReasonSchema>;

export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD format");

export const LineItemInputSchema = z.object({
  id: z.string().min(1),
  description: z.string().trim().min(1).max(300),
  category: ExpenseCategorySchema,
  amount: z.number().nonnegative(),
  currency: CurrencySchema,
  date: IsoDateSchema.optional(),
});
export type LineItemInput = z.infer<typeof LineItemInputSchema>;

export const EvaluatedLineItemSchema = LineItemInputSchema.extend({
  date: IsoDateSchema,
  amountEur: z.number().nonnegative(),
  fxRateToEur: z.number().positive(),
  eligibility: LineItemEligibilitySchema,
  exclusionReason: z.string().nullable(),
  flagCodes: z.array(PolicyFlagCodeSchema),
});
export type EvaluatedLineItem = z.infer<typeof EvaluatedLineItemSchema>;

export const PolicyFlagSchema = z.object({
  code: PolicyFlagCodeSchema,
  severity: z.enum(["info", "warning", "blocker"]),
  message: z.string(),
  affectedAmountEur: z.number().nonnegative(),
});
export type PolicyFlag = z.infer<typeof PolicyFlagSchema>;

export const PolicyConfigSchema = z.object({
  autoApproveCapEur: z.number().positive().max(10000),
  vatRequiredThresholdEur: z.number().nonnegative().max(5000),
  flagWeekendChargesOutsideTrip: z.boolean(),
  fxToEur: z.object({
    EUR: z.number().positive(),
    MDL: z.number().positive(),
    USD: z.number().positive(),
    RON: z.number().positive(),
  }),
  perDiemRatesEur: z.object({
    Moldova: z.number().positive(),
    Romania: z.number().positive(),
    "EU Standard": z.number().positive(),
    US: z.number().positive(),
  }),
  prohibitedKeywords: z.array(z.string().trim().min(1)).min(1),
});
export type PolicyConfig = z.infer<typeof PolicyConfigSchema>;

export const EmployeeProfileSchema = z.object({
  id: z.string().min(1),
  fullName: z.string().trim().min(1).max(120),
  email: z.string().trim().email(),
  department: z.string().trim().min(1).max(80),
  costCenter: z.string().trim().min(1).max(40),
  defaultCountry: TripCountrySchema,
});
export type EmployeeProfile = z.infer<typeof EmployeeProfileSchema>;

export const ExpenseClaimSchema = z.object({
  id: z.string().min(1),
  employeeId: z.string().min(1),
  employeeName: z.string().min(1),
  department: z.string().min(1),
  tripTitle: z.string().trim().min(1).max(160),
  destinationCountry: TripCountrySchema,
  tripStart: IsoDateSchema,
  tripEnd: IsoDateSchema,
  merchant: z.string().trim().min(1).max(160),
  receiptDate: IsoDateSchema,
  receiptHash: z.string().min(16),
  originalCurrency: CurrencySchema,
  originalTotal: z.number().nonnegative(),
  totalEur: z.number().nonnegative(),
  compliantEur: z.number().nonnegative(),
  deductedEur: z.number().nonnegative(),
  perDiemCapEur: z.number().nonnegative(),
  mealsClaimedEur: z.number().nonnegative(),
  approvedEur: z.number().nonnegative().nullable(),
  vatNumberPresent: z.boolean(),
  lineItems: z.array(EvaluatedLineItemSchema).min(1),
  flags: z.array(PolicyFlagSchema),
  verdict: ClaimVerdictSchema,
  status: ClaimStatusSchema,
  notes: z.string().max(1000),
  submittedVia: z.enum(["manual", "file_upload", "sample_preset"]),
  aiEngine: AiEngineUsedSchema,
  decidedBy: z.string().nullable(),
  decidedAt: z.string().nullable(),
  decisionNote: z.string().nullable(),
  createdAt: z.string(),
});
export type ExpenseClaim = z.infer<typeof ExpenseClaimSchema>;

export const AuditEventSchema = z.object({
  id: z.string().min(1),
  timestamp: z.string(),
  actor: z.enum(["autopilot", "finance_manager", "employee"]),
  actorName: z.string(),
  workflow: z.enum(["submission", "triage", "settlement", "policy", "export"]),
  summary: z.string(),
  minutesSaved: z.number().int().nonnegative(),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;

export const OutboxMessageSchema = z.object({
  id: z.string().min(1),
  timestamp: z.string(),
  channel: z.enum(["slack", "email", "webhook"]),
  recipient: z.string(),
  subject: z.string(),
  bodyPreview: z.string(),
  payloadJson: z.record(z.unknown()),
  deliveryStatus: z.enum(["queued", "delivered", "logged_local", "failed"]),
  workflow: z.string(),
});
export type OutboxMessage = z.infer<typeof OutboxMessageSchema>;

export const ExpenseAppStateSchema = z.object({
  version: z.number().int().positive(),
  employees: z.array(EmployeeProfileSchema),
  claims: z.array(ExpenseClaimSchema),
  policy: PolicyConfigSchema,
  auditLog: z.array(AuditEventSchema),
  outbox: z.array(OutboxMessageSchema),
  metrics: z.object({
    automatedChecksCount: z.number().int().nonnegative(),
    minutesSavedTotal: z.number().int().nonnegative(),
    blockedViolationsEur: z.number().nonnegative(),
  }),
});
export type ExpenseAppState = z.infer<typeof ExpenseAppStateSchema>;

export const ParsedExpenseInputSchema = z.object({
  merchant: z.string().trim().min(1).max(160),
  receiptDate: IsoDateSchema,
  originalCurrency: CurrencySchema,
  tripTitle: z.string().trim().min(1).max(160),
  destinationCountry: TripCountrySchema,
  tripStart: IsoDateSchema,
  tripEnd: IsoDateSchema,
  vatNumberPresent: z.boolean(),
  notes: z.string().max(1000).default(""),
  lineItems: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(300),
        category: ExpenseCategorySchema,
        amount: z.number().nonnegative(),
        currency: CurrencySchema,
        date: IsoDateSchema.optional(),
      })
    )
    .min(1),
});
export type ParsedExpenseInput = z.infer<typeof ParsedExpenseInputSchema>;

export const SubmitClaimPayloadSchema = z.object({
  employeeId: z.string().min(1),
  tripTitle: z.string().trim().min(2).max(160),
  destinationCountry: TripCountrySchema,
  tripStart: IsoDateSchema,
  tripEnd: IsoDateSchema,
  merchant: z.string().trim().min(2).max(160),
  receiptDate: IsoDateSchema,
  originalCurrency: CurrencySchema,
  vatNumberPresent: z.boolean(),
  notes: z.string().max(1000).default(""),
  submittedVia: z.enum(["manual", "file_upload", "sample_preset"]).default("manual"),
  aiEngine: AiEngineUsedSchema.default("deterministic-fallback"),
  lineItems: z.array(LineItemInputSchema).min(1),
});
export type SubmitClaimPayload = z.infer<typeof SubmitClaimPayloadSchema>;
