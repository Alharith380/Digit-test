import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Attendance } from '../db/entities';
import { RangeQuery } from './attendance.dto';

function today(now = new Date()) {
  return now.toISOString().slice(0, 10);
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
    return qb.orderBy('a.clockIn', 'DESC').getMany();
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
    return this.records.find({ where: { workDate: date }, order: { employeeId: 'ASC', clockIn: 'ASC' } });
  }
}
