import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { LoginInput, SessionUser } from '@jkp/contracts';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { dummyPasswordHash, verifyPassword } from './password';

export const userView = {
  id: true,
  email: true,
  displayName: true,
  permissions: true,
} as const;

function sessionUser(user: { id: string; email: string; displayName: string; permissions: string[] }): SessionUser {
  return { userId: user.id, email: user.email, displayName: user.displayName, permissions: user.permissions };
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  private readonly ttlHours = Number(process.env.SESSION_TTL_HOURS ?? '8');

  constructor(private readonly prisma: PrismaService) {
    if (!Number.isInteger(this.ttlHours) || this.ttlHours < 1 || this.ttlHours > 168) {
      throw new Error('SESSION_TTL_HOURS phải là số nguyên từ 1 đến 168.');
    }
  }

  async login(input: LoginInput, previousToken?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { ...userView, passwordHash: true, active: true },
    });
    const validPassword = await verifyPassword(input.password, user?.passwordHash ?? dummyPasswordHash);
    if (!user?.active || !validPassword) {
      throw new UnauthorizedException('Email hoặc mật khẩu không đúng.');
    }

    const token = randomBytes(32).toString('base64url');
    const now = new Date();
    const expiresAt = new Date(now.getTime() + this.ttlHours * 60 * 60 * 1000);
    await this.prisma.$transaction([
      this.prisma.session.deleteMany({
        where: {
          OR: [
            { userId: user.id, expiresAt: { lte: now } },
            ...(previousToken ? [{ tokenHash: tokenHash(previousToken) }] : []),
          ],
        },
      }),
      this.prisma.session.create({ data: { tokenHash: tokenHash(token), expiresAt, userId: user.id } }),
    ]);
    return { user: sessionUser(user), token, expiresAt };
  }

  async authenticate(token: string | undefined): Promise<SessionUser> {
    if (!token) throw new UnauthorizedException('Phiên đăng nhập không hợp lệ.');
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: tokenHash(token) },
      select: { expiresAt: true, user: { select: { ...userView, active: true } } },
    });
    if (!session || session.expiresAt.getTime() <= Date.now() || !session.user.active) {
      throw new UnauthorizedException('Phiên đăng nhập không hợp lệ.');
    }
    return sessionUser(session.user);
  }

  async logout(token: string) {
    await this.prisma.session.deleteMany({ where: { tokenHash: tokenHash(token) } });
  }
}
