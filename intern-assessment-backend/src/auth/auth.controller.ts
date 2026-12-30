import { Body, ConflictException, Controller, Get, HttpCode, Post, Req, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length } from 'class-validator';
import { compare, hash } from 'bcrypt';
import { QueryFailedError, Repository } from 'typeorm';
import { User } from '../db/entities';
import { AuthRateLimiter } from './auth-rate-limit';
import { Actor, Identity, Public } from './identity';

type ClientRequest = { ip?: string; socket?: { remoteAddress?: string } };
const clientIp = (req: ClientRequest) => req.ip || req.socket?.remoteAddress || 'unknown';

class Credentials {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail() email: string;

  @IsString() @Length(8, 72) password: string;
}

@Controller('auth')
export class AuthController {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwt: JwtService,
    private readonly limiter: AuthRateLimiter,
  ) {}

  @Public() @Post('register')
  async register(@Body() dto: Credentials, @Req() req: ClientRequest) {
    this.limiter.limitRegistration(dto.email, clientIp(req));
    try {
      const user = await this.users.save({
        email: dto.email,
        passwordHash: await hash(dto.password, 12),
      });
      return { id: user.id, email: user.email };
    } catch (error) {
      if (error instanceof QueryFailedError && error.driverError.code === '23505') {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  @Public() @Post('login') @HttpCode(200)
  async login(@Body() dto: Credentials, @Req() req: ClientRequest) {
    const ip = clientIp(req);
    this.limiter.assertLogin(dto.email, ip);
    const user = await this.users.findOne({
      where: { email: dto.email },
      select: { id: true, role: true, passwordHash: true },
    });
    if (!user || !(await compare(dto.password, user.passwordHash))) {
      this.limiter.recordLoginFailure(dto.email, ip);
      throw new UnauthorizedException();
    }
    this.limiter.clearLoginFailures(dto.email, ip);
    return { accessToken: await this.jwt.signAsync({ sub: user.id, role: user.role }) };
  }

  @Get('me')
  async me(@Actor() actor: Identity) {
    const user = await this.users.findOne({
      where: { id: actor.sub },
      select: { id: true, email: true, role: true },
    });
    if (!user) throw new UnauthorizedException();
    return { id: user.id, email: user.email, role: user.role };
  }
}
