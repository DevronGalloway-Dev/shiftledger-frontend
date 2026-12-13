import type { ShiftPunch } from "../types/shift";

const API_ROOT = (import.meta.env.VITE_API_URL || "https://shiftledger-backend-production.up.railway.app").replace(/\/+$/, "");
const BASE_URL = `${API_ROOT}/api/shifts`;

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status} from ${BASE_URL}: ${text || res.statusText}`);
  }
  return res.json() as Promise<T>;
}

async function safeFetch<T>(url: string, options?: RequestInit): Promise<T> {
  try {
    const res = await fetch(url, options);
    return await handleResponse<T>(res);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new Error(`[Target: ${url}] ${msg}`);
  }
}

export function fetchShifts(): Promise<ShiftPunch[]> {
  return safeFetch<ShiftPunch[]>(`${BASE_URL}`, {
    headers: { "X-Tenant-Id": "graham-store-01" },
  });
}

export function clockInEmployee(employeeName: string, hourlyRate: number): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/clock-in`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Tenant-Id": "graham-store-01",
    },
    body: JSON.stringify({ employeeName, hourlyRate }),
  });
}

export function clockOutEmployee(shiftId: string): Promise<ShiftPunch> {
  return safeFetch<ShiftPunch>(`${BASE_URL}/${shiftId}/clock-out`, {
    method: "POST",
    headers: { "X-Tenant-Id": "graham-store-01" },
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
      "X-Tenant-Id": "graham-store-01",
    },
    body: JSON.stringify({ correctedClockOut, managerNote, managerPin }),
  });
}

