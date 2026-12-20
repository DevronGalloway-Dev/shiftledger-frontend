import { getDeviceId, getStoreId, getStoreKey } from "../api/shiftApi";
import type { ShiftPunch } from "../types/shift";
import { renderCrewRoster } from "./crewRoster";
import { renderHourlyBreakdown } from "./hourlyLabor";
import { renderPeriodRollup } from "./periodRollup";

export function hydrateWorkspaceFromCloud(
  allShifts: ShiftPunch[],
  monthStartStr: string,
  getSelectedDate: () => string,
  onQuickClockIn: (name: string, rate: number) => Promise<void>
): void {
  const headers = {
    "X-Tenant-Id": getStoreId(),
    "X-Store-Key": getStoreKey(),
    "X-Device-Id": getDeviceId(),
  };

  fetch(`/api/workspace/svc?since=${encodeURIComponent(monthStartStr)}`, { headers })
    .then((r) => (r.ok ? r.json() : null))
    .then((byDate) => {
      if (!byDate) return;
      const sid = getStoreId();
      for (const [dStr, hMap] of Object.entries(byDate)) {
        localStorage.setItem(`shiftledger_hourly_svc_${sid}_${dStr}`, JSON.stringify(hMap));
      }
      renderHourlyBreakdown(allShifts, getSelectedDate());
      renderPeriodRollup(allShifts);
    })
    .catch(() => {});

  fetch("/api/workspace/roster", { headers })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data || !data.rosterJson) return;
      localStorage.setItem(`shiftledger_crew_roster_${getStoreId()}`, data.rosterJson);
      renderCrewRoster(allShifts, onQuickClockIn);
    })
    .catch(() => {});
}
