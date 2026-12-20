import type { ShiftPunch } from "../types/shift";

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

export function calcHourSlotLabor(
  shifts: ShiftPunch[],
  slotStartMs: number,
  nowMs: number
): { laborDollars: number; laborHours: number; staffCount: number } {
  let laborDollars = 0;
  let laborHours = 0;
  let staffCount = 0;

  if (slotStartMs > nowMs) {
    return { laborDollars, laborHours, staffCount };
  }

  const effectiveEndMs = Math.min(slotStartMs + 3600000, nowMs);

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

  return { laborDollars, laborHours, staffCount };
}
