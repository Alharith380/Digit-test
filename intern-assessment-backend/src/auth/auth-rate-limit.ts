import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

const FIFTEEN_MINUTES = 15 * 60_000;
const ONE_HOUR = 60 * 60_000;
const REGISTER_EMAIL_LIMIT = 5;
const REGISTER_IP_LIMIT = 60;
const LOGIN_FAILURE_LIMIT = 5;

type Window = { count: number; resetAt: number };

@Injectable()
export class AuthRateLimiter {
  private readonly windows = new Map<string, Window>();

  private prune(now: number) {
    if (this.windows.size < 1000) return;
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
  }

  private consume(key: string, limit: number, windowMs: number) {
    const now = Date.now();
    this.prune(now);
    const current = this.windows.get(key);
    if (!current || current.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }
    if (current.count >= limit) throw new HttpException('Too many requests. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    current.count++;
  }

  private assertLoginAllowed(key: string) {
    const now = Date.now();
    const current = this.windows.get(key);
    if (current && current.resetAt > now && current.count >= LOGIN_FAILURE_LIMIT) {
      throw new HttpException('Too many requests. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  limitRegistration(email: string, ip: string) {
    this.consume('register:email:' + email, REGISTER_EMAIL_LIMIT, FIFTEEN_MINUTES);
    this.consume('register:ip:' + ip, REGISTER_IP_LIMIT, ONE_HOUR);
  }

  assertLogin(email: string, ip: string) {
    this.assertLoginAllowed('login:' + ip + ':' + email);
  }

  recordLoginFailure(email: string, ip: string) {
    const key = 'login:' + ip + ':' + email;
    const now = Date.now();
    const current = this.windows.get(key);
    if (!current || current.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + FIFTEEN_MINUTES });
    } else {
      current.count++;
    }
  }

  clearLoginFailures(email: string, ip: string) {
    this.windows.delete('login:' + ip + ':' + email);
  }
}
