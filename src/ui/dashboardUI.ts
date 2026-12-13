import { getStoreId } from "../api/shiftApi";
import type { ShiftPunch } from "../types/shift";

export type ShiftFilter = "ALL" | "TODAY" | "AM" | "PM";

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

function formatDate(iso: string | null): string {
  if (!iso) return "Active";
  return new Date(iso).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getFilteredShifts(
  shifts: ShiftPunch[],
  filter: ShiftFilter,
  includeArchived = false
): ShiftPunch[] {
  const todayStr = new Date().toDateString();
  const cutoff = getArchiveCutoff();

  return shifts.filter((s) => {
    const start = new Date(s.clockIn);
    if (!includeArchived && cutoff > 0 && s.clockOut && start.getTime() <= cutoff) {
      return false;
    }
    if (filter === "ALL") return true;
    if (start.toDateString() !== todayStr) return false;
    if (filter === "TODAY") return true;
    return filter === "AM" ? start.getHours() < 15 : start.getHours() >= 15;
  });
}

export function updateLaborAnalytics(
  shifts: ShiftPunch[],
  filter: ShiftFilter,
  includeArchived = false
): void {
  const filtered = getFilteredShifts(shifts, filter, includeArchived);
  const activeWorkers = shifts.filter((s) => !s.clockOut && !s.breakStart);
  const hourlyBurn = activeWorkers.reduce((sum, s) => sum + Number(s.hourlyRate || 0), 0);

  const burnPill = document.querySelector<HTMLElement>("#burn-rate-pill");
  if (burnPill) {
    burnPill.textContent = `Burn: $${hourlyBurn.toFixed(2)}/hr (${activeWorkers.length} working)`;
  }

  const nowMs = Date.now();
  let totalCost = 0;
  let totalHours = 0;

  for (const s of filtered) {
    if (s.clockOut) {
      totalCost += Number(s.grossPay || 0);
      totalHours += Number(s.totalHours || 0);
    } else {
      const endMs = s.breakStart ? new Date(s.breakStart).getTime() : nowMs;
      const grossMins = Math.max(0, (endMs - new Date(s.clockIn).getTime()) / 60000);
      const netHours = Math.max(0, (grossMins - Number(s.totalBreakMinutes || 0)) / 60);
      totalHours += netHours;
      totalCost += netHours * Number(s.hourlyRate || 0);
    }
  }

  const costEl = document.querySelector<HTMLElement>("#filtered-labor-cost");
  const hoursEl = document.querySelector<HTMLElement>("#filtered-labor-hours");
  if (costEl) costEl.textContent = `$${totalCost.toFixed(2)}`;
  if (hoursEl) hoursEl.textContent = `${totalHours.toFixed(2)}h`;

  const sales = Number(document.querySelector<HTMLInputElement>("#shift-sales-input")?.value || 0);
  const target = Number(document.querySelector<HTMLInputElement>("#target-labor-input")?.value || 22);
  const badge = document.querySelector<HTMLElement>("#labor-percent-badge");

  if (badge) {
    if (sales > 0) {
      const pct = (totalCost / sales) * 100;
      badge.textContent = `Labor: ${pct.toFixed(1)}% (Target: ≤${target}%)`;
      badge.style.color = pct <= target ? "#34d399" : "#f87171";
    } else {
      badge.textContent = "Enter Shift Sales for Labor %";
      badge.style.color = "#94a3b8";
    }
  }
}

export function renderDashboard(
  shifts: ShiftPunch[],
  filter: ShiftFilter,
  includeArchived = false
): void {
  const visible = getFilteredShifts(shifts, filter, includeArchived);

  const openEl = document.querySelector<HTMLElement>("#stat-open");
  const hoursEl = document.querySelector<HTMLElement>("#stat-hours");
  const otEl = document.querySelector<HTMLElement>("#stat-ot");
  const payEl = document.querySelector<HTMLElement>("#stat-pay");

  if (openEl) openEl.textContent = String(shifts.filter((s) => !s.clockOut).length);
  if (hoursEl) hoursEl.textContent = `${visible.reduce((a, s) => a + Number(s.totalHours || 0), 0).toFixed(2)}h`;
  if (otEl) otEl.textContent = `${visible.reduce((a, s) => a + Number(s.overtimeHours || 0), 0).toFixed(2)}h`;
  if (payEl) payEl.textContent = `$${visible.reduce((a, s) => a + Number(s.grossPay || 0), 0).toFixed(2)}`;

  updateLaborAnalytics(shifts, filter, includeArchived);

  const listEl = document.querySelector<HTMLElement>("#shift-list");
  if (!listEl) return;

  if (visible.length === 0) {
    listEl.innerHTML = `<p class="sub">No active shifts in this view.</p>`;
    return;
  }

  const cutoff = getArchiveCutoff();

  listEl.innerHTML = visible
    .map((s) => {
      const isOpen = !s.clockOut;
      const isOnBreak = isOpen && Boolean(s.breakStart);
      const isArchived = !isOpen && cutoff > 0 && new Date(s.clockIn).getTime() <= cutoff;
      const breakMins = Number(s.totalBreakMinutes || 0);

      const badge = isOnBreak
        ? `<span class="badge" style="background:#78350f;color:#fde68a;">ON BREAK</span>`
        : isOpen
        ? `<span class="badge badge-open">OPEN</span>`
        : isArchived
        ? `<span class="badge" style="background:#334155;color:#cbd5e1;">ARCHIVED</span>`
        : `<span class="badge badge-done">${s.status}</span>`;

      const buttons = isOpen
        ? `
          <button class="btn-break" data-id="${s.id}" data-on-break="${isOnBreak}" style="background:${isOnBreak ? "#f59e0b" : "#334155"};color:${isOnBreak ? "#111827" : "#f8fafc"};font-weight:700;">
            ${isOnBreak ? "End Break" : "Start Break"}
          </button>
          <button class="btn-clock-out" data-id="${s.id}">Clock Out</button>
          <button class="btn-fix" data-id="${s.id}" style="background:#475569;">Fix Punch</button>
        `
        : `<button class="btn-fix" data-id="${s.id}" style="background:#475569;">Fix Punch</button>`;

      return `
        <div class="shift-row" style="${isArchived ? "opacity:0.72;" : ""}">
          <div>
            <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
              <strong>${s.employeeName}</strong>
              ${badge}
            </div>
            <div class="sub" style="margin-top:0.25rem;">
              In: ${formatDate(s.clockIn)} • Out: ${formatDate(s.clockOut)} • Break: ${breakMins}m • Rate: $${Number(s.hourlyRate).toFixed(2)}/hr
            </div>
            ${!isOpen ? `<div class="sub">Net: <strong>${Number(s.totalHours).toFixed(2)}h</strong> (Reg: ${Number(s.regularHours).toFixed(2)}h, OT: ${Number(s.overtimeHours).toFixed(2)}h) • Gross: <strong>$${Number(s.grossPay).toFixed(2)}</strong></div>` : ""}
            ${s.auditNote ? `<div class="sub" style="color:#93c5fd;">Audit: ${s.auditNote}</div>` : ""}
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">${buttons}</div>
        </div>
      `;
    })
    .join("");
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
    `"${(s.auditNote || "").replace(/"/g, '""')}"`,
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

