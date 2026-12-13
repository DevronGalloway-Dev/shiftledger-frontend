export type ShiftStatus = "OPEN" | "COMPLETED" | "MISSED_PUNCH_FIXED";

export interface ShiftPunch {
  id: string;
  tenantId: string;
  employeeName: string;
  clockIn: string;
  clockOut: string | null;
  breakStart: string | null;
  totalBreakMinutes: number;
  hourlyRate: number;
  regularHours: number;
  overtimeHours: number;
  totalHours: number;
  regularPay: number;
  overtimePay: number;
  grossPay: number;
  status: ShiftStatus;
  auditNote: string | null;
}

