import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-local';
import { getClientIp, type ClientIpRequestLike } from '../../../common/utils/client-ip.util';
import { AuthService } from '../services/auth.service';

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly authService: AuthService) {
    super({
      usernameField: 'email',
      passwordField: 'password',
      passReqToCallback: true,
    });
  }

  async validate(
    req: ClientIpRequestLike & { body?: { businessName?: unknown } },
    email: string,
    password: string,
  ) {
    const businessName =
      typeof req?.body?.businessName === 'string' ? req.body.businessName : undefined;
    const uaHeader = req?.headers?.['user-agent'];
    const userAgent = typeof uaHeader === 'string' ? uaHeader : Array.isArray(uaHeader) ? uaHeader[0] : '';
    const meta = {
      ipAddress: getClientIp(req),
      userAgent,
    };
    const user = await this.authService.validateUser(email, password, businessName, meta);
    if (!user) {
      throw new UnauthorizedException('Invalid Store / Business Name, credentials, or account combination.');
    }
    return user;
  }
}
