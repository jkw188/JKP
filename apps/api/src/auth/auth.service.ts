import { ConflictException, Injectable, InternalServerErrorException, Logger, UnauthorizedException } from '@nestjs/common';
import { Permission, type LoginInput, type RegisterAccountInput, type RegisterResult, type SessionUser } from '@jkp/contracts';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import { dummyPasswordHash, hashPassword, verifyPassword } from './password';

export const userView = {
  id: true,
  email: true,
  displayName: true,
  permissions: true,
  avatar: { select: { updatedAt: true } },
} as const;

function sessionUser(user: Prisma.UserGetPayload<{ select: typeof userView }>): SessionUser {
  return {
    userId: user.id, email: user.email, displayName: user.displayName, permissions: user.permissions,
    ...(user.avatar && { avatarVersion: user.avatar.updatedAt.toISOString() }),
  };
}

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly ttlHours = Number(process.env.SESSION_TTL_HOURS ?? '8');

  constructor(private readonly prisma: PrismaService) {
    if (!Number.isInteger(this.ttlHours) || this.ttlHours < 1 || this.ttlHours > 168) {
      throw new Error('SESSION_TTL_HOURS phải là số nguyên từ 1 đến 168.');
    }
  }

  async register({ email, password }: RegisterAccountInput): Promise<RegisterResult> {
    try {
      const passwordHash = await hashPassword(password);
      // The account and its grants share one atomic insert.
      const account = await this.prisma.user.create({
        data: {
          email,
          displayName: email.slice(0, Math.min(email.indexOf('@'), 80)),
          passwordHash,
          permissions: Object.values(Permission),
          trackingStatuses: {
            create: [
              { code: 'FINISHED', label: 'Hoàn thành', color: 'emerald', position: 0 },
              { code: 'PARTIAL', label: 'Một phần', color: 'amber', position: 1 },
              { code: 'NEW', label: 'Mới', color: 'sky', position: 2 },
              { code: 'REST', label: 'Nghỉ', color: 'slate', position: 3 },
            ],
          },
          blocks: {
            create: [
              { code: 'SHORT_BREAK', name: 'Nghỉ ngắn', description: 'Khối mặc định cho phiên nghỉ ngắn Pomodoro' },
              { code: 'LONG_BREAK', name: 'Nghỉ dài', description: 'Khối mặc định cho phiên nghỉ dài Pomodoro' },
            ],
          },
        },
        select: { id: true, email: true },
      });
      return { account };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' &&
          Array.isArray(error.meta?.target) && error.meta.target.includes('email')) {
        throw new ConflictException({
          statusCode: 409, field: 'email', message: 'Email này đã được đăng ký.',
        });
      }
      this.logger.error('Không thể tạo tài khoản và lưu quyền đăng ký.');
      throw new InternalServerErrorException('Không thể tạo tài khoản. Vui lòng thử lại.');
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
