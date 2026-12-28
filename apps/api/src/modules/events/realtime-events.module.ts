import {
  Controller,
  Global,
  Injectable,
  MessageEvent,
  Module,
  Query,
  Req,
  Sse,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Observable, Subject, filter, interval, map, merge } from 'rxjs';
import { AppPrismaService } from '../../common/services/prisma.service';
import { DatabaseModule } from '../../database/database.module';

export type RealtimeEventScope =
  | 'dashboard'
  | 'sales'
  | 'today-sales'
  | 'inventory'
  | 'products'
  | 'customers'
  | 'expenses'
  | 'reports'
  | 'shift'
  | 'subscription'
  | 'super-admin'
  | 'auth-me'
  | 'notifications'
  | 'stores'
  | 'settings'
  | 'tax-rules'
  | 'pos'
  | 'employees'
  | 'users'
  | 'audit'
  | 'session';

export interface RealtimeDomainEvent {
  type: string;
  userId?: string | null;
  revokedSessionId?: string | null;
  activeSessionId?: string | null;
  businessId?: string | null;
  companyId?: string | null;
  storeId?: string | null;
  scopes: RealtimeEventScope[];
  timestamp: string;
  payload?: Record<string, unknown>;
}

@Injectable()
export class RealtimeEventsService {
  private readonly stream$ = new Subject<RealtimeDomainEvent>();

  emit(event: Omit<RealtimeDomainEvent, 'timestamp'>) {
    this.stream$.next({
      ...event,
      timestamp: new Date().toISOString(),
    });
  }

  subscribeForClient(client: {
    userId: string;
    sessionId?: string;
    isSuperAdmin: boolean;
    isDharixManager: boolean;
    businessId?: string;
    companyId?: string;
    storeId?: string;
  }): Observable<MessageEvent> {
    const events$ = this.stream$.asObservable().pipe(
      filter((ev) => {
        // Strict single-session instant push logout: target ONLY the affected user's superseded tab(s)
        if (ev.type === 'session:revoked') {
          if (!ev.userId || ev.userId !== client.userId) return false;
          if (ev.activeSessionId && client.sessionId && ev.activeSessionId === client.sessionId) {
            return false;
          }
          return true;
        }
        if (client.isSuperAdmin) return true;
        if (ev.companyId && client.companyId && ev.companyId === client.companyId) {
          return true;
        }
        if (ev.businessId && client.businessId && ev.businessId === client.businessId) {
          return true;
        }
        return false;
      }),
      map(
        (ev): MessageEvent => ({
          type: ev.type === 'session:revoked' ? 'session:revoked' : 'dharix-update',
          data: ev,
        }),
      ),
    );

    const heartbeat$ = interval(25000).pipe(
      map(
        (): MessageEvent => ({
          type: 'ping',
          data: { ok: true, ts: Date.now() },
        }),
      ),
    );

    return merge(events$, heartbeat$);
  }
}

@Controller('events')
export class RealtimeEventsController {
  constructor(
    private readonly eventsService: RealtimeEventsService,
    private readonly jwtService: JwtService,
    private readonly prisma: AppPrismaService,
  ) {}

  @Sse('stream')
  async stream(
    @Query('token') queryToken?: string,
    @Req() req?: { headers?: Record<string, string | string[] | undefined> },
  ): Promise<Observable<MessageEvent>> {
    const authHeader = req?.headers?.authorization;
    const bearer =
      typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : undefined;
    const token = (queryToken || bearer || '').trim();

    if (!token) {
      throw new UnauthorizedException('Missing authentication token for event stream');
    }

    let payload: { sub?: string; tv?: number; tokenVersion?: number; sid?: string; sessionId?: string; businessId?: string; storeId?: string };
    try {
      payload = this.jwtService.verify(token, {
        secret: process.env.JWT_SECRET || 'change-me',
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired event stream token');
    }

    if (!payload?.sub) {
      throw new UnauthorizedException('Invalid token payload');
    }

    const dbUser = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, isActive: true, isSuperAdmin: true, isDharixManager: true, tokenVersion: true, activeSessionId: true },
    });

    if (!dbUser || !dbUser.isActive) {
      throw new UnauthorizedException('Account is inactive');
    }

    const tokenVer = typeof payload.tokenVersion === 'number' ? payload.tokenVersion : payload.tv;
    const tokenSid = payload.sid || payload.sessionId;
    if (
      (typeof tokenVer === 'number' && tokenVer !== dbUser.tokenVersion) ||
      (tokenSid && (!dbUser.activeSessionId || tokenSid !== dbUser.activeSessionId))
    ) {
      throw new UnauthorizedException({
        code: 'SESSION_REPLACED',
        message:
          'Your account was signed in from another browser or device. Only one active session is allowed at a time.',
      });
    }

    let companyId: string | undefined;
    if (payload.businessId) {
      const company = await this.prisma.company.findUnique({
        where: { businessId: payload.businessId },
        select: { id: true, subscriptionStatus: true },
      });
      if (company?.subscriptionStatus === 'SUSPENDED' && !dbUser.isSuperAdmin) {
        throw new UnauthorizedException('Company is suspended');
      }
      companyId = company?.id;
    }

    return this.eventsService.subscribeForClient({
      userId: dbUser.id,
      sessionId: tokenSid,
      isSuperAdmin: Boolean(dbUser.isSuperAdmin),
      isDharixManager: Boolean(dbUser.isDharixManager),
      businessId: payload.businessId,
      companyId,
      storeId: payload.storeId,
    });
  }
}

@Global()
@Module({
  imports: [DatabaseModule],
  controllers: [RealtimeEventsController],
  providers: [RealtimeEventsService, JwtService],
  exports: [RealtimeEventsService],
})
export class RealtimeEventsModule {}
