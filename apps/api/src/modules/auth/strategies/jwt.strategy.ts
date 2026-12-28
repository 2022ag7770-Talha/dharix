import { Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { isMasterSuperAdminEmail } from '../../../common/security/security.utils';
import { AppPrismaService } from '../../../common/services/prisma.service';
import {
  getClientIp,
  isSameClientIp,
  type ClientIpRequestLike,
} from '../../../common/utils/client-ip.util';
import { RealtimeEventsService } from '../../events/realtime-events.module';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly prisma: AppPrismaService,
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET') || 'change-me',
      passReqToCallback: true,
    });
  }

  async validate(
    req: ClientIpRequestLike,
    payload: {
      sub: string;
      email: string;
      tv?: number;
      tokenVersion?: number;
      sessionId?: string;
      ipAddress?: string;
      businessId?: string;
      storeId?: string;
      isDharixManager?: boolean;
      isSuperAdmin?: boolean;
      role?: { name: string; permissions: Record<string, boolean> };
    },
  ) {
    if (!payload || !payload.sub) {
      throw new UnauthorizedException();
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        isSuperAdmin: true,
        isDharixManager: true,
        isActive: true,
        tokenVersion: true,
        activeSessionId: true,
        lastLoginIp: true,
        enforceSingleIp: true,
      },
    });

    if (!dbUser || !dbUser.isActive) {
      throw new UnauthorizedException(
        'Your account has been deactivated. Please contact Dharix Support or your Store Owner.',
      );
    }

    // Strict Single-Browser Active Session check: verify both tokenVersion and activeSessionId
    const tokenVer = typeof payload.tokenVersion === 'number' ? payload.tokenVersion : payload.tv;
    const versionMismatch = typeof tokenVer === 'number' && tokenVer !== dbUser.tokenVersion;
    const sessionMismatch = Boolean(
      payload.sessionId && dbUser.activeSessionId && payload.sessionId !== dbUser.activeSessionId,
    );
    if (versionMismatch || sessionMismatch) {
      throw new UnauthorizedException({
        code: 'SESSION_REPLACED',
        message: 'You were logged out because your account was signed in on another browser or device.',
      });
    }

    // Bind sole platform SUPER_ADMIN root privilege strictly to talhakhaliddhariwal@gmail.com
    const effectiveSuperAdmin = Boolean(dbUser.isSuperAdmin && isMasterSuperAdminEmail(dbUser.email));

    // Single-IP Session Lock check: default ON for SUPER_ADMIN / DHARIX_MANAGER, configurable per user or global ENFORCE_SINGLE_IP=true
    const globalEnforce =
      (this.configService.get<string>('ENFORCE_SINGLE_IP') || process.env.ENFORCE_SINGLE_IP || '').toLowerCase() ===
      'true';
    const singleIpActive =
      globalEnforce ||
      (dbUser.enforceSingleIp !== null && dbUser.enforceSingleIp !== undefined
        ? dbUser.enforceSingleIp
        : effectiveSuperAdmin || Boolean(dbUser.isDharixManager));

    if (singleIpActive) {
      const recordedIp = payload.ipAddress || dbUser.lastLoginIp;
      const incomingIp = getClientIp(req);
      if (recordedIp && incomingIp && !isSameClientIp(incomingIp, recordedIp)) {
        const now = new Date();
        await this.prisma.$transaction([
          this.prisma.user.update({
            where: { id: dbUser.id },
            data: { tokenVersion: { increment: 1 }, activeSessionId: null },
          }),
          this.prisma.refreshToken.updateMany({
            where: { userId: dbUser.id, revokedAt: null },
            data: { revokedAt: now },
          }),
        ]);
        const targetBizId =
          payload.businessId ||
          (await this.prisma.business.findFirst({ select: { id: true } }))?.id ||
          null;
        if (targetBizId && typeof this.prisma.auditLog?.create === 'function') {
          const uaRaw = req?.headers?.['user-agent'];
          const ua = typeof uaRaw === 'string' ? uaRaw : Array.isArray(uaRaw) ? uaRaw[0] : null;
          void this.prisma.auditLog
            .create({
              data: {
                businessId: targetBizId,
                actorUserId: dbUser.id,
                actorRole: effectiveSuperAdmin
                  ? 'SUPER_ADMIN'
                  : dbUser.isDharixManager
                    ? 'DHARIX_MANAGER'
                    : 'STORE_USER',
                action: 'IP_MISMATCH',
                entityType: 'User',
                entityId: dbUser.id,
                reason: `Session terminated automatically: request IP ${incomingIp} did not match login IP ${recordedIp}`,
                ipAddress: incomingIp,
                userAgent: ua?.slice(0, 300) || null,
              },
            })
            .then(() => {
              this.realtimeEvents?.emit({
                type: 'audit:created',
                businessId: targetBizId,
                scopes: ['audit', 'super-admin'],
              });
            })
            .catch(() => {});
        }
        throw new UnauthorizedException({
          code: 'IP_MISMATCH',
          message: 'Your session was ended because your account was accessed from a different IP address.',
        });
      }
    }

    if (payload.businessId) {
      const membership = await this.prisma.businessMembership.findFirst({
        where: {
          userId: payload.sub,
          businessId: payload.businessId,
          isActive: true,
        },
        include: {
          role: true,
          business: { select: { id: true, isActive: true } },
        },
      });

      if (membership) {
        if (!effectiveSuperAdmin && !dbUser.isDharixManager) {
          if (!membership.business?.isActive) {
            throw new UnauthorizedException(
              'Your account has been deactivated. Please contact Dharix Support or your Store Owner.',
            );
          }
          const company = await this.prisma.company.findUnique({
            where: { businessId: payload.businessId },
            select: { id: true, subscriptionStatus: true },
          });
          if (company?.subscriptionStatus === 'SUSPENDED') {
            throw new UnauthorizedException(
              'Your account has been deactivated. Please contact Dharix Support or your Store Owner.',
            );
          }
          if (company) {
            const su = await this.prisma.storeUser.findUnique({
              where: { userId_companyId: { userId: payload.sub, companyId: company.id } },
              select: { isActive: true },
            });
            if (su && !su.isActive) {
              throw new UnauthorizedException(
                'Your account has been deactivated. Please contact Dharix Support or your Store Owner.',
              );
            }
          }
        }

        return {
          id: payload.sub,
          email: dbUser.email,
          isSuperAdmin: effectiveSuperAdmin,
          isDharixManager: Boolean(dbUser.isDharixManager),
          platformRole: effectiveSuperAdmin
            ? 'SUPER_ADMIN'
            : dbUser.isDharixManager
              ? 'DHARIX_MANAGER'
              : null,
          activeBusinessId: payload.businessId,
          activeStoreId: payload.storeId,
          activeRole: membership.role,
        };
      }
    }

    // Allow pure platform SUPER_ADMIN or DHARIX_MANAGER accounts without a tenant membership
    if (effectiveSuperAdmin || dbUser.isDharixManager) {
      return {
        id: payload.sub,
        email: dbUser.email,
        isSuperAdmin: effectiveSuperAdmin,
        isDharixManager: Boolean(dbUser.isDharixManager),
        platformRole: effectiveSuperAdmin ? 'SUPER_ADMIN' : 'DHARIX_MANAGER',
        activeBusinessId: payload.businessId || '',
        activeStoreId: payload.storeId,
        activeRole: { name: effectiveSuperAdmin ? 'SUPER_ADMIN' : 'DHARIX_MANAGER', permissions: {} },
      };
    }

    throw new UnauthorizedException('Invalid business membership');
  }
}
