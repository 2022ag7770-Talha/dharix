import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { AppPrismaService } from '../services/prisma.service';

@Injectable()
export class DharixManagerGuard implements CanActivate {
  constructor(private readonly prisma: AppPrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const jwtUser = request?.user;

    if (!jwtUser?.id) {
      throw new UnauthorizedException('Authentication required');
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { id: jwtUser.id },
      select: { id: true, isSuperAdmin: true, isDharixManager: true, isActive: true },
    });

    if (!dbUser || !dbUser.isActive) {
      throw new UnauthorizedException('Account is inactive');
    }

    if (!dbUser.isSuperAdmin && !dbUser.isDharixManager) {
      throw new ForbiddenException({
        code: 'ACCESS_NOT_GRANTED',
        message: 'Access not granted for this user. Contact the Company Owner or Dharix Manager to request permission.',
      });
    }

    request.isSuperAdmin = Boolean(dbUser.isSuperAdmin);
    request.isDharixManager = Boolean(dbUser.isDharixManager);
    return true;
  }
}
