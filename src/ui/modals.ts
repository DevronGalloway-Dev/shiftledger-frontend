import { fixMissedPunch, registerNewStore } from "../api/shiftApi";
import type { ShiftPunch } from "../types/shift";
import { clearError, showError } from "./dashboardUI";

let activeFixShiftId: string | null = null;

function toLocalDatetimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function openFixModal(shift: ShiftPunch): void {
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

export function initModals(onReload: () => Promise<void>): void {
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

    try {
      clearError();
      await fixMissedPunch(targetId, parsed.toISOString(), noteVal, pinVal);
      await onReload();
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to fix punch");
    }
  });

  const adminModal = document.querySelector<HTMLDialogElement>("#admin-onboard-modal");
  if (new URLSearchParams(window.location.search).get("admin") === "1") {
    adminModal?.showModal();
  }

  document.querySelector("#admin-close-btn")?.addEventListener("click", () => adminModal?.close());

  document.querySelector<HTMLFormElement>("#admin-onboard-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const adminSecret = document.querySelector<HTMLInputElement>("#admin-secret-input")?.value.trim() || "";
    const plan = document.querySelector<HTMLSelectElement>("#admin-plan-select")?.value || "BIZ";
    const rawName = document.querySelector<HTMLInputElement>("#admin-name-input")?.value.trim() || "";
    const tenantId = (document.querySelector<HTMLInputElement>("#admin-slug-input")?.value.trim() || "")
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, "");
    const accessKey = document.querySelector<HTMLInputElement>("#admin-key-input")?.value.trim() || "";
    const managerPin = document.querySelector<HTMLInputElement>("#admin-pin-input")?.value.trim() || "";
    const resultBox = document.querySelector<HTMLElement>("#admin-result-box");

    const businessName = plan === "MGR" ? `${rawName} (Manager Pro)` : rawName;

    try {
      clearError();
      await registerNewStore({ adminSecret, tenantId, businessName, accessKey, managerPin });
      const liveUrl = `${window.location.origin}/?store=${tenantId}&key=${encodeURIComponent(accessKey)}`;
      if (resultBox) {
        resultBox.style.display = "block";
        resultBox.innerHTML = `<strong>Ready!</strong> Copy &amp; text this link:<br><a href="${liveUrl}" style="color:#6ee7b7;font-weight:700;">${liveUrl}</a>`;
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : "Failed to register account");
    }
  });
}
