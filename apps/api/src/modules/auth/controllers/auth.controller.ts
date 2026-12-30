import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, MinLength } from 'class-validator';
import { getClientIp } from '../../../common/utils/client-ip.util';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { LocalAuthGuard } from '../guards/local-auth.guard';
import { AuthService, type LoginResult, type RequestMeta } from '../services/auth.service';

export class LoginDto {
  @IsString()
  @MinLength(1)
  email!: string;

  @IsString()
  @MinLength(1)
  password!: string;

  @IsOptional()
  @IsString()
  businessName?: string;
}

export class RegisterDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  ownerName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  businessName?: string;

  @IsOptional()
  @IsString()
  @MinLength(2)
  companyName?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  branchCity?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  branchAddress?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  @IsOptional()
  @IsIn(['SUPERMARKET', 'PHARMACY', 'APPAREL', 'ELECTRONICS', 'BAKERY_GENERAL', 'SIMPLE_SHOP'])
  businessType?: 'SUPERMARKET' | 'PHARMACY' | 'APPAREL' | 'ELECTRONICS' | 'BAKERY_GENERAL' | 'SIMPLE_SHOP';

  @IsOptional()
  @IsIn(['TRIAL', 'SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE'])
  selectedPlanTier?: 'TRIAL' | 'SIMPLE_SHOP' | 'BASIC' | 'PRO' | 'ENTERPRISE';

  @IsOptional()
  @IsString()
  ntnNumber?: string;

  @IsOptional()
  @IsString()
  referredByManagerId?: string;

  @IsOptional()
  @IsString()
  storeName?: string;
}

export class VerifyOtpDto {
  @IsOptional()
  @IsString()
  challengeToken?: string;

  @IsOptional()
  @IsString()
  challengeId?: string;

  @IsString()
  @MinLength(6)
  code!: string;

  @IsOptional()
  @IsIn(['AUTHENTICATOR_APP', 'EMAIL_OTP', 'RECOVERY_CODE'])
  method?: 'AUTHENTICATOR_APP' | 'EMAIL_OTP' | 'RECOVERY_CODE';
}

export class ResendOtpDto {
  @IsOptional()
  @IsString()
  challengeToken?: string;

  @IsOptional()
  @IsString()
  challengeId?: string;
}

export class UpdatePreferredTwoFactorMethodDto {
  @IsIn(['EMAIL_OTP', 'AUTHENTICATOR_APP'])
  method!: 'EMAIL_OTP' | 'AUTHENTICATOR_APP';
}

export class ConfirmTotpDto {
  @IsString()
  @MinLength(16)
  secret!: string;

  @IsString()
  @MinLength(6)
  code!: string;
}

export class VerifyTotpSetupDto {
  @IsString()
  @MinLength(6)
  code!: string;

  @IsOptional()
  @IsString()
  secret?: string;
}

export class DisableTotpDto {
  @IsOptional()
  @IsString()
  currentPassword?: string;
}

export class ToggleTwoFactorDto {
  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsIn(['EMAIL_OTP', 'TOTP', 'BOTH'])
  method?: 'EMAIL_OTP' | 'TOTP' | 'BOTH';

  @IsOptional()
  @IsIn(['EMAIL', 'SMS_WHATSAPP', 'TOTP', 'NONE'])
  channel?: 'EMAIL' | 'SMS_WHATSAPP' | 'TOTP' | 'NONE';

  @IsOptional()
  @IsString()
  currentPassword?: string;
}

export class ToggleSingleIpDto {
  @IsBoolean()
  enabled!: boolean;
}

export class SendContactOtpDto {
  @IsIn(['EMAIL', 'SMS_WHATSAPP'])
  channel!: 'EMAIL' | 'SMS_WHATSAPP';

  @IsString()
  @MinLength(5)
  destination!: string;
}

export class VerifyContactOtpDto {
  @IsIn(['EMAIL', 'SMS_WHATSAPP'])
  channel!: 'EMAIL' | 'SMS_WHATSAPP';

  @IsString()
  @MinLength(5)
  destination!: string;

  @IsString()
  @MinLength(6)
  code!: string;
}

export class ChangePasswordDto {
  @IsOptional()
  @IsString()
  currentPassword?: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}

export class ForgotPasswordRequestDto {
  @IsString()
  @MinLength(3)
  identifier!: string;
}

export class ForgotPasswordResetDto {
  @IsString()
  resetToken!: string;

  @IsString()
  @MinLength(6)
  code!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}

export class RefreshTokenDto {
  @IsString()
  refreshToken!: string;
}

export class SwitchBusinessDto {
  @IsString()
  businessId!: string;
}

export class SwitchStoreDto {
  @IsString()
  storeId!: string;
}

interface AuthenticatedRequest {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
  user: {
    id: string;
    email: string;
    name: string;
    activeBusinessId: string;
    activeStoreId?: string;
    activeRole: { name: string; permissions: Record<string, boolean> };
  };
}

function extractMeta(req: {
  ip?: string;
  headers?: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string | null };
}): RequestMeta {
  const ip = getClientIp(req);
  const uaHeader = req.headers?.['user-agent'];
  const userAgent = typeof uaHeader === 'string' ? uaHeader : Array.isArray(uaHeader) ? uaHeader[0] : '';
  return { ipAddress: ip, userAgent };
}

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  @UseGuards(LocalAuthGuard)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Request() req: AuthenticatedRequest, @Body() _body: LoginDto) {
    return this.authService.login(req.user, extractMeta(req));
  }

  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  async verifyOtp(@Request() req: AuthenticatedRequest, @Body() body: VerifyOtpDto) {
    const token = body.challengeToken || body.challengeId || '';
    return this.authService.verifyOtp(token, body.code, extractMeta(req), body.method);
  }

  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  @Post('resend-otp')
  @HttpCode(HttpStatus.OK)
  async resendOtp(@Request() req: AuthenticatedRequest, @Body() body: ResendOtpDto) {
    const token = body.challengeToken || body.challengeId || '';
    return this.authService.resendOtp(token, extractMeta(req));
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Request() req: AuthenticatedRequest, @Body() body: RefreshTokenDto) {
    return this.authService.refreshTokens(body.refreshToken, extractMeta(req));
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Request() req: AuthenticatedRequest, @Body('refreshToken') refreshToken?: string) {
    await this.authService.logout(req.user.id, refreshToken, extractMeta(req));
    return { message: 'Logged out successfully' };
  }

  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(@Request() req: AuthenticatedRequest, @Body() body: RegisterDto): Promise<LoginResult> {
    return this.authService.register(body, extractMeta(req));
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  async me(@Request() req: AuthenticatedRequest) {
    return this.authService.getCurrentUser(req.user.id, req.user.activeBusinessId, req.user.activeStoreId);
  }

  @Post('switch-business')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async switchBusiness(@Request() req: AuthenticatedRequest, @Body() body: SwitchBusinessDto) {
    return this.authService.switchBusiness(req.user.id, body.businessId, extractMeta(req));
  }

  @Post('switch-store')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async switchStore(@Request() req: AuthenticatedRequest, @Body() body: SwitchStoreDto) {
    return this.authService.switchStore(req.user.id, req.user.activeBusinessId, body.storeId, extractMeta(req));
  }

  // --- 2FA & Active Sessions Controls ---

  @Get('security')
  @UseGuards(JwtAuthGuard)
  async securityProfile(@Request() req: AuthenticatedRequest) {
    return this.authService.getSecurityProfile(req.user.id);
  }

  @Post('2fa/totp/setup')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async setupTotp(@Request() req: AuthenticatedRequest) {
    return this.authService.initiateTotpSetup(req.user.id);
  }

  @Post('totp/setup')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async setupTotpV2(@Request() req: AuthenticatedRequest) {
    return this.authService.initiateTotpSetup(req.user.id);
  }

  @Post('2fa/totp/confirm')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async confirmTotp(@Request() req: AuthenticatedRequest, @Body() body: ConfirmTotpDto) {
    return this.authService.verifyTotpSetup(req.user.id, body.code, extractMeta(req), body.secret);
  }

  @Post('totp/verify-setup')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async verifyTotpSetup(@Request() req: AuthenticatedRequest, @Body() body: VerifyTotpSetupDto) {
    return this.authService.verifyTotpSetup(req.user.id, body.code, extractMeta(req), body.secret);
  }

  @Post('totp/disable')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async disableTotp(@Request() req: AuthenticatedRequest, @Body() body: DisableTotpDto) {
    return this.authService.disableTotp(req.user.id, body?.currentPassword, extractMeta(req));
  }

  @Patch('2fa/preferred-method')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async setPreferredTwoFactorMethod(
    @Request() req: AuthenticatedRequest,
    @Body() body: UpdatePreferredTwoFactorMethodDto,
  ) {
    return this.authService.setPreferredTwoFactorMethod(req.user.id, body.method, extractMeta(req));
  }

  @Post('2fa/toggle')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async toggleTwoFactor(@Request() req: AuthenticatedRequest, @Body() body: ToggleTwoFactorDto) {
    return this.authService.toggleTwoFactor(
      req.user.id,
      body.enabled,
      body.method,
      body.channel,
      body.currentPassword,
      extractMeta(req),
    );
  }

  @Post('security/single-ip')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async toggleSingleIp(@Request() req: AuthenticatedRequest, @Body() body: ToggleSingleIpDto) {
    return this.authService.toggleSingleIpLock(req.user.id, body.enabled, extractMeta(req));
  }

  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  @Post('contact/send-otp')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async sendContactOtp(@Request() req: AuthenticatedRequest, @Body() body: SendContactOtpDto) {
    return this.authService.sendContactVerificationOtp(req.user.id, body.channel, body.destination);
  }

  @Post('contact/verify-otp')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async verifyContactOtp(@Request() req: AuthenticatedRequest, @Body() body: VerifyContactOtpDto) {
    return this.authService.verifyContactOtp(
      req.user.id,
      body.channel,
      body.destination,
      body.code,
      extractMeta(req),
    );
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async changePassword(@Request() req: AuthenticatedRequest, @Body() body: ChangePasswordDto) {
    return this.authService.changePassword(
      req.user.id,
      body.currentPassword,
      body.newPassword,
      extractMeta(req),
    );
  }

  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  @Post('forgot-password/request')
  @HttpCode(HttpStatus.OK)
  async forgotPasswordRequest(@Request() req: AuthenticatedRequest, @Body() body: ForgotPasswordRequestDto) {
    return this.authService.requestPasswordReset(body.identifier, extractMeta(req));
  }

  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  @Post('forgot-password/reset')
  @HttpCode(HttpStatus.OK)
  async forgotPasswordReset(@Request() req: AuthenticatedRequest, @Body() body: ForgotPasswordResetDto) {
    return this.authService.completePasswordReset(body.resetToken, body.code, body.newPassword, extractMeta(req));
  }

  @Post('2fa/recovery-codes/regenerate')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async regenerateRecoveryCodes(@Request() req: AuthenticatedRequest) {
    return this.authService.regenerateRecoveryCodes(req.user.id);
  }

  @Delete('sessions/:sessionId')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async revokeSession(@Request() req: AuthenticatedRequest, @Param('sessionId') sessionId: string) {
    return this.authService.revokeSession(req.user.id, sessionId);
  }

  @Post('sessions/revoke-all')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async revokeAllSessions(@Request() req: AuthenticatedRequest) {
    return this.authService.revokeAllSessions(req.user.id, extractMeta(req));
  }
}
