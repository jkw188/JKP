import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from "@nestjs/common";
import type { PermissionCode } from "@jkp/contracts";
import type { SessionRequest } from "./session.guard";

export const PUBLIC_ROUTE = Symbol("publicRoute");
export const REQUIRED_PERMISSIONS = Symbol("requiredPermissions");
export const ALTERNATIVE_PERMISSIONS = Symbol("alternativePermissions");

export const Public = () => SetMetadata(PUBLIC_ROUTE, true);
export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(REQUIRED_PERMISSIONS, permissions);
export const RequireAnyPermission = (
  ...permissions: [PermissionCode, ...PermissionCode[]]
) => SetMetadata(ALTERNATIVE_PERMISSIONS, permissions);

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext) => {
    return context.switchToHttp().getRequest<SessionRequest>().user;
  },
);
