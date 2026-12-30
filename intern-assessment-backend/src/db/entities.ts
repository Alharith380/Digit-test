import { Column, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn } from 'typeorm';

@Entity()
export class User {
  @PrimaryGeneratedColumn() id: number;
  @Column({ unique: true }) email: string;
  @Column({ select: false }) passwordHash: string;
  @Column({ default: 'employee' }) role: string;
}

@Entity()
export class Project {
  @PrimaryGeneratedColumn() id: number;
  @Column() name: string;
  @Index() @Column() ownerId: number;
  @ManyToOne(() => User, { nullable: false }) owner: User;
  @Column({ type: 'timestamptz', nullable: true }) archivedAt: Date | null;
}

@Entity()
export class Task {
  @PrimaryGeneratedColumn() id: number;
  @Index() @Column() projectId: number;
  @ManyToOne(() => Project, { nullable: false, onDelete: 'CASCADE' }) project: Project;
  @Column() title: string;
  @Column({ type: 'text', default: '' }) description: string;

  // Board workflow: todo -> in_progress -> done.
  @Column({ default: 'todo' }) status: string;
  @Column({ default: 'normal' }) priority: string;
  @Column({ type: 'integer', nullable: true }) assigneeId: number | null;
  @ManyToOne(() => User, { nullable: true }) assignee: User | null;
  @Column({ type: 'double precision', nullable: true, default: 0 }) estimatedHours: number | null;
}

@Entity()
@Index(['employeeId', 'clockIn'])
export class Attendance {
  @PrimaryGeneratedColumn() id: number;
  @Column() employeeId: number;
  @ManyToOne(() => User, { nullable: false }) employee: User;
  @Column({ type: 'date' }) workDate: string;
  @Column({ type: 'timestamptz' }) clockIn: Date;
  @Column({ type: 'timestamptz', nullable: true }) clockOut: Date | null;
  @OneToMany(() => AttendanceCorrection, correction => correction.attendance)
  corrections: AttendanceCorrection[];
}

@Entity('attendance_corrections')
export class AttendanceCorrection {
  @PrimaryGeneratedColumn() id: number;
  @Index() @Column() attendanceId: number;
  @ManyToOne(() => Attendance, attendance => attendance.corrections, { nullable: false, onDelete: 'CASCADE' })
  attendance: Attendance;
  @Column({ type: 'timestamptz', nullable: true }) oldClockOut: Date | null;
  @Column({ type: 'timestamptz' }) newClockOut: Date;
  @Column({ length: 1000 }) reason: string;
  @Column() correctedBy: number;
  @ManyToOne(() => User, { nullable: false })
  @JoinColumn({ name: 'correctedBy' })
  correctedByUser: User;
  @Column({ type: 'timestamptz' }) correctedAt: Date;
}

@Entity()
export class TimeEntry {
  @PrimaryGeneratedColumn() id: number;
  @Index() @Column() taskId: number;
  @ManyToOne(() => Task, { nullable: false, onDelete: 'CASCADE' }) task: Task;
  @Column() employeeId: number;
  @ManyToOne(() => User, { nullable: false }) employee: User;
  @Column({ type: 'timestamptz' }) startedAt: Date;
  @Column({ type: 'timestamptz' }) endedAt: Date;
  @Column({ type: 'double precision' }) hours: number;
  @Column({ default: '' }) note: string;
  @Column({ type: 'timestamptz', nullable: true }) deletedAt: Date | null;

  // Approved is the column default so existing rows stay approved when the status is added.
  @Column({ default: 'approved' }) status: string;
  @Column({ type: 'integer', nullable: true }) reviewedBy: number | null;
  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewedBy' })
  reviewedByUser: User | null;
  @Column({ type: 'timestamptz', nullable: true }) reviewedAt: Date | null;
  @Column({ type: 'varchar', length: 1000, nullable: true }) reviewNote: string | null;
}
