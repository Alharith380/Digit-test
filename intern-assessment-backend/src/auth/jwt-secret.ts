import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// A blank JWT_SECRET used to generate a fresh random key on every boot, which
// invalidated all tokens on restart. Locally we persist a generated key once;
// production must provide an explicit secret through the environment.
export function jwtSecret(): string {
  const configured = process.env.JWT_SECRET?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set in production');
  }
  const file = join(__dirname, '..', '..', '.jwt-secret');
  if (existsSync(file)) {
    const saved = readFileSync(file, 'utf8').trim();
    if (saved) return saved;
  }
  const generated = randomBytes(48).toString('hex');
  writeFileSync(file, generated, { mode: 0o600 });
  return generated;
}
