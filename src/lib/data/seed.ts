import {
  AuditEvent,
  EmployeeProfile,
  ExpenseAppState,
  ExpenseClaim,
  OutboxMessage,
  SubmitClaimPayload,
} from "../storage/types";
import { round2 } from "../domain/fx";
import { DEFAULT_POLICY_CONFIG, evaluateExpenseClaim } from "../domain/policy-engine";

export const SEED_EMPLOYEES: EmployeeProfile[] = [
  {
    id: "emp_elena_moraru",
    fullName: "Elena Moraru",
    email: "elena.moraru@northbridge.eu",
    department: "Enterprise Sales",
    costCenter: "CC-410",
    defaultCountry: "Romania",
  },
  {
    id: "emp_andrei_bivol",
    fullName: "Andrei Bivol",
    email: "andrei.bivol@northbridge.eu",
    department: "Platform Engineering",
    costCenter: "CC-210",
    defaultCountry: "EU Standard",
  },
  {
    id: "emp_victor_rotaru",
    fullName: "Victor Rotaru",
    email: "victor.rotaru@northbridge.eu",
    department: "Operations & Finance",
    costCenter: "CC-105",
    defaultCountry: "Moldova",
  },
  {
    id: "emp_claire_dubois",
    fullName: "Claire Dubois",
    email: "claire.dubois@northbridge.eu",
    department: "Solutions Architecture",
    costCenter: "CC-315",
    defaultCountry: "US",
  },
];

export interface SampleReceiptPreset {
  id: string;
  label: string;
  subtitle: string;
  employeeId: string;
  rawText: string;
}

export const SAMPLE_RECEIPT_PRESETS: SampleReceiptPreset[] = [
  {
    id: "bucharest_clean",
    label: "Bucharest Client Trip (Clean)",
    subtitle: "RON receipt within Romania per-diem and auto-approve cap",
    employeeId: "emp_elena_moraru",
    rawText: [
      "Merchant: CFR Calatori & Bistro Dorobanti SRL",
      "Receipt Date: 2026-11-12",
      "Trip Title: Bucharest Enterprise Renewal Meeting",
      "Destination Country: Romania",
      "Trip Window: 2026-11-11 to 2026-11-13",
      "Currency: RON",
      "VAT ID: RO34918201",
      "Line Items:",
      "- 2026-11-11 | High-speed rail ticket Bucharest Nord | transport | 240.00 RON",
      "- 2026-11-12 | Client lunch Bistro Dorobanti | meals | 195.00 RON",
      "- 2026-11-12 | Airport shuttle transfer | transport | 110.00 RON",
    ].join("\n"),
  },
  {
    id: "berlin_mixed_violation",
    label: "Berlin Conference (Mixed Violation)",
    subtitle: "Valid hotel + prohibited minibar + weekend taxi outside trip dates",
    employeeId: "emp_andrei_bivol",
    rawText: [
      "Merchant: Motel One Berlin Mitte GmbH",
      "Receipt Date: 2026-11-19",
      "Trip Title: KubeSummit Berlin Engineering Track",
      "Destination Country: EU Standard",
      "Trip Window: 2026-11-18 to 2026-11-20",
      "Currency: EUR",
      "VAT ID: DE294810291",
      "Line Items:",
      "- 2026-11-18 | Standard business room 2 nights | lodging | 290.00 EUR",
      "- 2026-11-19 | Conference working dinner | meals | 58.00 EUR",
      "- 2026-11-19 | Room minibar craft beer and spirits | meals | 34.00 EUR",
      "- 2026-11-22 | Sunday weekend taxi to Tegel | transport | 42.00 EUR",
    ].join("\n"),
  },
  {
    id: "duplicate_hotel_claim",
    label: "Duplicate Hotel Claim (SHA-256)",
    subtitle: "Matches existing Radisson Blu Chisinau folio already submitted",
    employeeId: "emp_victor_rotaru",
    rawText: [
      "Merchant: Radisson Blu Leogrand Chisinau SRL",
      "Receipt Date: 2026-11-05",
      "Trip Title: Chisinau Audit Follow-Up",
      "Destination Country: Moldova",
      "Trip Window: 2026-11-04 to 2026-11-06",
      "Currency: MDL",
      "VAT ID: MD100260004412",
      "Line Items:",
      "- 2026-11-05 | Conference hall day pass | conference | 2400.00 MDL",
      "- 2026-11-05 | Team working lunch | meals | 1800.00 MDL",
    ].join("\n"),
  },
];

export function createSeedState(): ExpenseAppState {
  const policy = {
    ...DEFAULT_POLICY_CONFIG,
    fxToEur: { ...DEFAULT_POLICY_CONFIG.fxToEur },
    perDiemRatesEur: { ...DEFAULT_POLICY_CONFIG.perDiemRatesEur },
    prohibitedKeywords: [...DEFAULT_POLICY_CONFIG.prohibitedKeywords],
  };

  const claims: ExpenseClaim[] = [];

  const seedPayloads: Array<{
    id: string;
    employeeId: string;
    createdAt: string;
    payload: SubmitClaimPayload;
  }> = [
    {
      id: "EXP-2026-101",
      employeeId: "emp_elena_moraru",
      createdAt: "2026-11-04T09:15:00.000Z",
      payload: {
        employeeId: "emp_elena_moraru",
        tripTitle: "Bucharest Q4 Enterprise Account Review",
        destinationCountry: "Romania",
        tripStart: "2026-11-03",
        tripEnd: "2026-11-04",
        merchant: "CFR Calatori & Urban Bistro",
        receiptDate: "2026-11-04",
        originalCurrency: "RON",
        vatNumberPresent: true,
        notes: "Rail transport and single working lunch for enterprise renewal.",
        submittedVia: "file_upload",
        aiEngine: "deterministic-fallback",
        lineItems: [
          {
            id: "li_101_1",
            description: "First-period InterRegio rail ticket",
            category: "transport",
            amount: 215,
            currency: "RON",
            date: "2026-11-03",
          },
          {
            id: "li_101_2",
            description: "Working lunch near client office",
            category: "meals",
            amount: 185,
            currency: "RON",
            date: "2026-11-04",
          },
        ],
      },
    },
    {
      id: "EXP-2026-102",
      employeeId: "emp_victor_rotaru",
      createdAt: "2026-11-05T14:30:00.000Z",
      payload: {
        employeeId: "emp_victor_rotaru",
        tripTitle: "Chisinau Statutory Audit Briefings",
        destinationCountry: "Moldova",
        tripStart: "2026-11-04",
        tripEnd: "2026-11-06",
        merchant: "Radisson Blu Leogrand Chisinau SRL",
        receiptDate: "2026-11-05",
        originalCurrency: "MDL",
        vatNumberPresent: true,
        notes: "Two-day supplier compliance workshop in Chisinau.",
        submittedVia: "file_upload",
        aiEngine: "deterministic-fallback",
        lineItems: [
          {
            id: "li_102_1",
            description: "Conference hall day pass",
            category: "conference",
            amount: 2400,
            currency: "MDL",
            date: "2026-11-05",
          },
          {
            id: "li_102_2",
            description: "Team working lunch",
            category: "meals",
            amount: 1800,
            currency: "MDL",
            date: "2026-11-05",
          },
        ],
      },
    },
    {
      id: "EXP-2026-103",
      employeeId: "emp_andrei_bivol",
      createdAt: "2026-11-10T11:05:00.000Z",
      payload: {
        employeeId: "emp_andrei_bivol",
        tripTitle: "Berlin Cloud Architecture Summit",
        destinationCountry: "EU Standard",
        tripStart: "2026-11-09",
        tripEnd: "2026-11-10",
        merchant: "NH Collection Berlin Friedrichstrasse GmbH",
        receiptDate: "2026-11-10",
        originalCurrency: "EUR",
        vatNumberPresent: true,
        notes: "Hotel folio includes valid stay plus minibar wine and Sunday return taxi.",
        submittedVia: "file_upload",
        aiEngine: "gemini",
        lineItems: [
          {
            id: "li_103_1",
            description: "Business room stay (2 nights)",
            category: "lodging",
            amount: 310,
            currency: "EUR",
            date: "2026-11-09",
          },
          {
            id: "li_103_2",
            description: "Speaker working dinner",
            category: "meals",
            amount: 64,
            currency: "EUR",
            date: "2026-11-10",
          },
          {
            id: "li_103_3",
            description: "Minibar wine and spirits",
            category: "meals",
            amount: 29,
            currency: "EUR",
            date: "2026-11-10",
          },
          {
            id: "li_103_4",
            description: "Sunday weekend taxi outside trip dates",
            category: "transport",
            amount: 46,
            currency: "EUR",
            date: "2026-11-15",
          },
        ],
      },
    },
    {
      id: "EXP-2026-104",
      employeeId: "emp_claire_dubois",
      createdAt: "2026-11-12T16:40:00.000Z",
      payload: {
        employeeId: "emp_claire_dubois",
        tripTitle: "New York Partner Integration Workshop",
        destinationCountry: "US",
        tripStart: "2026-11-11",
        tripEnd: "2026-11-12",
        merchant: "Midtown Executive Dining & Transit",
        receiptDate: "2026-11-12",
        originalCurrency: "USD",
        vatNumberPresent: true,
        notes: "Partner technical workshop meals and airport transit.",
        submittedVia: "manual",
        aiEngine: "deterministic-fallback",
        lineItems: [
          {
            id: "li_104_1",
            description: "JFK express rail & metro pass",
            category: "transport",
            amount: 45,
            currency: "USD",
            date: "2026-11-11",
          },
          {
            id: "li_104_2",
            description: "Partner working dinners (2 days)",
            category: "meals",
            amount: 260,
            currency: "USD",
            date: "2026-11-12",
          },
        ],
      },
    },
  ];

  for (const item of seedPayloads) {
    const emp = SEED_EMPLOYEES.find((e) => e.id === item.employeeId) ?? SEED_EMPLOYEES[0];
    const evaluated = evaluateExpenseClaim({
      id: item.id,
      employee: emp,
      payload: item.payload,
      existingClaims: claims,
      policy,
      createdAt: item.createdAt,
    });
    claims.unshift(evaluated);
  }

  const auditLog: AuditEvent[] = [
    {
      id: "aud_seed_4",
      timestamp: "2026-11-12T16:40:00.000Z",
      actor: "autopilot",
      actorName: "ExpensePilot Policy Engine",
      workflow: "triage",
      summary:
        "Flagged EXP-2026-104 (Claire Dubois) for Finance review: US meal claims exceed 190.00 EUR per-diem cap.",
      minutesSaved: 9,
    },
    {
      id: "aud_seed_3",
      timestamp: "2026-11-10T11:05:00.000Z",
      actor: "autopilot",
      actorName: "ExpensePilot Policy Engine",
      workflow: "triage",
      summary:
        "Blocked 75.00 EUR on EXP-2026-103 (Andrei Bivol): excluded minibar wine and Sunday out-of-window taxi; 374.00 EUR compliant subset isolated.",
      minutesSaved: 14,
    },
    {
      id: "aud_seed_2",
      timestamp: "2026-11-05T14:30:00.000Z",
      actor: "autopilot",
      actorName: "ExpensePilot Policy Engine",
      workflow: "triage",
      summary:
        "Flagged EXP-2026-102 (Victor Rotaru, 214.20 EUR) above 150.00 EUR auto-approve threshold for Finance sign-off.",
      minutesSaved: 8,
    },
    {
      id: "aud_seed_1",
      timestamp: "2026-11-04T09:15:00.000Z",
      actor: "autopilot",
      actorName: "ExpensePilot Policy Engine",
      workflow: "settlement",
      summary:
        "Auto-approved EXP-2026-101 (Elena Moraru, 80.41 EUR) within Romania per-diem limits and auto-approve cap.",
      minutesSaved: 11,
    },
  ];

  const outbox: OutboxMessage[] = [
    {
      id: "out_seed_1",
      timestamp: "2026-11-10T11:05:02.000Z",
      channel: "slack",
      recipient: "#finance-expense-triage",
      subject: "Policy Violation on EXP-2026-103 (Andrei Bivol)",
      bodyPreview:
        "Excluded 75.00 EUR (minibar + weekend taxi). Compliant subset ready: 374.00 EUR.",
      payloadJson: {
        claimId: "EXP-2026-103",
        verdict: "Policy Violation",
        compliantEur: 374,
        deductedEur: 75,
      },
      deliveryStatus: "logged_local",
      workflow: "triage",
    },
  ];

  const blockedViolationsEur = round2(
    claims.reduce((sum, claim) => sum + claim.deductedEur, 0)
  );

  return {
    version: 1,
    employees: SEED_EMPLOYEES.map((e) => ({ ...e })),
    claims,
    policy,
    auditLog,
    outbox,
    metrics: {
      automatedChecksCount: claims.length,
      minutesSavedTotal: 42,
      blockedViolationsEur,
    },
  };
}
