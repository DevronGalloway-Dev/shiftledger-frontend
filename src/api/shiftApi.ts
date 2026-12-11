import type { ShiftPunch } from "../types/shift";

const API_ROOT = import.meta.env.VITE_API_URL || "http://localhost:8080";
const BASE_URL = `${API_ROOT}/api/shifts`;
const HEADERS = {
  "Content-Type": "application/json",
  "X-Tenant-Id": "graham-store-01",
};

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: "Server request failed" }));
    throw new Error(errBody.error || `Error ${res.status}`);
  }
  return res.json();
}

export async function fetchShifts(): Promise<ShiftPunch[]> {
  const res = await fetch(BASE_URL, { headers: HEADERS });
  return handleResponse<ShiftPunch[]>(res);
}

export async function clockInEmployee(employeeName: string, hourlyRate: number): Promise<ShiftPunch> {
  const res = await fetch(`${BASE_URL}/clock-in`, {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify({ employeeName, hourlyRate }),
  });
  return handleResponse<ShiftPunch>(res);
}

export async function clockOutEmployee(shiftId: string): Promise<ShiftPunch> {
  const res = await fetch(`${BASE_URL}/${shiftId}/clock-out`, {
    method: "POST",
    headers: HEADERS,
  });
  return handleResponse<ShiftPunch>(res);
}

export async function fixMissedPunch(
  shiftId: string,
  correctedClockOutIso: string,
  managerNote: string,
  managerPin: string
): Promise<ShiftPunch> {
  const res = await fetch(`${BASE_URL}/${shiftId}/fix`, {
    method: "PUT",
    headers: HEADERS,
    body: JSON.stringify({
      correctedClockOut: correctedClockOutIso,
      managerNote,
      managerPin,
    }),
  });
  return handleResponse<ShiftPunch>(res);
}

