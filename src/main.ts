// frontend/src/main.ts — PART 1 OF 2

 // frontend/src/main.ts
import {
  clockInEmployee,
  clockOutEmployee,
  fetchShifts,
  fixMissedPunch,
} from "./api/shiftApi";
import type { ShiftPunch } from "./types/shift";

let shifts: ShiftPunch[] = [];

function showError(msg: string): void {
  const banner = document.querySelector<HTMLDivElement>("#error-banner");
  if (!banner) return;
  banner.textContent = msg;
  banner.style.display = "block";
}

function clearError(): void {
  const banner = document.querySelector<HTMLDivElement>("#error-banner");
  if (banner) banner.style.display = "none";
}

function formatTime(iso: string | null | undefined): string {
  if (!iso) return "Active";
  return new Date(iso).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function loadAndRender(): Promise<void> {
  clearError();
  try {
    shifts = await fetchShifts();
    render();
  } catch (err) {
    showError(
      err instanceof Error
        ? err.message
        : "Could not load shifts from Spring Boot on port 8080."
    );
  }
}

function render(): void {
  const openCount = shifts.filter((s) => s.status === "OPEN").length;
  const closed = shifts.filter((s) => s.status !== "OPEN");

  const totalHours = closed.reduce((sum, s) => sum + Number(s.totalHours || 0), 0);
  const totalOt = closed.reduce((sum, s) => sum + Number(s.overtimeHours || 0), 0);
  const totalPay = closed.reduce((sum, s) => sum + Number(s.grossPay || 0), 0);

  const statOpen = document.querySelector<HTMLElement>("#stat-open");
  const statHours = document.querySelector<HTMLElement>("#stat-hours");
  const statOt = document.querySelector<HTMLElement>("#stat-ot");
  const statPay = document.querySelector<HTMLElement>("#stat-pay");

  if (statOpen) statOpen.textContent = String(openCount);
  if (statHours) statHours.textContent = totalHours.toFixed(2);
  if (statOt) statOt.textContent = totalOt.toFixed(2);
  if (statPay) statPay.textContent = `$${totalPay.toFixed(2)}`;

  const listEl = document.querySelector<HTMLDivElement>("#shift-list");
  if (!listEl) return;

  if (shifts.length === 0) {
    listEl.innerHTML = `<p style="color: var(--muted);">No shifts logged yet.</p>`;
    return;
  }

  listEl.innerHTML = shifts
    .map((s) => {
      const hrs = Number(s.totalHours || 0);
      const pay = Number(s.grossPay || 0);
      const rate = Number(s.hourlyRate || 0);
      const note = (s as ShiftPunch & { auditNote?: string | null }).auditNote || "";

      return `
        <div class="shift-row">
          <div>
            <strong>${s.employeeName}</strong>
            <span class="badge badge-${s.status}" style="margin-left:0.4rem;">${s.status.replace(/_/g, " ")}</span>
            <div style="font-size:0.84rem; color: var(--muted); margin-top:0.25rem;">
              In: ${formatTime(s.clockIn)} • Out: ${formatTime(s.clockOut)}
              ${
                s.status !== "OPEN"
                  ? `• <strong>${hrs.toFixed(2)}h</strong> ($${pay.toFixed(2)} @ $${rate.toFixed(2)}/hr)`
                  : `• Rate: $${rate.toFixed(2)}/hr`
              }
            </div>
            ${
              note
                ? `<div style="font-size:0.8rem; color: var(--amber); margin-top:0.2rem;">${note}</div>`
                : ""
            }
          </div>
          <div>
            ${
              s.status === "OPEN"
                ? `<button type="button" class="btn-out" data-out="${s.id}">Clock Out</button>`
                : ""
            }
            <button type="button" class="btn-fix" data-fix="${s.id}">Fix Punch</button>
          </div>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll<HTMLButtonElement>("[data-out]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = btn.dataset.out;
      if (!id) return;
      clearError();
      try {
        await clockOutEmployee(id);
        await loadAndRender();
      } catch (err) {
        showError(err instanceof Error ? err.message : "Clock-out failed");
      }
    });
  });

  listEl.querySelectorAll<HTMLButtonElement>("[data-fix]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const shift = shifts.find((x) => String(x.id) === btn.dataset.fix);
      if (!shift) return;

      const modal = document.querySelector<HTMLDialogElement>("#fix-modal");
      const idInput = document.querySelector<HTMLInputElement>("#fix-shift-id");
      const subEl = document.querySelector<HTMLElement>("#fix-subtitle");
      const outInput = document.querySelector<HTMLInputElement>("#fix-clock-out");
      const noteInput = document.querySelector<HTMLInputElement>("#fix-note");
      const pinInput = document.querySelector<HTMLInputElement>("#fix-pin");

      if (idInput) idInput.value = String(shift.id);
      if (subEl) {
        subEl.textContent = `${shift.employeeName} — Clocked in ${formatTime(shift.clockIn)}`;
      }
      if (outInput) {
        const now = new Date();
        now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
        outInput.value = now.toISOString().slice(0, 16);
      }
      if (noteInput) noteInput.value = "";
      if (pinInput) pinInput.value = "";

      modal?.showModal();
    });
  });
}

function exportCsv(): void {
  if (shifts.length === 0) return;
  const header = "ID,Employee,Status,ClockIn,ClockOut,TotalHours,OTHours,Rate,GrossPay,AuditNote\n";
  const rows = shifts
    .map((s) => {
      const rawNote = (s as ShiftPunch & { auditNote?: string | null }).auditNote || "";
      const note = `"${rawNote.replace(/"/g, '""')}"`;
      return `${s.id},"${s.employeeName}",${s.status},${s.clockIn},${s.clockOut || ""},${Number(s.totalHours || 0).toFixed(2)},${Number(s.overtimeHours || 0).toFixed(2)},${Number(s.hourlyRate || 0).toFixed(2)},${Number(s.grossPay || 0).toFixed(2)},${note}`;
    })
    .join("\n");

  const blob = new Blob([header + rows], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `shiftledger-graham-store-01-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

function init(): void {
  document
    .querySelector<HTMLFormElement>("#clock-in-form")
    ?.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearError();
      const nameEl = document.querySelector<HTMLInputElement>("#emp-name");
      const rateEl = document.querySelector<HTMLInputElement>("#emp-rate");
      const employeeName = nameEl?.value.trim() || "";
      const hourlyRate = Number(rateEl?.value || 15);
      if (!employeeName) return;

      try {
        await clockInEmployee(employeeName, hourlyRate);
        if (nameEl) nameEl.value = "";
        await loadAndRender();
      } catch (err) {
        showError(err instanceof Error ? err.message : "Clock-in error");
      }
    });

  const modal = document.querySelector<HTMLDialogElement>("#fix-modal");
  document.querySelector<HTMLButtonElement>("#cancel-fix")?.addEventListener("click", () => {
    modal?.close();
  });

  document
    .querySelector<HTMLFormElement>("#fix-form")
    ?.addEventListener("submit", async (e) => {
      e.preventDefault();
      clearError();
      const shiftId = document.querySelector<HTMLInputElement>("#fix-shift-id")?.value;
      const clockOutLocal = document.querySelector<HTMLInputElement>("#fix-clock-out")?.value;
      const managerNote = document.querySelector<HTMLInputElement>("#fix-note")?.value.trim() || "";
      const enteredPin = document.querySelector<HTMLInputElement>("#fix-pin")?.value.trim() || "";

      if (!shiftId || !clockOutLocal || !enteredPin) return;

      try {
        await fixMissedPunch(
          shiftId,
          new Date(clockOutLocal).toISOString(),
          managerNote,
          enteredPin
        );
        modal?.close();
        await loadAndRender();
      } catch (err) {
        modal?.close();
        showError(err instanceof Error ? err.message : "Could not save correction");
      }
    });

  document.querySelector<HTMLButtonElement>("#export-csv-btn")?.addEventListener("click", exportCsv);
  document.querySelector<HTMLButtonElement>("#refresh-btn")?.addEventListener("click", loadAndRender);

  loadAndRender();
}

init();

 