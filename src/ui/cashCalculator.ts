import { getStoreId } from "../api/shiftApi";

interface CashState {
  counts: Record<string, number>;
  coins: number;
  expected: number;
}

function cashStorageKey(): string {
  return `shiftledger_cash_drawer_${getStoreId()}`;
}

function loadCashState(): CashState {
  try {
    const parsed = JSON.parse(localStorage.getItem(cashStorageKey()) || "{}");
    return {
      counts: parsed.counts || {},
      coins: Number(parsed.coins || 0),
      expected: Number(parsed.expected || 0),
    };
  } catch {
    return { counts: {}, coins: 0, expected: 0 };
  }
}

function saveCashState(state: CashState): void {
  localStorage.setItem(cashStorageKey(), JSON.stringify(state));
}

export function initCashCalculator(): void {
  const denomInputs = document.querySelectorAll<HTMLInputElement>(".cash-denom-input");
  const coinsInput = document.querySelector<HTMLInputElement>("#cash-coins-input");
  const expectedInput = document.querySelector<HTMLInputElement>("#cash-expected-input");
  const clearBtn = document.querySelector<HTMLButtonElement>("#cash-clear-btn");

  const grandTotalEl = document.querySelector<HTMLElement>("#cash-grand-total");
  const keepTotalEl = document.querySelector<HTMLElement>("#cash-keep-total");
  const depositTotalEl = document.querySelector<HTMLElement>("#cash-deposit-total");
  const varianceBox = document.querySelector<HTMLElement>("#cash-variance-box");
  const varianceValEl = document.querySelector<HTMLElement>("#cash-variance-val");

  if (!grandTotalEl || !keepTotalEl || !depositTotalEl) return;

  const state = loadCashState();

  // Restore saved counts into inputs
  denomInputs.forEach((input) => {
    const denom = input.dataset.denom || "";
    const saved = Number(state.counts[denom] || 0);
    if (saved > 0) input.value = String(saved);
  });
  if (coinsInput && state.coins > 0) coinsInput.value = String(state.coins);
  if (expectedInput && state.expected > 0) expectedInput.value = String(state.expected);

  const recalculate = () => {
    let depositDollars = 0; // $10, $20, $50, $100
    let keepBillsDollars = 0; // $1, $5

    denomInputs.forEach((input) => {
      const denom = Number(input.dataset.denom || 0);
      const count = Math.max(0, Math.floor(Number(input.value || 0)));
      state.counts[String(denom)] = count;

      const lineTotal = denom * count;
      if (denom >= 10) {
        depositDollars += lineTotal;
      } else {
        keepBillsDollars += lineTotal;
      }
    });

    const coins = Math.max(0, Number(coinsInput?.value || 0));
    const expected = Math.max(0, Number(expectedInput?.value || 0));
    state.coins = coins;
    state.expected = expected;

    const keepTotal = keepBillsDollars + coins;
    const grandTotal = depositDollars + keepTotal;

    grandTotalEl.textContent = `$${grandTotal.toFixed(2)}`;
    keepTotalEl.textContent = `$${keepTotal.toFixed(2)}`;
    depositTotalEl.textContent = `$${depositDollars.toFixed(2)}`;

    if (varianceBox && varianceValEl) {
      if (expected > 0) {
        varianceBox.style.display = "block";
        const diff = grandTotal - expected;
        const sign = diff > 0 ? "+" : "";
        varianceValEl.textContent = `${sign}$${diff.toFixed(2)}`;
        varianceValEl.style.color = Math.abs(diff) < 0.01 ? "#34d399" : diff > 0 ? "#60a5fa" : "#f87171";
      } else {
        varianceBox.style.display = "none";
      }
    }

    saveCashState(state);
  };

  denomInputs.forEach((input) => input.addEventListener("input", recalculate));
  coinsInput?.addEventListener("input", recalculate);
  expectedInput?.addEventListener("input", recalculate);

  clearBtn?.addEventListener("click", () => {
    denomInputs.forEach((input) => (input.value = ""));
    if (coinsInput) coinsInput.value = "";
    if (expectedInput) expectedInput.value = "";
    localStorage.removeItem(cashStorageKey());
    recalculate();
  });

  recalculate();
}
