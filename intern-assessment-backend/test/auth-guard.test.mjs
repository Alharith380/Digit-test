import assert from 'node:assert/strict';
import test from 'node:test';
import 'dotenv/config';
import pg from 'pg';
import { registerAndLogin, request } from './helpers.mjs';

const databaseUrl = process.env.DATABASE_URL ?? 'postgres://teamboard:teamboard@localhost:5432/teamboard';

async function withDb(run) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

test('auth guard follows role promotion and demotion from the database', async () => {
  const user = await registerAndLogin('guard');
  try {
    const teamPath = '/attendance/team?date=2025-01-01';
    await request('GET', teamPath, 403, user.token);
    await withDb(client => client.query('UPDATE "user" SET role = $1 WHERE id = $2', ['admin', user.id]));
    await request('GET', teamPath, 200, user.token);
    const adminLogin = await request('POST', '/auth/login', 200, null, {
      email: user.email, password: user.password,
    });
    await withDb(client => client.query('UPDATE "user" SET role = $1 WHERE id = $2', ['employee', user.id]));
    await request('GET', teamPath, 403, adminLogin.accessToken);
  } finally {
    await withDb(client => client.query('DELETE FROM "user" WHERE id = $1', [user.id]));
  }
});

test('auth guard rejects tokens of deleted users', async () => {
  const user = await registerAndLogin('guard');
  await withDb(client => client.query('DELETE FROM "user" WHERE id = $1', [user.id]));
  await request('GET', '/projects', 401, user.token);
  await request('GET', '/auth/me', 401, user.token);
});

test('user directory requires authentication and never exposes password hashes', async () => {
  const user = await registerAndLogin('directory');
  try {
    await request('GET', '/users', 401);
    const users = await request('GET', '/users', 200, user.token);
    const current = users.find(entry => entry.id === user.id);
    assert.deepEqual(current, { id: user.id, email: user.email, role: 'employee' });
    assert.ok(users.every(entry => Object.keys(entry).sort().join(',') === 'email,id,role'));
  } finally {
    await withDb(client => client.query('DELETE FROM "user" WHERE id = $1', [user.id]));
  }
});

test('auth me returns the current database role for the session token', async () => {
  const user = await registerAndLogin('guard');
  try {
    const current = await request('GET', '/auth/me', 200, user.token);
    assert.deepEqual(current, { id: user.id, email: user.email, role: 'employee' });
    await withDb(client => client.query('UPDATE "user" SET role = $1 WHERE id = $2', ['admin', user.id]));
    const promoted = await request('GET', '/auth/me', 200, user.token);
    assert.deepEqual(promoted, { id: user.id, email: user.email, role: 'admin' });
    await request('GET', '/auth/me', 401);
  } finally {
    await withDb(client => client.query('DELETE FROM "user" WHERE id = $1', [user.id]));
  }
});
