import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Attendance, AttendanceCorrection } from '../db/entities';
import { CorrectionInput, RangeQuery } from './attendance.dto';

function today(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function withCorrections(records: Attendance[]) {
  return records.map(record => ({
    ...record,
    corrections: (record.corrections ?? []).slice().sort((a, b) => a.id - b.id),
  }));
}

@Injectable()
export class AttendanceService {
  constructor(@InjectRepository(Attendance) private readonly records: Repository<Attendance>) {}

  async clockIn(employeeId: number) {
    const open = await this.records.findOne({ where: { employeeId, clockOut: IsNull() } });
    if (open) throw new ConflictException('Already clocked in');
    const clockIn = new Date();
    return this.records.save({ employeeId, clockIn, workDate: today(clockIn), clockOut: null });
  }

  async clockOut(employeeId: number) {
    const record = await this.records.findOne({
      where: { employeeId, clockOut: IsNull() },
      order: { clockIn: 'DESC', id: 'DESC' },
    });
    if (!record) throw new NotFoundException('No open attendance record');
    record.clockOut = new Date();
    return this.records.save(record);
  }

  mine(employeeId: number, { from, to }: RangeQuery) {
    if (from && to && from > to) throw new BadRequestException('Invalid date range');
    const qb = this.records.createQueryBuilder('a').where('a.employeeId = :employeeId', { employeeId });
    if (from) qb.andWhere('a.workDate >= :from', { from });
    if (to) qb.andWhere('a.workDate <= :to', { to });
    return qb.leftJoinAndSelect('a.corrections', 'c')
      .orderBy('a.clockIn', 'DESC').addOrderBy('c.id', 'ASC').getMany()
      .then(rows => withCorrections(rows));
  }

  async correct(adminId: number, id: number, dto: CorrectionInput) {
    const newClockOut = new Date(dto.clockOut);
    return this.records.manager.transaction(async manager => {
      const record = await manager.findOne(Attendance, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!record) throw new NotFoundException('Attendance record unavailable');
      if (newClockOut.getTime() < record.clockIn.getTime()) {
        throw new BadRequestException('Clock out cannot be before clock in');
      }
      if (newClockOut.getTime() > Date.now()) {
        throw new BadRequestException('Clock out cannot be in the future');
      }
      if (record.clockOut && record.clockOut.getTime() === newClockOut.getTime()) {
        throw new BadRequestException('Clock out is unchanged');
      }
      const overlap = await manager.createQueryBuilder(Attendance, 'other')
        .where('other.employeeId = :employeeId', { employeeId: record.employeeId })
        .andWhere('other.id != :id', { id })
        .andWhere('other.clockIn < :newClockOut', { newClockOut })
        .andWhere('(other.clockOut IS NULL OR other.clockOut > :clockIn)', { clockIn: record.clockIn })
        .getOne();
      if (overlap) throw new ConflictException('Clock out overlaps another attendance record');
      const oldClockOut = record.clockOut;
      record.clockOut = newClockOut;
      await manager.save(record);
      await manager.save(manager.create(AttendanceCorrection, {
        attendanceId: record.id,
        oldClockOut,
        newClockOut,
        reason: dto.reason,
        correctedBy: adminId,
        correctedAt: new Date(),
      }));
      const updated = await manager.findOne(Attendance, { where: { id }, relations: { corrections: true } });
      return withCorrections([updated!])[0];
    });
  }

  async summary(employeeId: number, month: string) {
    const rows = await this.records.createQueryBuilder('a')
      .where('a.employeeId = :employeeId', { employeeId })
      .andWhere("a.workDate >= CAST(:start AS date) AND a.workDate < CAST(:start AS date) + interval '1 month'",
        { start: month + '-01' }).getMany();
    const daysWorked = new Set(rows.map(row => row.workDate)).size;
    const dayHours = new Map<string, number>();
    for (const row of rows) {
      if (!row.clockOut) continue;
      const hours = (row.clockOut.getTime() - row.clockIn.getTime()) / 3600000;
      dayHours.set(row.workDate, (dayHours.get(row.workDate) ?? 0) + hours);
    }
    let totalHours = 0;
    let overtimeHours = 0;
    for (const hours of dayHours.values()) {
      totalHours += hours;
      overtimeHours += Math.max(0, hours - 8);
    }
    return { month, daysWorked, totalHours, overtimeHours };
  }

  team(date = today()) {
    return this.records.createQueryBuilder('a')
      .leftJoinAndSelect('a.corrections', 'c')
      .where('a.workDate = :date', { date })
      .orderBy('a.employeeId', 'ASC').addOrderBy('a.clockIn', 'ASC').addOrderBy('c.id', 'ASC')
      .getMany()
      .then(rows => withCorrections(rows));
  }
}
