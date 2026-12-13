import {
  fetchShifts,
  clockInEmployee,
  startEmployeeBreak,
  endEmployeeBreak,
  clockOutEmployee,
  fixMissedPunch,
  getStoreId,
} from "./api/shiftApi";
import {
  clearError,
  exportPayrollCsv,
  renderDashboard,
  showError,
  updateLaborAnalytics,
  type ShiftFilter,
} from "./ui/dashboardUI";
import type { ShiftPunch } from "./types/shift";

let allShifts: ShiftPunch[] = [];
let activeFilter: ShiftFilter = "ALL";

async function loadAndRender(): Promise<void> {
  try {
    clearError();
    allShifts = await fetchShifts();
    renderDashboard(allShifts, activeFilter);
  } catch (err) {
    showError(err instanceof Error ? err.message : "Failed to load shifts");
  }
}

async function runAction(fn: () => Promise<unknown>): Promise<void> {
  try {
    clearError();
    await fn();
    await loadAndRender();
  } catch (err) {
    showError(err instanceof Error ? err.message : "Action failed");
  }
}

function init(): void {
  const storeSub = document.querySelector<HTMLElement>(".sub");
  if (storeSub) {
    storeSub.textContent = `Store ID: ${getStoreId()} • Weekly Timecard & Shift Labor Control`;
  }

  document.querySelector<HTMLFormElement>("#clock-in-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const nameInput = document.querySelector<HTMLInputElement>("#emp-name");
    const rateInput = document.querySelector<HTMLInputElement>("#emp-rate");
    const name = nameInput?.value.trim() || "";
    const rate = Number(rateInput?.value || 0);
    if (!name || rate <= 0) return;

    await runAction(() => clockInEmployee(name, rate));
    if (nameInput) nameInput.value = "";
  });

  document.querySelector<HTMLElement>("#shift-list")?.addEventListener("click", async (e) => {
    const target = e.target as HTMLElement;

    const breakBtn = target.closest<HTMLButtonElement>(".btn-break");
    if (breakBtn?.dataset.id) {
      const isOnBreak = breakBtn.dataset.onBreak === "true";
      const pin = window.prompt(`Enter 4-Digit Manager PIN to ${isOnBreak ? "end" : "start"} break:`);
      if (!pin) return;
      await runAction(() =>
        isOnBreak
          ? endEmployeeBreak(breakBtn.dataset.id!, pin)
          : startEmployeeBreak(breakBtn.dataset.id!, pin)
      );
      return;
    }

    const outBtn = target.closest<HTMLButtonElement>(".btn-clock-out");
    if (outBtn?.dataset.id) {
      await runAction(() => clockOutEmployee(outBtn.dataset.id!));
      return;
    }

    const fixBtn = target.closest<HTMLButtonElement>(".btn-fix");
    if (fixBtn?.dataset.id) {
      const timeStr = window.prompt("Enter corrected clock-out time (YYYY-MM-DDTHH:MM, e.g., 2026-12-13T17:30):");
      if (!timeStr) return;
      const parsed = new Date(timeStr);
      if (Number.isNaN(parsed.getTime())) {
        showError("Invalid date/time format. Use YYYY-MM-DDTHH:MM");
        return;
      }
      const note = window.prompt("Reason for missed punch adjustment:") || "Manager correction";
      const pin = window.prompt("Enter 4-Digit Manager PIN:");
      if (!pin) return;

      await runAction(() => fixMissedPunch(fixBtn.dataset.id!, parsed.toISOString(), note, pin));
    }
  });

  document.querySelector("#shift-filter-group")?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(".filter-btn");
    if (!btn?.dataset.filter) return;
    activeFilter = btn.dataset.filter as ShiftFilter;
    document.querySelectorAll<HTMLButtonElement>(".filter-btn").forEach((b) => {
      b.style.background = b === btn ? "#3b82f6" : "#1e293b";
    });
    renderDashboard(allShifts, activeFilter);
  });

  document.querySelector("#shift-sales-input")?.addEventListener("input", () => updateLaborAnalytics(allShifts, activeFilter));
  document.querySelector("#target-labor-input")?.addEventListener("input", () => updateLaborAnalytics(allShifts, activeFilter));

  const refreshBtn = document.querySelector<HTMLButtonElement>("#refresh-btn");
  refreshBtn?.addEventListener("click", async () => {
    refreshBtn.disabled = true;
    refreshBtn.textContent = "Refreshing...";
    await loadAndRender();
    refreshBtn.textContent = "✓ Updated";
    setTimeout(() => {
      refreshBtn.textContent = "Refresh Data";
      refreshBtn.disabled = false;
    }, 1500);
  });

  document.querySelector("#export-btn")?.addEventListener("click", () => exportPayrollCsv(allShifts));

  loadAndRender();
}

init();

