import { getStoreId } from "../api/shiftApi";
import type { ShiftPunch } from "../types/shift";

const archiveStorageKey = () => `shiftledger_cleared_at_${getStoreId()}`;

export function getArchiveCutoff(): number {
  return Number(localStorage.getItem(archiveStorageKey()) || 0);
}

export function setArchiveCutoff(timestampMs: number): void {
  if (timestampMs > 0) {
    localStorage.setItem(archiveStorageKey(), String(timestampMs));
  } else {
    localStorage.removeItem(archiveStorageKey());
  }
}

export function showError(msg: string): void {
  const banner = document.querySelector<HTMLElement>("#error-banner");
  if (!banner) return;
  banner.style.background = "";
  banner.style.borderColor = "";
  banner.style.color = "";
  banner.textContent = msg;
  banner.style.display = "block";
}

export function clearError(): void {
  const banner = document.querySelector<HTMLElement>("#error-banner");
  if (!banner) return;
  banner.style.background = "";
  banner.style.borderColor = "";
  banner.style.color = "";
  banner.textContent = "";
  banner.style.display = "none";
}

export function cleanAuditDisplay(auditNote: string | null): string {
  if (!auditNote) return "";
  return auditNote
    .replace(/\s*\[[0-9T:.\-+Z]+\|[^\]]*\]/g, "")
    .replace(/\s*\[[0-9T:.\-+Z]+\|/g, "")
    .replace(/\s*[0-9T:.\-+Z]+\]/g, "")
    .trim();
}

export function exportPayrollCsv(shifts: ShiftPunch[]): void {
  if (!shifts || shifts.length === 0) {
    showError("No shifts available to export yet.");
    return;
  }

  clearError();

  const headers = [
    "Employee",
    "Status",
    "ClockIn",
    "ClockOut",
    "BreakMinutes",
    "NetHours",
    "RegularHours",
    "OvertimeHours",
    "HourlyRate",
    "GrossPay",
    "AuditNote",
  ];

  const rows = shifts.map((s) => [
    `"${s.employeeName.replace(/"/g, '""')}"`,
    s.status,
    s.clockIn,
    s.clockOut || "OPEN",
    s.totalBreakMinutes || 0,
    Number(s.totalHours || 0).toFixed(2),
    Number(s.regularHours || 0).toFixed(2),
    Number(s.overtimeHours || 0).toFixed(2),
    Number(s.hourlyRate || 0).toFixed(2),
    Number(s.grossPay || 0).toFixed(2),
    `"${cleanAuditDisplay(s.auditNote).replace(/"/g, '""')}"`,
  ]);

  const csvContent = "\uFEFF" + [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const filename = `shiftledger-${getStoreId()}-payroll.csv`;
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  const banner = document.querySelector<HTMLElement>("#error-banner");
  if (banner) {
    banner.style.display = "block";
    banner.style.background = "#064e3b";
    banner.style.borderColor = "#10b981";
    banner.style.color = "#ecfdf5";
    banner.innerHTML = `CSV ready (${shifts.length} shifts): <a href="${url}" download="${filename}" style="color:#6ee7b7;font-weight:700;text-decoration:underline;">Tap here to save ${filename}</a>`;
  }
}

