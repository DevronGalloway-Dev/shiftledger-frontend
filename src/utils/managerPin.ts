// frontend/src/utils/managerPin.ts

const PIN_STORAGE_KEY = "shiftledger_manager_pin_v1";

export function hasManagerPin(): boolean {
  return /^\d{4}$/.test(localStorage.getItem(PIN_STORAGE_KEY) || "");
}

export function setManagerPin(newPin: string): boolean {
  const cleaned = newPin.trim();
  if (!/^\d{4}$/.test(cleaned)) {
    return false;
  }
  localStorage.setItem(PIN_STORAGE_KEY, cleaned);
  return true;
}

export function verifyManagerPin(enteredPin: string): boolean {
  const saved = localStorage.getItem(PIN_STORAGE_KEY);
  if (!saved) return false;
  return enteredPin.trim() === saved;
}

// Guardrail wrapper for sensitive manager actions (missed punch fix, edit, delete)
export function requireManagerPin(actionLabel: string): boolean {
  if (!hasManagerPin()) {
    const setup = window.prompt(
      "No Manager PIN set yet. Create a 4-digit Manager PIN (e.g., 1234):"
    );
    if (!setup || !setManagerPin(setup)) {
      alert("Invalid PIN. Please enter exactly 4 digits.");
      return false;
    }
    alert("4-Digit Manager PIN saved!");
  }

  const entered = window.prompt(
    `🔒 Manager Authorization Required\nEnter 4-digit Manager PIN to ${actionLabel}:`
  );
  if (!entered || !verifyManagerPin(entered)) {
    alert("❌ Incorrect Manager PIN. Action blocked.");
    return false;
  }
  return true;
}

