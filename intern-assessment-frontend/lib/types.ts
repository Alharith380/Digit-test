export interface Project {
  id: number;
  name: string;
  ownerId: number;
  taskCount: number;
  archivedAt: string | null;
}
export interface User {
  id: number;
  email: string;
  role: string;
}
export interface TaskInput {
  title: string;
  description?: string;
  status: string;
  priority: string;
  estimatedHours: number | null;
  assigneeId: number | null;
}
export interface Task extends TaskInput {
  id: number;
  projectId: number;
  description: string;
}
export interface Page<T> {
  items: T[];
  total: number;
}
export type EntryStatus = "pending" | "approved" | "rejected";
export interface Entry {
  id: number;
  taskId: number;
  employeeId: number;
  startedAt: string;
  endedAt: string;
  hours: number;
  note: string;
  status: EntryStatus;
  reviewedBy: number | null;
  reviewedAt: string | null;
  reviewNote: string | null;
}
export interface Summary {
  estimatedHours: number | null;
  totalLoggedHours: number;
  remainingHours: number | null;
  entryCount: number;
  pendingHours: number;
  pendingCount: number;
}
export interface AttendanceCorrection {
  id: number;
  attendanceId: number;
  oldClockOut: string | null;
  newClockOut: string;
  reason: string;
  correctedBy: number;
  correctedAt: string;
}
export interface Attendance {
  id: number;
  employeeId: number;
  workDate: string;
  clockIn: string;
  clockOut: string | null;
  corrections: AttendanceCorrection[];
}
export const hours = (start: string, end: string) => (Date.parse(end) - Date.parse(start)) / 3600000;
export const localDay = (d: Date) => new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
