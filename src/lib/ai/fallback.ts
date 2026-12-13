import {
  Currency,
  ExpenseCategory,
  ParsedExpenseInput,
  TripCountry,
} from "../storage/types";

function detectCountry(text: string): TripCountry {
  const lower = text.toLowerCase();
  if (/\bmoldova\b|chi[șs]in[ăa]u|\bmdl\b/.test(lower)) return "Moldova";
  if (/\bromania\b|bucharest|bucure[șs]ti|cluj|timi[șs]oara|ia[șs]i|\bron\b/.test(lower)) {
    return "Romania";
  }
  if (/\bus\b|\busa\b|united states|new york|san francisco|chicago|austin|\busd\b/.test(lower)) {
    return "US";
  }
  return "EU Standard";
}

function detectCurrency(token: string, country: TripCountry): Currency {
  const upper = token.trim().toUpperCase();
  if (upper === "EUR" || upper === "€") return "EUR";
  if (upper === "MDL") return "MDL";
  if (upper === "RON") return "RON";
  if (upper === "USD" || upper === "$") return "USD";
  if (upper === "LEI") {
    return country === "Moldova" ? "MDL" : "RON";
  }
  return country === "Moldova"
    ? "MDL"
    : country === "Romania"
      ? "RON"
      : country === "US"
        ? "USD"
        : "EUR";
}

function detectCategory(description: string): ExpenseCategory {
  const lower = description.toLowerCase();
  if (/\b(hotel|room|motel|lodging|accommodation|cazare|night|nights|stay|airbnb)\b/.test(lower)) {
    return "lodging";
  }
  if (/\b(taxi|uber|bolt|rail|train|flight|shuttle|metro|bus|airport|parking|fuel|transport)\b/.test(lower)) {
    return "transport";
  }
  if (/\b(lunch|dinner|breakfast|meal|meals|bistro|restaurant|coffee|minibar|beer|wine|bar|spirits|pranz|cina)\b/.test(lower)) {
    return "meals";
  }
  if (/\b(conference|summit|pass|workshop|expo|registration|seminar)\b/.test(lower)) {
    return "conference";
  }
  if (/\b(adapter|cable|supplies|stationery|printing)\b/.test(lower)) {
    return "supplies";
  }
  return "other";
}

function normalizeDateToken(raw: string): string | null {
  const iso = raw.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = raw.match(/\b(\d{2})[./](\d{2})[./](\d{4})\b/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;

  return null;
}

function parseAmountNumber(raw: string): number {
  const cleaned = raw.replace(/\s+/g, "").replace(/,/g, ".");
  const val = Number(cleaned);
  return Number.isFinite(val) && val > 0 ? Math.round(val * 100) / 100 : 0;
}

export function parseExpenseFallback(rawText: string): ParsedExpenseInput {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const countryMatch = rawText.match(/(?:destination country|country|destination)\s*:\s*([^\n]+)/i);
  const destinationCountry: TripCountry = countryMatch
    ? detectCountry(countryMatch[1])
    : detectCountry(rawText);

  const merchantMatch = rawText.match(/(?:merchant|vendor|hotel|supplier|emitent)\s*:\s*([^\n]+)/i);
  const merchant =
    merchantMatch?.[1]?.trim().slice(0, 140) ||
    lines.find((l) => !/^(receipt|trip|currency|vat|line items|date)/i.test(l))?.slice(0, 120) ||
    "Corporate Travel Merchant";

  const tripTitleMatch = rawText.match(/(?:trip title|trip|purpose)\s*:\s*([^\n]+)/i);
  const tripTitle = tripTitleMatch?.[1]?.trim().slice(0, 140) || `${destinationCountry} Business Trip`;

  const currencyMatch = rawText.match(/(?:currency|moneda)\s*:\s*(EUR|MDL|RON|USD|LEI)/i);
  const primaryCurrency: Currency = currencyMatch
    ? detectCurrency(currencyMatch[1], destinationCountry)
    : detectCurrency("", destinationCountry);

  const receiptDateMatch = rawText.match(/(?:receipt date|invoice date|date|data)\s*:\s*([^\n]+)/i);
  const fallbackToday = new Date().toISOString().slice(0, 10);
  const receiptDate =
    (receiptDateMatch ? normalizeDateToken(receiptDateMatch[1]) : null) ||
    normalizeDateToken(rawText) ||
    fallbackToday;

  const windowMatch = rawText.match(
    /(?:trip window|travel dates|dates)\s*:\s*(\d{4}-\d{2}-\d{2})\s*(?:to|-)\s*(\d{4}-\d{2}-\d{2})/i
  );
  const tripStart = windowMatch?.[1] ?? receiptDate;
  const tripEnd = windowMatch?.[2] ?? receiptDate;

  const vatNumberPresent =
    /(?:vat\s*(?:id|no|number)?|cui|cif|cod fiscal|tva)\s*[:#]?\s*[a-z0-9]{5,}/i.test(rawText) ||
    /\b(?:RO|DE|MD|FR|NL)\d{6,12}\b/i.test(rawText);

  const parsedItems: ParsedExpenseInput["lineItems"] = [];

  for (const line of lines) {
    // Skip metadata header lines
    if (/^(merchant|vendor|receipt date|trip title|destination country|trip window|currency|vat id|line items)\s*:/i.test(line)) {
      continue;
    }

    // Structured pipe format: "- 2026-11-18 | Standard business room | lodging | 290.00 EUR"
    const pipeMatch = line.match(
      /^-?\s*(?:(\d{4}-\d{2}-\d{2})\s*\|\s*)?([^|]+?)\s*\|\s*(lodging|transport|meals|conference|supplies|other)\s*\|\s*([0-9]+(?:[.,][0-9]{1,2})?)\s*(EUR|MDL|RON|USD|LEI|€|\$)?/i
    );
    if (pipeMatch) {
      const amount = parseAmountNumber(pipeMatch[4]);
      if (amount > 0) {
        parsedItems.push({
          date: pipeMatch[1] || receiptDate,
          description: pipeMatch[2].trim().slice(0, 260),
          category: pipeMatch[3].toLowerCase() as ExpenseCategory,
          amount,
          currency: pipeMatch[5]
            ? detectCurrency(pipeMatch[5], destinationCountry)
            : primaryCurrency,
        });
        continue;
      }
    }

    // Ignore aggregate total lines if itemized lines exist
    if (/^(total|grand total|subtotal|amount due|vat total)\b/i.test(line)) {
      continue;
    }

    // Free-form line with trailing amount + currency
    const freeMatch = line.match(
      /^-?\s*(?:(\d{4}-\d{2}-\d{2})\s+)?(.+?)\s+([0-9]+(?:[.,][0-9]{1,2})?)\s*(EUR|MDL|RON|USD|LEI|€|\$)\b/i
    );
    if (freeMatch) {
      const amount = parseAmountNumber(freeMatch[3]);
      const desc = freeMatch[2].replace(/[-:|]+$/, "").trim();
      if (amount > 0 && desc.length >= 2) {
        parsedItems.push({
          date: freeMatch[1] || receiptDate,
          description: desc.slice(0, 260),
          category: detectCategory(desc),
          amount,
          currency: detectCurrency(freeMatch[4], destinationCountry),
        });
      }
    }
  }

  if (parsedItems.length === 0) {
    const anyAmountMatch = rawText.match(
      /([0-9]+(?:[.,][0-9]{1,2})?)\s*(EUR|MDL|RON|USD|LEI|€|\$)/i
    );
    const amount = anyAmountMatch ? parseAmountNumber(anyAmountMatch[1]) : 45;
    const currency = anyAmountMatch
      ? detectCurrency(anyAmountMatch[2], destinationCountry)
      : primaryCurrency;

    parsedItems.push({
      date: receiptDate,
      description: lines[0]?.slice(0, 200) || "Travel expense receipt",
      category: detectCategory(rawText),
      amount: amount > 0 ? amount : 45,
      currency,
    });
  }

  return {
    merchant,
    receiptDate,
    originalCurrency: parsedItems[0]?.currency ?? primaryCurrency,
    tripTitle,
    destinationCountry,
    tripStart,
    tripEnd,
    vatNumberPresent,
    notes: "",
    lineItems: parsedItems,
  };
}
