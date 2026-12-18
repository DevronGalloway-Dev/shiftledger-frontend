import { getStoreId } from "../api/shiftApi";
import type { ShiftPunch } from "../types/shift";

function toDateStr(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function getSalesForDate(storeId: string, dateStr: string): number {
  try {
    const raw = JSON.parse(localStorage.getItem(`shiftledger_hourly_sales_${storeId}_${dateStr}`) || "{}");
    return Object.values(raw).reduce((sum: number, v) => sum + Number(v || 0), 0);
  } catch {
    return 0;
  }
}

function calculateShiftLabor(s: ShiftPunch, nowMs: number): { dollars: number; hours: number } {
  if (s.clockOut) {
    return {
      dollars: Number(s.grossPay || 0),
      hours: Number(s.totalHours || 0),
    };
  }
  const endMs = s.breakStart ? new Date(s.breakStart).getTime() : nowMs;
  const grossMins = Math.max(0, (endMs - new Date(s.clockIn).getTime()) / 60000);
  const netHours = Math.max(0, (grossMins - Number(s.totalBreakMinutes || 0)) / 60);
  return {
    dollars: netHours * Number(s.hourlyRate || 0),
    hours: netHours,
  };
}

export function renderPeriodRollup(shifts: ShiftPunch[]): void {
  const tbody = document.querySelector<HTMLElement>("#rollup-summary-body");
  if (!tbody) return;

  const storeId = getStoreId();
  const targetPct = Number(document.querySelector<HTMLInputElement>("#target-labor-input")?.value || 22);
  const now = new Date();
  const nowMs = now.getTime();

  // 1. Today boundaries
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);

  // 2. Week boundaries (Sunday 00:00 -> Saturday 23:59)
  const weekStart = new Date(todayStart);
  weekStart.setDate(todayStart.getDate() - todayStart.getDay());

  // 3. Month boundaries (1st of month -> today)
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);

  const periods = [
    { label: "Today", start: todayStart },
    { label: "This Week", start: weekStart },
    { label: "This Month", start: monthStart },
  ];

  tbody.innerHTML = periods
    .map((p) => {
      // Sum all saved hourly sales from p.start through today
      let sales = 0;
      const cursor = new Date(p.start);
      while (cursor <= todayStart) {
        sales += getSalesForDate(storeId, toDateStr(cursor));
        cursor.setDate(cursor.getDate() + 1);
      }

      // Sum all shift labor from p.start onward
      let laborDollars = 0;
      let laborHours = 0;
      for (const s of shifts) {
        const inDate = new Date(s.clockIn);
        if (inDate >= p.start) {
          const { dollars, hours } = calculateShiftLabor(s, nowMs);
          laborDollars += dollars;
          laborHours += hours;
        }
      }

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
          <td style="padding:0.5rem 0.4rem; font-weight:700; color:#f8fafc;">${p.label}</td>
          <td style="padding:0.5rem 0.4rem; color:#34d399; font-weight:600;">$${sales.toFixed(2)}</td>
          <td style="padding:0.5rem 0.4rem; font-weight:600;">$${laborDollars.toFixed(2)}</td>
          <td style="padding:0.5rem 0.4rem; color:#cbd5e1;">${laborHours.toFixed(1)}h</td>
          <td style="padding:0.5rem 0.4rem; font-weight:700; color:${pctColor};">${pctText}</td>
          <td style="padding:0.5rem 0.4rem; color:#cbd5e1;">${splhText}</td>
        </tr>
      `;
    })
    .join("");
}
