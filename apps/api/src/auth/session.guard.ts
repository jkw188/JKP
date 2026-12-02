import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PermissionCode, SessionUser } from '@jkp/contracts';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { readSessionToken } from './auth-cookie';
import { ALTERNATIVE_PERMISSIONS, PUBLIC_ROUTE, REQUIRED_PERMISSIONS } from './auth.decorators';

export type SessionRequest = Request & { user: SessionUser; sessionToken: string };

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly auth: AuthService, private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, targets)) return true;

    const request = context.switchToHttp().getRequest<SessionRequest>();
    const token = readSessionToken(request);
    const user = await this.auth.authenticate(token);
    const permissions = this.reflector.getAllAndMerge<PermissionCode[]>(REQUIRED_PERMISSIONS, targets);
    const alternatives = this.reflector.getAllAndOverride<PermissionCode[]>(ALTERNATIVE_PERMISSIONS, targets);
    if (permissions?.some(permission => !user.permissions.includes(permission)) ||
        (alternatives && !alternatives.some(permission => user.permissions.includes(permission)))) {
      throw new ForbiddenException('Bạn không có quyền thực hiện thao tác này.');
    }

    request.user = user;
    request.sessionToken = token!;
    return true;
  }
}
