import { Currency, PolicyConfig } from "../storage/types";

export const DEFAULT_FX_TO_EUR: PolicyConfig["fxToEur"] = {
  EUR: 1,
  MDL: 0.051,
  RON: 0.201,
  USD: 0.92,
};

/**
 * Rounds a monetary figure to two decimal places with epsilon compensation
 * to prevent IEEE-754 floating-point drift across line-item sums.
 */
export function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getFxRateToEur(currency: Currency, fxToEur: PolicyConfig["fxToEur"]): number {
  const rate = fxToEur[currency];
  return Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_FX_TO_EUR[currency];
}

export function convertToEur(
  amount: number,
  currency: Currency,
  fxToEur: PolicyConfig["fxToEur"]
): { amountEur: number; fxRateToEur: number } {
  const fxRateToEur = getFxRateToEur(currency, fxToEur);
  return {
    amountEur: round2(Math.max(0, amount) * fxRateToEur),
    fxRateToEur,
  };
}

export function convertFromEur(
  amountEur: number,
  targetCurrency: Currency,
  fxToEur: PolicyConfig["fxToEur"]
): number {
  const rate = getFxRateToEur(targetCurrency, fxToEur);
  return round2(Math.max(0, amountEur) / rate);
}

export function formatMoney(amount: number, currency: Currency | "EUR" = "EUR"): string {
  return `${round2(amount).toFixed(2)} ${currency}`;
}
