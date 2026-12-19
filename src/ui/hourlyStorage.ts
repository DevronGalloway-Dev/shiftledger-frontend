import { getStoreId, saveCloudHourlySale } from "../api/shiftApi";

const syncTimers: Record<string, number> = {};

function salesStorageKey(dateStr: string): string {
  return `shiftledger_hourly_sales_${getStoreId()}_${dateStr}`;
}

function svcStorageKey(dateStr: string): string {
  return `shiftledger_hourly_svc_${getStoreId()}_${dateStr}`;
}

export function loadHourlySales(dateStr: string): Record<number, number> {
  try {
    return JSON.parse(localStorage.getItem(salesStorageKey(dateStr)) || "{}");
  } catch {
    return {};
  }
}

export function saveHourlySale(dateStr: string, hour: number, amount: number): void {
  const current = loadHourlySales(dateStr);
  if (amount > 0) {
    current[hour] = amount;
  } else {
    delete current[hour];
  }
  localStorage.setItem(salesStorageKey(dateStr), JSON.stringify(current));

  const timerKey = `${dateStr}_${hour}`;
  window.clearTimeout(syncTimers[timerKey]);
  syncTimers[timerKey] = window.setTimeout(() => {
    saveCloudHourlySale(dateStr, hour, amount).catch(() => {});
  }, 400);
}

export function loadHourlySvc(dateStr: string): Record<number, number> {
  try {
    return JSON.parse(localStorage.getItem(svcStorageKey(dateStr)) || "{}");
  } catch {
    return {};
  }
}

export function saveHourlySvc(dateStr: string, hour: number, seconds: number): void {
  const current = loadHourlySvc(dateStr);
  if (seconds > 0) {
    current[hour] = seconds;
  } else {
    delete current[hour];
  }
  localStorage.setItem(svcStorageKey(dateStr), JSON.stringify(current));
}

export function calcAvgServiceTime(svcMap: Record<number, number>): number {
  const vals = Object.values(svcMap)
    .map(Number)
    .filter((v) => v > 0);
  if (vals.length === 0) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}
