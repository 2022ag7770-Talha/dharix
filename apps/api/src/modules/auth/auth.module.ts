import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { NotificationOtpService } from '../../notifications/notification-otp.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { AuthController } from './controllers/auth.controller';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { AuthService } from './services/auth.service';
import { HashService } from './services/hash.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { LocalStrategy } from './strategies/local.strategy';

@Module({
  imports: [
    NotificationsModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.register({
      secret: process.env.JWT_SECRET || 'change-me',
      signOptions: { expiresIn: process.env.JWT_EXPIRY || '15m' },
    }),
  ],
  controllers: [AuthController],
  providers: [NotificationOtpService, HashService, AuthService, JwtStrategy, LocalStrategy, JwtAuthGuard],
  exports: [NotificationOtpService, HashService, AuthService, JwtAuthGuard],
})
export class AuthModule {}
