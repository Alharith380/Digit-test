import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { db } from './config';

async function main() {
  const source = await new DataSource({ ...db, migrationsRun: false }).initialize();
  try {
    if (process.argv[2] === 'revert') await source.undoLastMigration();
    else await source.runMigrations();
  } finally {
    await source.destroy();
  }
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
