import type { ShiftPunch } from "../types/shift";

const API_ROOT = (import.meta.env.VITE_API_URL || "https://railway.app").replace(/\/+$/, "");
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
  try {
    const res = await fetch(url, options);
    return await handleResponse<T>(res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(msg);
  }
}

export function fetchShifts(): Promise<ShiftPunch[]> {
  return safeFetch<ShiftPunch[]>(`${BASE_URL}`, {
    headers: { "X-Tenant-Id": getStoreId() },
  });
}

export function clockInEmployee(employeeName: string, hourlyRate: number): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/clock-in`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Tenant-Id": getStoreId(),
    },
    body: JSON.stringify({ employeeName, hourlyRate }),
  });
}

export function startEmployeeBreak(shiftId: string, managerPin: string): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/${shiftId}/break-start`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Tenant-Id": getStoreId(),
    },
    body: JSON.stringify({ managerPin }),
  });
}

export function endEmployeeBreak(shiftId: string, managerPin: string): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/${shiftId}/break-end`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Tenant-Id": getStoreId(),
    },
    body: JSON.stringify({ managerPin }),
  });
}

export function clockOutEmployee(shiftId: string): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/${shiftId}/clock-out`, {
    method: "POST",
    headers: { "X-Tenant-Id": getStoreId() },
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
    headers: {
      "Content-Type": "application/json",
      "X-Tenant-Id": getStoreId(),
    },
    body: JSON.stringify({ correctedClockOut, managerNote, managerPin }),
  });
}

