import { MigrationInterface, QueryRunner } from 'typeorm';

// Idempotent baseline so both fresh databases and databases created by the old
// TypeORM synchronize setting converge on the same schema without data loss.
export class BaselineSchema1735500000000 implements MigrationInterface {
  name = 'BaselineSchema1735500000000';

  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "user" (
        "id" SERIAL NOT NULL,
        "email" character varying NOT NULL,
        "passwordHash" character varying NOT NULL,
        "role" character varying NOT NULL DEFAULT 'employee',
        CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY ("id")
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "UQ_e12875dfb3b1d92d7d7c5377e22" ON "user" ("email");

      CREATE TABLE IF NOT EXISTS "project" (
        "id" SERIAL NOT NULL,
        "name" character varying NOT NULL,
        "ownerId" integer NOT NULL,
        "archivedAt" timestamp with time zone,
        CONSTRAINT "PK_4d68b1358bb5b766d3e78f32f57" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "IDX_9884b2ee80eb70b7db4f12e8ae" ON "project" ("ownerId");

      CREATE TABLE IF NOT EXISTS "task" (
        "id" SERIAL NOT NULL,
        "projectId" integer NOT NULL,
        "title" character varying NOT NULL,
        "status" character varying NOT NULL DEFAULT 'todo',
        "priority" character varying NOT NULL DEFAULT 'normal',
        "assigneeId" integer,
        "estimatedHours" double precision DEFAULT 0,
        CONSTRAINT "PK_fb213f79ee45060ba925ecd576e" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "IDX_3797a20ef5553ae87af126bc2f" ON "task" ("projectId");

      CREATE TABLE IF NOT EXISTS "attendance" (
        "id" SERIAL NOT NULL,
        "employeeId" integer NOT NULL,
        "workDate" date NOT NULL,
        "clockIn" timestamp with time zone NOT NULL,
        "clockOut" timestamp with time zone,
        CONSTRAINT "PK_ee0ffe42c1f1a01e72b725c0cb2" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "IDX_75cb805e29316682ac06f11dd9" ON "attendance" ("employeeId", "clockIn");

      CREATE TABLE IF NOT EXISTS "attendance_corrections" (
        "id" SERIAL NOT NULL,
        "attendanceId" integer NOT NULL,
        "oldClockOut" timestamp with time zone,
        "newClockOut" timestamp with time zone NOT NULL,
        "reason" character varying(1000) NOT NULL,
        "correctedBy" integer NOT NULL,
        "correctedAt" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_4774e9510f6e31573910183527d" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "IDX_08ec9e14b59c58adc1c6cf76a1" ON "attendance_corrections" ("attendanceId");

      CREATE TABLE IF NOT EXISTS "time_entry" (
        "id" SERIAL NOT NULL,
        "taskId" integer NOT NULL,
        "employeeId" integer NOT NULL,
        "startedAt" timestamp with time zone NOT NULL,
        "endedAt" timestamp with time zone NOT NULL,
        "hours" double precision NOT NULL,
        "note" character varying NOT NULL DEFAULT '',
        "deletedAt" timestamp with time zone,
        "status" character varying NOT NULL DEFAULT 'approved',
        "reviewedBy" integer,
        "reviewedAt" timestamp with time zone,
        "reviewNote" character varying(1000),
        CONSTRAINT "PK_8bc1870af1779c749f9026ec508" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "IDX_71f8e40daa17b22aec1d131469" ON "time_entry" ("taskId");
    `);

    const foreignKeys = [
      ['FK_9884b2ee80eb70b7db4f12e8aed', '"project"', '"ownerId"', '"user"(id)', 'NO ACTION'],
      ['FK_3797a20ef5553ae87af126bc2fe', '"task"', '"projectId"', 'project(id)', 'CASCADE'],
      ['FK_7384988f7eeb777e44802a0baca', '"task"', '"assigneeId"', '"user"(id)', 'NO ACTION'],
      ['FK_07731c02b0333dc9b2678f98213', '"attendance"', '"employeeId"', '"user"(id)', 'NO ACTION'],
      ['FK_2a95fd8b25b534d24d2dc7d5e2a', '"time_entry"', '"reviewedBy"', '"user"(id)', 'SET NULL'],
      ['FK_637dfbf7edacac04385484ce746', '"time_entry"', '"employeeId"', '"user"(id)', 'NO ACTION'],
      ['FK_71f8e40daa17b22aec1d131469d', '"time_entry"', '"taskId"', 'task(id)', 'CASCADE'],
      ['FK_08ec9e14b59c58adc1c6cf76a19', '"attendance_corrections"', '"attendanceId"', 'attendance(id)', 'CASCADE'],
      ['FK_d0e3cf27dd49d70ca63064eee26', '"attendance_corrections"', '"correctedBy"', '"user"(id)', 'NO ACTION'],
    ] as const;
    for (const [name, table, column, target, onDelete] of foreignKeys) {
      await queryRunner.query(`
        DO $$ BEGIN
          IF NOT EXISTS (SELECT 1 FROM pg_constraint
            WHERE conname = '${name}' AND connamespace = current_schema()::regnamespace) THEN
            ALTER TABLE ${table} ADD CONSTRAINT "${name}"
              FOREIGN KEY (${column}) REFERENCES ${target} ON DELETE ${onDelete} ON UPDATE NO ACTION;
          END IF;
        END $$;
      `);
    }
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`
      DROP TABLE IF EXISTS "attendance_corrections";
      DROP TABLE IF EXISTS "time_entry";
      DROP TABLE IF EXISTS "attendance";
      DROP TABLE IF EXISTS "task";
      DROP TABLE IF EXISTS "project";
      DROP TABLE IF EXISTS "user";
    `);
  }
}
