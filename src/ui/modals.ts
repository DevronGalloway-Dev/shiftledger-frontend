import {
  checkStripeSessionStatus,
  createStripeCheckout,
  fixMissedPunch,
  registerNewStore,
} from "../api/shiftApi";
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
  const params = new URLSearchParams(window.location.search);

  // 1. Fix Missed Punch Modal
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

  // 2. Manual Admin Onboarding (?admin=1)
  const adminModal = document.querySelector<HTMLDialogElement>("#admin-onboard-modal");
  if (params.get("admin") === "1") {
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
        resultBox.style.background = "#064e3b";
        resultBox.style.borderColor = "#10b981";
        resultBox.style.color = "#ecfdf5";
        resultBox.innerHTML = `<strong>Ready!</strong> Copy &amp; text this link:<br><a href="${liveUrl}" style="color:#6ee7b7;font-weight:700;">${liveUrl}</a>`;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to register account";
      if (resultBox) {
        resultBox.style.display = "block";
        resultBox.style.background = "#7f1d1d";
        resultBox.style.borderColor = "#ef4444";
        resultBox.style.color = "#fecaca";
        resultBox.textContent = msg;
      }
      showError(msg);
    }
  });

  // 3. Self-Serve Nationwide Checkout (?signup=1 or new visitor with no saved store)
  const signupModal = document.querySelector<HTMLDialogElement>("#signup-modal");
  const hasSavedStore = Boolean(localStorage.getItem("shiftledger_store_key")) || Boolean(params.get("store"));
  const isWelcome = params.get("welcome") === "1" && Boolean(params.get("session_id"));

  if (!isWelcome && params.get("admin") !== "1" && (params.get("signup") === "1" || !hasSavedStore)) {
    signupModal?.showModal();
  }

  document.querySelector<HTMLFormElement>("#signup-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const displayName = document.querySelector<HTMLInputElement>("#signup-name-input")?.value.trim() || "";
    const email = document.querySelector<HTMLInputElement>("#signup-email-input")?.value.trim() || "";
    const managerPin = document.querySelector<HTMLInputElement>("#signup-pin-input")?.value.trim() || "";
    const statusBox = document.querySelector<HTMLElement>("#signup-status-box");
    const submitBtn = document.querySelector<HTMLButtonElement>("#signup-submit-btn");

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = "Redirecting to Secure Checkout...";
    }

    try {
      const { checkoutUrl } = await createStripeCheckout({ displayName, email, managerPin });
      window.location.href = checkoutUrl;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not start checkout";
      if (statusBox) {
        statusBox.style.display = "block";
        statusBox.textContent = msg;
      }
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Start 7-Day Free Trial →";
      }
    }
  });

  // 4. Post-Checkout Automatic Account Claim (?welcome=1&session_id=...)
  if (isWelcome) {
    const sessionId = params.get("session_id")!;
    showError("Activating your ShiftLedger workspace...");
    let attempts = 0;
    const timer = setInterval(async () => {
      attempts += 1;
      try {
        const res = await checkStripeSessionStatus(sessionId);
        if (res.status === "READY" && res.tenantId && res.accessKey) {
          clearInterval(timer);
          window.location.href = `${window.location.origin}/?store=${res.tenantId}&key=${encodeURIComponent(res.accessKey)}`;
        } else if (attempts >= 15) {
          clearInterval(timer);
          showError("Payment received! Refresh this page in a few seconds to load your workspace.");
        }
      } catch {
        if (attempts >= 15) clearInterval(timer);
      }
    }, 1500);
  }
}
