import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

export const base = process.env.API_URL ?? 'http://127.0.0.1:3000';

export async function request(method, path, status, token, body) {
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

export async function login(email, password = process.env.DEMO_PASSWORD) {
  if (!password) throw new Error('Set DEMO_PASSWORD to the seeded demo password');
  const result = await request('POST', '/auth/login', 200, null, { email, password });
  return result.accessToken;
}

export async function registerAndLogin(prefix = 'smoke') {
  const email = prefix + '-' + randomUUID() + '@teamboard.test';
  const password = randomUUID();
  const user = await request('POST', '/auth/register', 201, null, { email, password });
  const login = await request('POST', '/auth/login', 200, null, { email, password });
  return { id: user.id, email, password, token: login.accessToken };
}
