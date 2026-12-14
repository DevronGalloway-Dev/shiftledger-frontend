import {
  fetchShifts,
  fetchStoreInfo,
  verifyStoreManagerPin,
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
  getArchiveCutoff,
  getFilteredShifts,
  renderDashboard,
  setArchiveCutoff,
  showError,
  updateLaborAnalytics,
  type ShiftFilter,
} from "./ui/dashboardUI";
import { renderHourlyBreakdown } from "./ui/hourlyLabor";
import type { ShiftPunch } from "./types/shift";

let allShifts: ShiftPunch[] = [];
let activeFilter: ShiftFilter = "ALL";
let showArchived = false;
let activeFixShiftId: string | null = null;

function toLocalDatetimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function getTodayDateString(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function getSelectedHourlyDate(): string {
  const picker = document.querySelector<HTMLInputElement>("#hourly-date-picker");
  return picker?.value || getTodayDateString();
}

async function loadAndRender(): Promise<void> {
  try {
    clearError();
    allShifts = await fetchShifts();
    renderDashboard(allShifts, activeFilter, showArchived);
    renderHourlyBreakdown(allShifts, getSelectedHourlyDate());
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

function openFixModal(shift: ShiftPunch): void {
  activeFixShiftId = shift.id;
  const modal = document.querySelector<HTMLDialogElement>("#fix-punch-modal");
  const empLabel = document.querySelector<HTMLElement>("#fix-punch-employee");
  const timeInput = document.querySelector<HTMLInputElement>("#fix-clock-out-input");
  const noteInput = document.querySelector<HTMLInputElement>("#fix-note-input");
  const pinInput = document.querySelector<HTMLInputElement>("#fix-pin-input");

  if (empLabel) empLabel.textContent = `Employee: ${shift.employeeName}`;
  if (timeInput) {
    const defaultDate = shift.clockOut ? new Date(shift.clockOut) : new Date();
    timeInput.value = toLocalDatetimeInputValue(defaultDate);
  }
  if (noteInput) noteInput.value = "";
  if (pinInput) pinInput.value = "";

  modal?.showModal();
}

function init(): void {
  const storeSub = document.querySelector<HTMLElement>(".sub");
  if (storeSub) {
    storeSub.textContent = `Store ID: ${getStoreId()} • Weekly Timecard & Shift Labor Control`;
  }

  fetchStoreInfo()
    .then((info) => {
      if (storeSub) {
        storeSub.textContent = `${info.businessName} (${info.tenantId}) • Weekly Timecard & Shift Labor Control`;
      }
    })
    .catch(() => {
      // Unauthorized store key errors are surfaced by loadAndRender()
    });

  const hourlyDatePicker = document.querySelector<HTMLInputElement>("#hourly-date-picker");
  if (hourlyDatePicker) {
    hourlyDatePicker.value = getTodayDateString();
    hourlyDatePicker.addEventListener("change", () => {
      renderHourlyBreakdown(allShifts, getSelectedHourlyDate());
    });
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
      const pin = window.prompt(`Enter this store's 4-Digit Manager PIN to ${isOnBreak ? "end" : "start"} break:`);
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
      const shift = allShifts.find((s) => s.id === fixBtn.dataset.id);
      if (shift) openFixModal(shift);
    }
  });

  const fixModal = document.querySelector<HTMLDialogElement>("#fix-punch-modal");
  document.querySelector("#fix-cancel-btn")?.addEventListener("click", () => {
    activeFixShiftId = null;
    fixModal?.close();
  });

  document.querySelector<HTMLFormElement>("#fix-punch-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!activeFixShiftId) return;

    const timeVal = document.querySelector<HTMLInputElement>("#fix-clock-out-input")?.value || "";
    const noteVal = document.querySelector<HTMLInputElement>("#fix-note-input")?.value.trim() || "Manager correction";
    const pinVal = document.querySelector<HTMLInputElement>("#fix-pin-input")?.value.trim() || "";

    const parsed = new Date(timeVal);
    if (!timeVal || Number.isNaN(parsed.getTime()) || !pinVal) return;

    const targetId = activeFixShiftId;
    activeFixShiftId = null;
    fixModal?.close();

    await runAction(() => fixMissedPunch(targetId, parsed.toISOString(), noteVal, pinVal));
  });

  document.querySelector("#shift-filter-group")?.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>(".filter-btn");
    if (!btn?.dataset.filter) return;
    activeFilter = btn.dataset.filter as ShiftFilter;
    document.querySelectorAll<HTMLButtonElement>(".filter-btn").forEach((b) => {
      b.style.background = b === btn ? "#3b82f6" : "#1e293b";
    });
    renderDashboard(allShifts, activeFilter, showArchived);
  });

  document.querySelector("#shift-sales-input")?.addEventListener("input", () => {
    updateLaborAnalytics(allShifts, activeFilter, showArchived);
  });
  document.querySelector("#target-labor-input")?.addEventListener("input", () => {
    updateLaborAnalytics(allShifts, activeFilter, showArchived);
    renderHourlyBreakdown(allShifts, getSelectedHourlyDate());
  });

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

  document.querySelector("#export-csv-btn")?.addEventListener("click", () => {
    const exportList = getFilteredShifts(allShifts, activeFilter, true);
    exportPayrollCsv(exportList);
  });

  const clearViewBtn = document.querySelector<HTMLButtonElement>("#clear-view-btn");
  const toggleArchiveBtn = document.querySelector<HTMLButtonElement>("#toggle-archive-btn");

  const syncArchiveUi = () => {
    const hasCutoff = getArchiveCutoff() > 0;
    if (toggleArchiveBtn) {
      toggleArchiveBtn.style.display = hasCutoff ? "inline-block" : "none";
      toggleArchiveBtn.textContent = showArchived ? "Hide Archived" : "Show Archived";
    }
  };

  clearViewBtn?.addEventListener("click", async () => {
    const pin = window.prompt("Enter this store's 4-Digit Manager PIN to archive completed shifts:");
    if (!pin) return;
    try {
      clearError();
      await verifyStoreManagerPin(pin);
      setArchiveCutoff(Date.now());
      showArchived = false;
      syncArchiveUi();
      renderDashboard(allShifts, activeFilter, showArchived);
    } catch (err) {
      showError(err instanceof Error ? err.message : "Invalid Manager PIN");
    }
  });

  toggleArchiveBtn?.addEventListener("click", () => {
    showArchived = !showArchived;
    syncArchiveUi();
    renderDashboard(allShifts, activeFilter, showArchived);
  });

  syncArchiveUi();
  loadAndRender();
}

init();

