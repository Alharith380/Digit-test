import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTaskDescription1735500000001 implements MigrationInterface {
  name = 'AddTaskDescription1735500000001';

  async up(queryRunner: QueryRunner) {
    await queryRunner.query(`ALTER TABLE "task" ADD COLUMN IF NOT EXISTS "description" text NOT NULL DEFAULT ''`);
  }

  async down(queryRunner: QueryRunner) {
    await queryRunner.query(`ALTER TABLE "task" DROP COLUMN IF EXISTS "description"`);
  }
}
