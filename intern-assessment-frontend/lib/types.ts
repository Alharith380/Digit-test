export interface Project {
  id: number;
  name: string;
  taskCount: number;
  archivedAt: string | null;
}
export interface TaskInput {
  title: string;
  status: string;
  priority: string;
  estimatedHours: number | null;
}
export interface Task extends TaskInput {
  id: number;
  projectId: number;
  assigneeId: number | null;
}
export interface Page<T> {
  items: T[];
  total: number;
}
export interface Entry {
  id: number;
  employeeId: number;
  startedAt: string;
  endedAt: string;
  note: string;
}
export interface Summary {
  estimatedHours: number | null;
  totalLoggedHours: number;
  remainingHours: number | null;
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
