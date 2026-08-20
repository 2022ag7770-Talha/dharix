import { Injectable, UnauthorizedException, ConflictException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppPrismaService } from '../../../common/services/prisma.service';
import { HashService } from './hash.service';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: AppPrismaService,
    private readonly hashService: HashService,
    private readonly jwtService: JwtService,
  ) {}

  async validateUser(email: string, password: string) {
    const user = await this.prisma.user.findFirst({
      where: { email },
      include: { role: true },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const passwordValid = await this.hashService.compare(password, user.passwordHash);

    if (!passwordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Account is disabled');
    }

    return user;
  }

  async login(user: { email: string; id: string; businessId: string; role: { name: string; permissions: Record<string, boolean> } }) {
    const payload = { email: user.email, sub: user.id, businessId: user.businessId, role: user.role };
    const accessToken = this.jwtService.sign(payload);
    const refreshToken = this.jwtService.sign(payload, {
      secret: process.env.JWT_REFRESH_SECRET || 'change-me',
      expiresIn: process.env.JWT_REFRESH_EXPIRY || '7d',
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        businessId: user.businessId,
        role: user.role,
      },
    };
  }

  async register(data: { email: string; password: string; name: string; businessId: string }) {
    const existing = await this.prisma.user.findFirst({ where: { email: data.email } });
    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await this.hashService.hash(data.password);

    return this.prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        passwordHash,
        businessId: data.businessId,
      },
    });
  }

  async refreshTokens(token: string) {
    try {
      const payload = this.jwtService.verify(token, {
        secret: process.env.JWT_REFRESH_SECRET || 'change-me',
      });
      return { accessToken: this.jwtService.sign(payload) };
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }
  }
}
