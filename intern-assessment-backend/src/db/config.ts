import 'reflect-metadata';
import 'dotenv/config';
import { DataSourceOptions } from 'typeorm';
import { Attendance, AttendanceCorrection, Project, Task, TimeEntry, User } from './entities';
import { BaselineSchema1735500000000 } from './migrations/1735500000000-BaselineSchema';
import { AddTaskDescription1735500000001 } from './migrations/1735500000001-AddTaskDescription';

export const db: DataSourceOptions = {
  type: 'postgres',
  url: process.env.DATABASE_URL ?? 'postgres://teamboard:teamboard@localhost:5432/teamboard',
  entities: [User, Project, Task, Attendance, AttendanceCorrection, TimeEntry],
  migrations: [BaselineSchema1735500000000, AddTaskDescription1735500000001],
  synchronize: false,
  migrationsRun: true,
  extra: { options: `-c timezone=${process.env.TZ ?? 'UTC'}` },
};
