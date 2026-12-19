import type { ShiftPunch } from "../types/shift";
import {
  calcAvgServiceTime,
  loadHourlySales,
  loadHourlySvc,
  saveHourlySale,
  saveHourlySvc,
} from "./hourlyStorage";
import { renderPeriodRollup } from "./periodRollup";

function formatHourLabel(hour: number): string {
  const suffix = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:00 ${suffix}`;
}

function extractCompletedBreakWindows(s: ShiftPunch): Array<{ start: number; end: number }> {
  const windows: Array<{ start: number; end: number }> = [];
  if (!s.auditNote) return windows;
  const regex = /\[([0-9T:.\-+Z]+)\|[^\]]*?([0-9T:.\-+Z]+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(s.auditNote)) !== null) {
    const start = new Date(match[1]).getTime();
    const end = new Date(match[2]).getTime();
    if (!Number.isNaN(start) && !Number.isNaN(end) && end > start) {
      windows.push({ start, end });
    }
  }
  return windows;
}

export function renderHourlyBreakdown(shifts: ShiftPunch[], selectedDateStr: string): void {
  const tbody = document.querySelector<HTMLElement>("#hourly-breakdown-body");
  if (!tbody) return;

  const [year, month, day] = selectedDateStr.split("-").map(Number);
  if (!year || !month || !day) return;

  const targetPct = Number(document.querySelector<HTMLInputElement>("#target-labor-input")?.value || 22);
  const targetSvc = Number(document.querySelector<HTMLInputElement>("#target-svc-input")?.value || 60);
  const savedSales = loadHourlySales(selectedDateStr);
  const savedSvc = loadHourlySvc(selectedDateStr);
  const nowMs = Date.now();

  let totalLaborDollars = 0;
  let totalLaborHours = 0;
  let totalSales = 0;

  const rowsHtml = Array.from({ length: 24 }, (_, hour) => {
    const slotStartMs = new Date(year, month - 1, day, hour, 0, 0, 0).getTime();
    const effectiveEndMs = Math.min(slotStartMs + 3600000, nowMs);

    let laborDollars = 0;
    let laborHours = 0;
    let staffCount = 0;

    if (slotStartMs <= nowMs) {
      for (const s of shifts) {
        const inMs = new Date(s.clockIn).getTime();
        const outMs = s.clockOut ? new Date(s.clockOut).getTime() : nowMs;
        const overlapStart = Math.max(inMs, slotStartMs);
        const overlapEnd = Math.min(outMs, effectiveEndMs);

        if (overlapEnd > overlapStart) {
          let workedMs = overlapEnd - overlapStart;
          const breakWindows = extractCompletedBreakWindows(s);
          let accountedBreakMs = 0;

          for (const bw of breakWindows) {
            const bStart = Math.max(bw.start, overlapStart);
            const bEnd = Math.min(bw.end, overlapEnd);
            if (bEnd > bStart) {
              workedMs = Math.max(0, workedMs - (bEnd - bStart));
              accountedBreakMs += bw.end - bw.start;
            }
          }

          if (s.breakStart) {
            const bStart = Math.max(new Date(s.breakStart).getTime(), overlapStart);
            const bEnd = Math.min(nowMs, overlapEnd);
            if (bEnd > bStart) workedMs = Math.max(0, workedMs - (bEnd - bStart));
          }

          const totalStoredBreakMs = Number(s.totalBreakMinutes || 0) * 60000;
          if (breakWindows.length === 0 && totalStoredBreakMs > accountedBreakMs && outMs > inMs) {
            const shareOfShift = (overlapEnd - overlapStart) / (outMs - inMs);
            workedMs = Math.max(0, workedMs - totalStoredBreakMs * shareOfShift);
          }

          if (workedMs > 60000) {
            const hrs = workedMs / 3600000;
            staffCount += 1;
            laborHours += hrs;
            laborDollars += hrs * Number(s.hourlyRate || 0);
          }
        }
      }
    }

    const sales = Number(savedSales[hour] || 0);
    const svcSec = Number(savedSvc[hour] || 0);
    totalLaborDollars += laborDollars;
    totalLaborHours += laborHours;
    totalSales += sales;

    const svcColor = svcSec > 0 ? (svcSec <= targetSvc ? "#34d399" : "#f87171") : "#f8fafc";
    const pctText = sales > 0 ? `${((laborDollars / sales) * 100).toFixed(1)}%` : "—";
    const pctColor = sales > 0 ? ((laborDollars / sales) * 100 <= targetPct ? "#34d399" : "#f87171") : "#94a3b8";
    const splhText = sales > 0 && laborHours > 0 ? `$${(sales / laborHours).toFixed(0)}/hr` : "—";

    return `<tr style="border-bottom:1px solid #1e293b;">
      <td style="padding:0.45rem 0.4rem;font-weight:600;white-space:nowrap;">${formatHourLabel(hour)}</td>
      <td style="padding:0.45rem 0.4rem;">${staffCount}</td>
      <td style="padding:0.45rem 0.4rem;font-weight:600;">$${laborDollars.toFixed(2)}</td>
      <td style="padding:0.45rem 0.4rem;"><input type="number" step="0.01" class="hourly-sales-cell" data-hour="${hour}" value="${sales > 0 ? sales : ""}" placeholder="0" style="width:74px;padding:0.35rem 0.45rem;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#f8fafc;font-size:0.85rem;" /></td>
      <td style="padding:0.45rem 0.4rem;"><input type="number" min="0" class="hourly-svc-cell" data-hour="${hour}" value="${svcSec > 0 ? svcSec : ""}" placeholder="sec" style="width:62px;padding:0.35rem 0.45rem;border-radius:6px;border:1px solid #334155;background:#0f172a;color:${svcColor};font-weight:700;font-size:0.85rem;" /></td>
      <td style="padding:0.45rem 0.4rem;font-weight:700;color:${pctColor};">${pctText}</td>
      <td style="padding:0.45rem 0.4rem;color:#cbd5e1;">${splhText}</td>
    </tr>`;
  }).join("");

  const avgSvc = calcAvgServiceTime(savedSvc);
  const avgSvcText = avgSvc > 0 ? `Avg ${avgSvc.toFixed(0)}s` : "—";
  const avgSvcColor = avgSvc > 0 ? (avgSvc <= targetSvc ? "#34d399" : "#f87171") : "#94a3b8";
  const totalPctText = totalSales > 0 ? `${((totalLaborDollars / totalSales) * 100).toFixed(1)}%` : "—";
  const totalPctColor = totalSales > 0 ? ((totalLaborDollars / totalSales) * 100 <= targetPct ? "#34d399" : "#f87171") : "#94a3b8";
  const totalSplhText = totalSales > 0 && totalLaborHours > 0 ? `$${(totalSales / totalLaborHours).toFixed(0)}/hr` : "—";

  tbody.innerHTML = rowsHtml + `<tr id="hourly-daily-total-row" style="background:#0f172a;border-top:2px solid #3b82f6;font-weight:700;">
    <td style="padding:0.65rem 0.4rem;color:#93c5fd;">TOTAL</td>
    <td style="padding:0.65rem 0.4rem;color:#cbd5e1;">${totalLaborHours.toFixed(1)}h</td>
    <td style="padding:0.65rem 0.4rem;color:#f8fafc;">$${totalLaborDollars.toFixed(2)}</td>
    <td id="hourly-total-sales-cell" style="padding:0.65rem 0.4rem;color:#34d399;">$${totalSales.toFixed(2)}</td>
    <td id="hourly-total-svc-cell" style="padding:0.65rem 0.4rem;color:${avgSvcColor};white-space:nowrap;">${avgSvcText}</td>
    <td id="hourly-total-pct-cell" style="padding:0.65rem 0.4rem;color:${totalPctColor};">${totalPctText}</td>
    <td id="hourly-total-splh-cell" style="padding:0.65rem 0.4rem;color:#cbd5e1;">${totalSplhText}</td>
  </tr>`;

  tbody.querySelectorAll<HTMLInputElement>(".hourly-sales-cell").forEach((input) => {
    input.addEventListener("input", () => {
      const hr = Number(input.dataset.hour);
      const val = Number(input.value || 0);
      saveHourlySale(selectedDateStr, hr, val);
      renderPeriodRollup(shifts);

      const newTotalSales = Object.values(loadHourlySales(selectedDateStr)).reduce((sum, v) => sum + Number(v || 0), 0);
      const row = input.closest("tr");
      const rowLabor = Number(row?.children[2]?.textContent?.replace("$", "") || 0);
      const pctCell = row?.children[5] as HTMLElement | undefined;
      if (pctCell) {
        pctCell.textContent = val > 0 ? `${((rowLabor / val) * 100).toFixed(1)}%` : "—";
        pctCell.style.color = val > 0 ? ((rowLabor / val) * 100 <= targetPct ? "#34d399" : "#f87171") : "#94a3b8";
      }

      const totalSalesCell = document.querySelector<HTMLElement>("#hourly-total-sales-cell");
      const totalPctCell = document.querySelector<HTMLElement>("#hourly-total-pct-cell");
      const totalSplhCell = document.querySelector<HTMLElement>("#hourly-total-splh-cell");
      if (totalSalesCell) totalSalesCell.textContent = `$${newTotalSales.toFixed(2)}`;
      if (totalPctCell) {
        totalPctCell.textContent = newTotalSales > 0 ? `${((totalLaborDollars / newTotalSales) * 100).toFixed(1)}%` : "—";
        totalPctCell.style.color = newTotalSales > 0 ? ((totalLaborDollars / newTotalSales) * 100 <= targetPct ? "#34d399" : "#f87171") : "#94a3b8";
      }
      if (totalSplhCell) {
        totalSplhCell.textContent = newTotalSales > 0 && totalLaborHours > 0 ? `$${(newTotalSales / totalLaborHours).toFixed(0)}/hr` : "—";
      }
    });
  });

  tbody.querySelectorAll<HTMLInputElement>(".hourly-svc-cell").forEach((input) => {
    input.addEventListener("input", () => {
      const hr = Number(input.dataset.hour);
      const sec = Number(input.value || 0);
      saveHourlySvc(selectedDateStr, hr, sec);
 renderPeriodRollup(shifts);
      input.style.color = sec > 0 ? (sec <= targetSvc ? "#34d399" : "#f87171") : "#f8fafc";

      const newAvg = calcAvgServiceTime(loadHourlySvc(selectedDateStr));
      const totalSvcCell = document.querySelector<HTMLElement>("#hourly-total-svc-cell");
      if (totalSvcCell) {
        totalSvcCell.textContent = newAvg > 0 ? `Avg ${newAvg.toFixed(0)}s` : "—";
        totalSvcCell.style.color = newAvg > 0 ? (newAvg <= targetSvc ? "#34d399" : "#f87171") : "#94a3b8";
      }
    });
  });
}
