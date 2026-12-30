import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import 'dotenv/config';
import pg from 'pg';
import { login, registerAndLogin, request } from './helpers.mjs';

const databaseUrl = process.env.DATABASE_URL ?? 'postgres://teamboard:teamboard@localhost:5432/teamboard';

async function deleteUser(email) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('DELETE FROM "user" WHERE email = $1', [email]);
  } finally {
    await client.end();
  }
}

test('login limits repeated failed attempts per account but not other accounts', async () => {
  const user = await registerAndLogin('login-limit');
  try {
    for (let attempt = 0; attempt < 5; attempt++) {
      await request('POST', '/auth/login', 401, null, {
        email: user.email, password: 'WrongPassword1!',
      });
    }
    await request('POST', '/auth/login', 429, null, {
      email: user.email, password: user.password,
    });
    assert.ok(await login('admin@teamboard.test'));
  } finally {
    await deleteUser(user.email);
  }
});

test('registration limits repeated attempts for the same email', async () => {
  const email = 'register-limit-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  try {
    await request('POST', '/auth/register', 201, null, { email, password });
    for (let attempt = 0; attempt < 4; attempt++) {
      await request('POST', '/auth/register', 409, null, { email, password });
    }
    await request('POST', '/auth/register', 429, null, { email, password });
  } finally {
    await deleteUser(email);
  }
});
