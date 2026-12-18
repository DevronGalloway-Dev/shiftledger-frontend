import type { ShiftPunch } from "../types/shift";

const API_ROOT = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");
const BASE_URL = `${API_ROOT}/api/shifts`;

export function getStoreId(): string {
  const params = new URLSearchParams(window.location.search);
  const urlStore = params.get("store")?.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "");
  if (urlStore) {
    localStorage.setItem("shiftledger_store_id", urlStore);
    return urlStore;
  }
  return localStorage.getItem("shiftledger_store_id") || "demo-store";
}

export function getStoreKey(): string {
  const params = new URLSearchParams(window.location.search);
  const urlKey = params.get("key")?.trim();
  if (urlKey) {
    localStorage.setItem("shiftledger_store_key", urlKey);
    return urlKey;
  }
  return localStorage.getItem("shiftledger_store_key") || "";
}

export function getDeviceId(): string {
  let id = localStorage.getItem("shiftledger_device_id");
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    localStorage.setItem("shiftledger_device_id", id);
  }
  return id;
}

function storeHeaders(includeJson = false): Record<string, string> {
  const headers: Record<string, string> = {
    "X-Tenant-Id": getStoreId(),
    "X-Store-Key": getStoreKey(),
    "X-Device-Id": getDeviceId(),
  };
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    let parsedMsg = text || res.statusText;
    try {
      const json = JSON.parse(text);
      if (json.error) parsedMsg = json.error;
    } catch {
      // keep raw text
    }
    throw new Error(parsedMsg);
  }
  return res.json() as Promise<T>;
}

async function safeFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, options);
  return handleResponse<T>(res);
}

export function fetchStoreInfo(): Promise<{ tenantId: string; businessName: string }> {
  return safeFetch<{ tenantId: string; businessName: string }>(`${BASE_URL}/store-info`, {
    headers: storeHeaders(),
  });
}

export function verifyStoreManagerPin(managerPin: string): Promise<{ valid: boolean }> {
  return safeFetch<{ valid: boolean }>(`${BASE_URL}/verify-pin`, {
    method: "POST",
    headers: storeHeaders(true),
    body: JSON.stringify({ managerPin }),
  });
}

export function registerNewStore(payload: {
  adminSecret: string;
  tenantId: string;
  businessName: string;
  accessKey: string;
  managerPin: string;
}): Promise<{ tenantId: string; businessName: string; status: string }> {
  return safeFetch<{ tenantId: string; businessName: string; status: string }>(
    `${BASE_URL}/admin/register-store`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
}

export function fetchShifts(): Promise<ShiftPunch[]> {
  return safeFetch<ShiftPunch[]>(`${BASE_URL}`, {
    headers: storeHeaders(),
  });
}

export function clockInEmployee(employeeName: string, hourlyRate: number): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/clock-in`, {
    method: "POST",
    headers: storeHeaders(true),
    body: JSON.stringify({ employeeName, hourlyRate }),
  });
}

export function startEmployeeBreak(shiftId: string, managerPin: string): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/${shiftId}/break-start`, {
    method: "POST",
    headers: storeHeaders(true),
    body: JSON.stringify({ managerPin }),
  });
}

export function endEmployeeBreak(shiftId: string, managerPin: string): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/${shiftId}/break-end`, {
    method: "POST",
    headers: storeHeaders(true),
    body: JSON.stringify({ managerPin }),
  });
}

export function clockOutEmployee(shiftId: string): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/${shiftId}/clock-out`, {
    method: "POST",
    headers: storeHeaders(),
  });
}

export function fixMissedPunch(
  shiftId: string,
  correctedClockOut: string,
  managerNote: string,
  managerPin: string
): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/${shiftId}/fix`, {
    method: "PUT",
    headers: storeHeaders(true),
    body: JSON.stringify({ correctedClockOut, managerNote, managerPin }),
  });
}

export function createStripeCheckout(payload: {
  displayName: string;
  email: string;
  managerPin: string;
}): Promise<{ checkoutUrl: string }> {
  return safeFetch<{ checkoutUrl: string }>(`${API_ROOT}/api/billing/create-checkout`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function checkStripeSessionStatus(sessionId: string): Promise<{
  status: "PENDING" | "READY";
  tenantId?: string;
  accessKey?: string;
  businessName?: string;
}> {
  return safeFetch(`${API_ROOT}/api/billing/session-status?session_id=${encodeURIComponent(sessionId)}`);
}

export function fetchCloudSales(sinceDate: string): Promise<Record<string, Record<number, number>>> {
  return safeFetch<Record<string, Record<number, number>>>(
    `${API_ROOT}/api/sales?since=${encodeURIComponent(sinceDate)}`,
    { headers: storeHeaders() }
  );
}

export function saveCloudHourlySale(saleDate: string, saleHour: number, amount: number): Promise<{ status: string }> {
  return safeFetch<{ status: string }>(`${API_ROOT}/api/sales`, {
    method: "POST",
    headers: storeHeaders(true),
    body: JSON.stringify({ saleDate, saleHour, amount }),
  });
}
