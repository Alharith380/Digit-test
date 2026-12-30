import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import 'dotenv/config';
import pg from 'pg';

const base = process.env.API_URL ?? 'http://127.0.0.1:3000';
const databaseUrl = process.env.DATABASE_URL ?? 'postgres://teamboard:teamboard@localhost:5432/teamboard';

async function request(method, path, status, token, body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(token && { authorization: 'Bearer ' + token }),
      ...(body && { 'content-type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
  });
  const result = await response.text();
  assert.equal(response.status, status, method + ' ' + path + ' ' + result);
  return result ? JSON.parse(result) : undefined;
}

async function registerAndLogin() {
  const email = 'guard-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  const user = await request('POST', '/auth/register', 201, null, { email, password });
  const login = await request('POST', '/auth/login', 200, null, { email, password });
  return { id: user.id, email, password, token: login.accessToken };
}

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
  const user = await registerAndLogin();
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
  const user = await registerAndLogin();
  await withDb(client => client.query('DELETE FROM "user" WHERE id = $1', [user.id]));
  await request('GET', '/projects', 401, user.token);
  await request('GET', '/auth/me', 401, user.token);
});

test('auth me returns the current database role for the session token', async () => {
  const user = await registerAndLogin();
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
