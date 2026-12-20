import { getDeviceId, getStoreId, getStoreKey } from "../api/shiftApi";
import type { ShiftPunch } from "../types/shift";

export interface CrewMember {
  name: string;
  rate: number;
}

function rosterStorageKey(): string {
  return `shiftledger_crew_roster_${getStoreId()}`;
}

function pushRosterToCloud(roster: CrewMember[]): void {
  fetch("/api/workspace/roster", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Tenant-Id": getStoreId(),
      "X-Store-Key": getStoreKey(),
      "X-Device-Id": getDeviceId(),
    },
    body: JSON.stringify({ rosterJson: JSON.stringify(roster) }),
  }).catch(() => {});
}

export function loadCrewRoster(): CrewMember[] {
  try {
    return JSON.parse(localStorage.getItem(rosterStorageKey()) || "[]");
  } catch {
    return [];
  }
}

export function saveCrewMember(name: string, rate: number): void {
  const cleanName = name.trim();
  if (!cleanName || rate <= 0) return;

  const roster = loadCrewRoster();
  const existingIdx = roster.findIndex((m) => m.name.toLowerCase() === cleanName.toLowerCase());
  if (existingIdx !== -1) {
    roster[existingIdx] = { name: cleanName, rate };
  } else {
    roster.push({ name: cleanName, rate });
  }
  roster.sort((a, b) => a.name.localeCompare(b.name));
  localStorage.setItem(rosterStorageKey(), JSON.stringify(roster));
  pushRosterToCloud(roster);
}

export function removeCrewMember(name: string): void {
  const updated = loadCrewRoster().filter((m) => m.name.toLowerCase() !== name.toLowerCase());
  localStorage.setItem(rosterStorageKey(), JSON.stringify(updated));
  pushRosterToCloud(updated);
}

export function renderCrewRoster(
  activeShifts: ShiftPunch[],
  onQuickClockIn: (name: string, rate: number) => Promise<void>
): void {
  const container = document.querySelector<HTMLElement>("#crew-roster-list");
  if (!container) return;

  const roster = loadCrewRoster();
  if (roster.length === 0) {
    container.innerHTML = `<span class="sub" style="font-size:0.78rem;">Type a name &amp; rate above and tap <strong>+ Save to Roster</strong> (or Clock In) to build your 1-tap crew list.</span>`;
    return;
  }

  const openNames = new Set(
    activeShifts.filter((s) => !s.clockOut).map((s) => s.employeeName.trim().toLowerCase())
  );

  container.innerHTML = roster
    .map((m) => {
      const isWorking = openNames.has(m.name.toLowerCase());
      return `
        <div style="display:inline-flex;align-items:center;border-radius:8px;overflow:hidden;border:1px solid ${isWorking ? "#065f46" : "#3b82f6"};background:${isWorking ? "#064e3b" : "#1e293b"};">
          <button
            type="button"
            class="btn-roster-clockin"
            data-name="${m.name.replace(/"/g, "&quot;")}"
            data-rate="${m.rate}"
            ${isWorking ? "disabled" : ""}
            style="padding:0.4rem 0.65rem;font-size:0.8rem;font-weight:700;background:transparent;color:${isWorking ? "#6ee7b7" : "#f8fafc"};border:none;cursor:${isWorking ? "default" : "pointer"};"
          >
            ${isWorking ? "✓ " : "+ "}${m.name} ($${Number(m.rate).toFixed(2)})
          </button>
          <button
            type="button"
            class="btn-roster-remove"
            data-name="${m.name.replace(/"/g, "&quot;")}"
            title="Remove ${m.name} from saved roster"
            style="padding:0.4rem 0.5rem;font-size:0.75rem;background:rgba(0,0,0,0.25);color:#94a3b8;border:none;border-left:1px solid rgba(255,255,255,0.1);cursor:pointer;"
          >
            ×
          </button>
        </div>
      `;
    })
    .join("");

  container.querySelectorAll<HTMLButtonElement>(".btn-roster-clockin").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const name = btn.dataset.name || "";
      const rate = Number(btn.dataset.rate || 0);
      if (!name || rate <= 0) return;
      btn.disabled = true;
      btn.textContent = "Clocking in...";
      await onQuickClockIn(name, rate);
    });
  });

  container.querySelectorAll<HTMLButtonElement>(".btn-roster-remove").forEach((btn) => {
    btn.addEventListener("click", () => {
      const name = btn.dataset.name || "";
      if (!name) return;
      removeCrewMember(name);
      renderCrewRoster(activeShifts, onQuickClockIn);
    });
  });
}
