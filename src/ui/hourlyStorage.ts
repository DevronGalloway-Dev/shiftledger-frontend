import { getDeviceId, getStoreId, getStoreKey, saveCloudHourlySale } from "../api/shiftApi";

const syncTimers: Record<string, number> = {};

export interface DualSvcEntry {
  w1: number;
  w2: number;
}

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

  const timerKey = `sale_${dateStr}_${hour}`;
  window.clearTimeout(syncTimers[timerKey]);
  syncTimers[timerKey] = window.setTimeout(() => {
    saveCloudHourlySale(dateStr, hour, amount).catch(() => {});
  }, 400);
}

export function loadHourlySvc(dateStr: string): Record<number, DualSvcEntry> {
  try {
    const raw = JSON.parse(localStorage.getItem(svcStorageKey(dateStr)) || "{}");
    const normalized: Record<number, DualSvcEntry> = {};
    for (const [k, v] of Object.entries(raw)) {
      const hr = Number(k);
      if (typeof v === "number") {
        if (v > 0) normalized[hr] = { w1: v, w2: 0 };
      } else if (v && typeof v === "object") {
        const obj = v as { w1?: number; w2?: number };
        const w1 = Number(obj.w1 || 0);
        const w2 = Number(obj.w2 || 0);
        if (w1 > 0 || w2 > 0) normalized[hr] = { w1, w2 };
      }
    }
    return normalized;
  } catch {
    return {};
  }
}

export function saveHourlySvc(dateStr: string, hour: number, w1: number, w2: number): void {
  const current = loadHourlySvc(dateStr);
  if (w1 > 0 || w2 > 0) {
    current[hour] = { w1, w2 };
  } else {
    delete current[hour];
  }
  localStorage.setItem(svcStorageKey(dateStr), JSON.stringify(current));

  const timerKey = `svc_${dateStr}_${hour}`;
  window.clearTimeout(syncTimers[timerKey]);
  syncTimers[timerKey] = window.setTimeout(() => {
    fetch("/api/workspace/svc", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Tenant-Id": getStoreId(),
        "X-Store-Key": getStoreKey(),
        "X-Device-Id": getDeviceId(),
      },
      body: JSON.stringify({ saleDate: dateStr, saleHour: hour, w1, w2 }),
    }).catch(() => {});
  }, 400);
}

export function getHourEffectiveSvc(entry?: DualSvcEntry): number {
  if (!entry) return 0;
  const w1 = Number(entry.w1 || 0);
  const w2 = Number(entry.w2 || 0);
  if (w1 > 0 && w2 > 0) return (w1 + w2) / 2;
  if (w1 > 0) return w1;
  if (w2 > 0) return w2;
  return 0;
}

export function calcAvgServiceTime(svcMap: Record<number, DualSvcEntry>): number {
  const vals = Object.values(svcMap)
    .map((entry) => getHourEffectiveSvc(entry))
    .filter((v) => v > 0);
  if (vals.length === 0) return 0;
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}
