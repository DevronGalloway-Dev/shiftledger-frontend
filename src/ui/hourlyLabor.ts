import { getStoreId, saveCloudHourlySale } from "../api/shiftApi";
const syncTimers: Record<string, number> = {};
import { renderPeriodRollup } from "./periodRollup";
import type { ShiftPunch } from "../types/shift";

function salesStorageKey(dateStr: string): string {
  return `shiftledger_hourly_sales_${getStoreId()}_${dateStr}`;
}

function loadHourlySales(dateStr: string): Record<number, number> {
  try {
    return JSON.parse(localStorage.getItem(salesStorageKey(dateStr)) || "{}");
  } catch {
    return {};
  }
}

function saveHourlySale(dateStr: string, hour: number, amount: number): void {
  const current = loadHourlySales(dateStr);
  if (amount > 0) {
    current[hour] = amount;
  } else {
    delete current[hour];
  }
  localStorage.setItem(salesStorageKey(dateStr), JSON.stringify(current));
 const timerKey = `${dateStr}_${hour}`;
 window.clearTimeout(syncTimers[timerKey]);
 syncTimers[timerKey] = window.setTimeout(() => {
 saveCloudHourlySale(dateStr, hour, amount).catch(() => {});
 }, 400);
}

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
  const savedSales = loadHourlySales(selectedDateStr);
  const nowMs = Date.now();

  let dailyTotalLaborDollars = 0;
  let dailyTotalLaborHours = 0;
  let dailyTotalSales = 0;

  const hours: number[] = [];
  for (let h = 0; h <= 23; h++) {
    hours.push(h);
  }

  const rowsHtml = hours
    .map((hour) => {
      const slotStartMs = new Date(year, month - 1, day, hour, 0, 0, 0).getTime();
      const slotEndMs = slotStartMs + 3600000;
      const effectiveEndMs = Math.min(slotEndMs, nowMs);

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
              if (bEnd > bStart) {
                workedMs = Math.max(0, workedMs - (bEnd - bStart));
              }
            }

            const totalStoredBreakMs = Number(s.totalBreakMinutes || 0) * 60000;
            if (breakWindows.length === 0 && totalStoredBreakMs > accountedBreakMs && outMs > inMs) {
              const shiftGrossMs = outMs - inMs;
              const shareOfShift = (overlapEnd - overlapStart) / shiftGrossMs;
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
      dailyTotalLaborDollars += laborDollars;
      dailyTotalLaborHours += laborHours;
      dailyTotalSales += sales;

      const pctText = sales > 0 ? `${((laborDollars / sales) * 100).toFixed(1)}%` : "—";
      const pctColor =
        sales > 0
          ? (laborDollars / sales) * 100 <= targetPct
            ? "#34d399"
            : "#f87171"
          : "#94a3b8";
      const splhText = sales > 0 && laborHours > 0 ? `$${(sales / laborHours).toFixed(0)}/hr` : "—";

      return `
        <tr style="border-bottom:1px solid #1e293b;">
          <td style="padding:0.45rem 0.4rem; font-weight:600; white-space:nowrap;">${formatHourLabel(hour)}</td>
          <td style="padding:0.45rem 0.4rem;">${staffCount}</td>
          <td style="padding:0.45rem 0.4rem; font-weight:600;">$${laborDollars.toFixed(2)}</td>
          <td style="padding:0.45rem 0.4rem;">
            <input
              type="number"
              step="0.01"
              class="hourly-sales-cell"
              data-hour="${hour}"
              value="${sales > 0 ? sales : ""}"
              placeholder="0"
              style="width:76px; padding:0.35rem 0.45rem; border-radius:6px; border:1px solid #334155; background:#0f172a; color:#f8fafc; font-size:0.85rem;"
            />
          </td>
          <td style="padding:0.45rem 0.4rem; font-weight:700; color:${pctColor};">${pctText}</td>
          <td style="padding:0.45rem 0.4rem; color:#cbd5e1;">${splhText}</td>
        </tr>
      `;
    })
    .join("");

  const totalPctText =
    dailyTotalSales > 0 ? `${((dailyTotalLaborDollars / dailyTotalSales) * 100).toFixed(1)}%` : "—";
  const totalPctColor =
    dailyTotalSales > 0
      ? (dailyTotalLaborDollars / dailyTotalSales) * 100 <= targetPct
        ? "#34d399"
        : "#f87171"
      : "#94a3b8";
  const totalSplhText =
    dailyTotalSales > 0 && dailyTotalLaborHours > 0
      ? `$${(dailyTotalSales / dailyTotalLaborHours).toFixed(0)}/hr`
      : "—";

  const totalRowHtml = `
    <tr id="hourly-daily-total-row" style="background:#0f172a; border-top:2px solid #3b82f6; font-weight:700;">
      <td style="padding:0.65rem 0.4rem; color:#93c5fd;">TOTAL</td>
      <td style="padding:0.65rem 0.4rem; color:#cbd5e1;">${dailyTotalLaborHours.toFixed(1)}h</td>
      <td style="padding:0.65rem 0.4rem; color:#f8fafc;">$${dailyTotalLaborDollars.toFixed(2)}</td>
      <td id="hourly-total-sales-cell" style="padding:0.65rem 0.4rem; color:#34d399;">$${dailyTotalSales.toFixed(2)}</td>
      <td id="hourly-total-pct-cell" style="padding:0.65rem 0.4rem; color:${totalPctColor};">${totalPctText}</td>
      <td id="hourly-total-splh-cell" style="padding:0.65rem 0.4rem; color:#cbd5e1;">${totalSplhText}</td>
    </tr>
  `;

  tbody.innerHTML = rowsHtml + totalRowHtml;

  tbody.querySelectorAll<HTMLInputElement>(".hourly-sales-cell").forEach((input) => {
    input.addEventListener("input", () => {
      const hr = Number(input.dataset.hour);
      const val = Number(input.value || 0);
      saveHourlySale(selectedDateStr, hr, val);
 renderPeriodRollup(shifts);

      const updatedSales = loadHourlySales(selectedDateStr);
      const newTotalSales = Object.values(updatedSales).reduce((sum, v) => sum + Number(v || 0), 0);

      const row = input.closest("tr");
      const laborCellText = row?.children[2]?.textContent?.replace("$", "") || "0";
      const rowLabor = Number(laborCellText);
      const pctCell = row?.children[4] as HTMLElement | undefined;
      if (pctCell) {
        if (val > 0) {
          const pct = (rowLabor / val) * 100;
          pctCell.textContent = `${pct.toFixed(1)}%`;
          pctCell.style.color = pct <= targetPct ? "#34d399" : "#f87171";
        } else {
          pctCell.textContent = "—";
          pctCell.style.color = "#94a3b8";
        }
      }

      const totalSalesCell = document.querySelector<HTMLElement>("#hourly-total-sales-cell");
      const totalPctCell = document.querySelector<HTMLElement>("#hourly-total-pct-cell");
      const totalSplhCell = document.querySelector<HTMLElement>("#hourly-total-splh-cell");

      if (totalSalesCell) totalSalesCell.textContent = `$${newTotalSales.toFixed(2)}`;
      if (totalPctCell) {
        if (newTotalSales > 0) {
          const totalPct = (dailyTotalLaborDollars / newTotalSales) * 100;
          totalPctCell.textContent = `${totalPct.toFixed(1)}%`;
          totalPctCell.style.color = totalPct <= targetPct ? "#34d399" : "#f87171";
        } else {
          totalPctCell.textContent = "—";
          totalPctCell.style.color = "#94a3b8";
        }
      }
      if (totalSplhCell) {
        totalSplhCell.textContent =
          newTotalSales > 0 && dailyTotalLaborHours > 0
            ? `$${(newTotalSales / dailyTotalLaborHours).toFixed(0)}/hr`
            : "—";
      }
    });
  });
}
