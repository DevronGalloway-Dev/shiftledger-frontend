import { getStoreId } from "../api/shiftApi";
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

  // Full 24-hour window: 12:00 AM (0) through 11:00 PM (23), always visible
  const hours: number[] = [];
  for (let h = 0; h <= 23; h++) {
    hours.push(h);
  }

  tbody.innerHTML = hours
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

      const sales = savedSales[hour] || 0;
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

  tbody.querySelectorAll<HTMLInputElement>(".hourly-sales-cell").forEach((input) => {
    input.addEventListener("change", () => {
      const hr = Number(input.dataset.hour);
      const val = Number(input.value || 0);
      saveHourlySale(selectedDateStr, hr, val);
      renderHourlyBreakdown(shifts, selectedDateStr);
    });
  });
}

