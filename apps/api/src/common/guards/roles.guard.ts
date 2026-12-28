import { ForbiddenException, Injectable, Optional } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY } from '../decorators/tenant.decorator';

function normalizeRoleName(role: string): string {
  return role.trim().toLowerCase().replace(/[\s_-]+/g, '_');
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(@Optional() private readonly reflector: Reflector = new Reflector()) {}

  canActivate(context: ExecutionContext): boolean {
    const handler = context.getHandler();
    const classRef = context.getClass();
    const reflectedRoles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      handler,
      classRef,
    ]);
    const requiredRoles =
      reflectedRoles ??
      (handler as { roles?: string[] } | undefined)?.roles ??
      (classRef as { roles?: string[] } | undefined)?.roles;

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const user = request?.user;
    const activeRoleName = user?.activeRole?.name ?? user?.role?.name;

    if (!user || typeof activeRoleName !== 'string' || activeRoleName.trim().length === 0) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
    }

    const normalizedUserRole = normalizeRoleName(activeRoleName);
    const hasRole = requiredRoles.some(
      (requiredRole) => normalizeRoleName(requiredRole) === normalizedUserRole,
    );

    if (!hasRole) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Store Owner or Manager to request permission.',
      });
    }

    return true;
  }
}
