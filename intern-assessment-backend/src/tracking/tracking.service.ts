import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { BoardService } from '../board/board.service';
import { Task, TimeEntry } from '../db/entities';
import { EntryInput, EntryPatch } from './tracking.dto';

const MS_PER_HOUR = 3_600_000;
type ReviewStatus = 'approved' | 'rejected';

export function duration(start: Date, end: Date) {
  const elapsed = end.getTime() - start.getTime();
  if (!Number.isFinite(elapsed) || elapsed < 0) throw new BadRequestException('Invalid time interval');
  return elapsed / MS_PER_HOUR;
}

@Injectable()
export class TrackingService {
  constructor(
    @InjectRepository(TimeEntry) private readonly entries: Repository<TimeEntry>,
    @InjectRepository(Task) private readonly tasks: Repository<Task>,
    private readonly board: BoardService,
  ) {}

  private async accessibleTask(userId: number, id: number) {
    const task = await this.tasks.createQueryBuilder('t')
      .innerJoinAndSelect('t.project', 'p')
      .where('t.id = :id', { id })
      .andWhere(qb => {
        const membership = qb.subQuery().select('1').from(Task, 'other')
          .where('other.projectId = t.projectId AND other.assigneeId = :userId').getQuery();
        return `(p.ownerId = :userId OR EXISTS ${membership})`;
      }, { userId }).getOne();
    if (!task) throw new NotFoundException('Task unavailable');
    return task;
  }

  async add(employeeId: number, taskId: number, dto: EntryInput) {
    const task = await this.accessibleTask(employeeId, taskId);
    if (task.project.archivedAt) throw new ConflictException('Project is archived');
    const startedAt = new Date(dto.startedAt);
    const endedAt = new Date(dto.endedAt);
    const byOwner = task.project.ownerId === employeeId;
    const now = new Date();
    return this.entries.save({ employeeId, taskId, startedAt, endedAt, hours: duration(startedAt, endedAt),
      note: dto.note ?? '', deletedAt: null, status: byOwner ? 'approved' : 'pending',
      reviewedBy: byOwner ? employeeId : null, reviewedAt: byOwner ? now : null, reviewNote: null });
  }

  async list(userId: number, taskId: number) {
    await this.accessibleTask(userId, taskId);
    return this.entries.find({ where: { taskId, deletedAt: IsNull() }, order: { startedAt: 'DESC', id: 'DESC' } });
  }

  async edit(employeeId: number, id: number, dto: EntryPatch) {
    return this.entries.manager.transaction(async manager => {
      const entry = await manager.findOne(TimeEntry, { where: { id, employeeId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' } });
      if (!entry) throw new NotFoundException('Entry unavailable');
      const task = await manager.findOne(Task, { where: { id: entry.taskId }, relations: { project: true } });
      if (task?.project?.archivedAt) throw new ConflictException('Project is archived');
      if (entry.status === 'approved') throw new ConflictException('Approved entries are locked');
      if (dto.startedAt) entry.startedAt = new Date(dto.startedAt);
      if (dto.endedAt) entry.endedAt = new Date(dto.endedAt);
      if (dto.note !== undefined) entry.note = dto.note;
      entry.hours = duration(entry.startedAt, entry.endedAt);
      entry.status = 'pending';
      entry.reviewedBy = null;
      entry.reviewedAt = null;
      entry.reviewNote = null;
      return manager.save(entry);
    });
  }

  async remove(employeeId: number, id: number) {
    await this.entries.manager.transaction(async manager => {
      const entry = await manager.findOne(TimeEntry, { where: { id, employeeId, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' } });
      if (!entry) throw new NotFoundException('Entry unavailable');
      const task = await manager.findOne(Task, { where: { id: entry.taskId }, relations: { project: true } });
      if (task?.project?.archivedAt) throw new ConflictException('Project is archived');
      if (entry.status === 'approved') throw new ConflictException('Approved entries are locked');
      entry.deletedAt = new Date();
      await manager.save(entry);
    });
  }

  async review(ownerId: number, id: number, status: ReviewStatus, note?: string) {
    const reviewNote = note?.trim() || null;
    if (status === 'rejected' && !reviewNote) throw new BadRequestException('Rejection reason is required');
    return this.entries.manager.transaction(async manager => {
      const entry = await manager.findOne(TimeEntry, { where: { id, deletedAt: IsNull() },
        lock: { mode: 'pessimistic_write' } });
      if (!entry) throw new NotFoundException('Entry unavailable');
      const task = await manager.findOne(Task, { where: { id: entry.taskId }, relations: { project: true } });
      if (!task || task.project.ownerId !== ownerId) throw new NotFoundException('Entry unavailable');
      if (task.project.archivedAt) throw new ConflictException('Project is archived');
      entry.status = status;
      entry.reviewedBy = ownerId;
      entry.reviewedAt = new Date();
      entry.reviewNote = reviewNote;
      return manager.save(entry);
    });
  }

  async taskSummary(userId: number, taskId: number) {
    const task = await this.accessibleTask(userId, taskId);
    const totals = await this.entries.createQueryBuilder('e')
      .select("COALESCE(SUM(CASE WHEN e.status = 'approved' THEN e.hours ELSE 0 END), 0)", 'hours')
      .addSelect("COALESCE(SUM(CASE WHEN e.status = 'approved' THEN 1 ELSE 0 END), 0)", 'count')
      .addSelect("COALESCE(SUM(CASE WHEN e.status = 'pending' THEN e.hours ELSE 0 END), 0)", 'pendingHours')
      .addSelect("COALESCE(SUM(CASE WHEN e.status = 'pending' THEN 1 ELSE 0 END), 0)", 'pendingCount')
      .where('e.taskId = :taskId', { taskId })
      .andWhere('e.deletedAt IS NULL').getRawOne();
    const totalLoggedHours = Number(totals.hours);
    return { taskId, estimatedHours: task.estimatedHours, totalLoggedHours,
      remainingHours: task.estimatedHours === null ? null : task.estimatedHours - totalLoggedHours,
      entryCount: Number(totals.count), pendingHours: Number(totals.pendingHours),
      pendingCount: Number(totals.pendingCount) };
  }

  async projectSummary(userId: number, projectId: number) {
    await this.board.project(userId, projectId);
    const rows = await this.entries.createQueryBuilder('e')
      .innerJoin('e.task', 't')
      .select('e.employeeId', 'employeeId')
      .addSelect("to_char(e.startedAt, 'YYYY-MM-DD')", 'date')
      .addSelect("SUM(CASE WHEN e.status = 'approved' THEN e.hours ELSE 0 END)", 'hours')
      .addSelect("SUM(CASE WHEN e.status = 'approved' THEN 1 ELSE 0 END)", 'approvedCount')
      .addSelect("SUM(CASE WHEN e.status = 'pending' THEN e.hours ELSE 0 END)", 'pendingHours')
      .where('t.projectId = :projectId', { projectId })
      .andWhere('e.deletedAt IS NULL')
      .groupBy('e.employeeId').addGroupBy("to_char(e.startedAt, 'YYYY-MM-DD')")
      .orderBy('date', 'ASC').getRawMany();
    const employees = new Map<number | null, number>();
    const days = new Map<string, number>();
    let totalLoggedHours = 0;
    let pendingHours = 0;
    for (const row of rows) {
      pendingHours += Number(row.pendingHours);
      if (!Number(row.approvedCount)) continue;
      const hours = Number(row.hours);
      employees.set(row.employeeId, (employees.get(row.employeeId) ?? 0) + hours);
      days.set(row.date, (days.get(row.date) ?? 0) + hours);
      totalLoggedHours += hours;
    }
    return { projectId, totalLoggedHours, pendingHours,
      perEmployee: Array.from(employees, ([employeeId, hours]) => ({ employeeId, hours })),
      perDay: Array.from(days, ([date, hours]) => ({ date, hours })) };
  }
}
