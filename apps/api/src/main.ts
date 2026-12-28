import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Trust first reverse-proxy hop (Nginx / Cloudflare / Vercel) so real client IPs are read accurately
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  // Security headers via Helmet (CSP is additionally tuned on Next.js web responses)
  app.use(
    helmet({
      frameguard: { action: 'deny' },
      noSniff: true,
      referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
      hsts:
        process.env.NODE_ENV === 'production'
          ? { maxAge: 31536000, includeSubDomains: true, preload: true }
          : false,
      crossOriginResourcePolicy: { policy: 'same-site' },
      contentSecurityPolicy: false,
    }),
  );

  app.useBodyParser('json', { limit: '18mb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '18mb' });

  // Strict CORS — allow production domains (dharix.app) + configured env origins; never wildcard '*' with credentials
  const envOrigins = [
    process.env.WEB_APP_URL,
    process.env.FRONTEND_URL,
    process.env.CORS_ORIGINS,
  ]
    .filter((v): v is string => Boolean(v && v.trim()))
    .flatMap((v) => v.split(','))
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => o && o !== '*');

  const allowedOrigins = Array.from(
    new Set([
      'https://dharix.app',
      'https://www.dharix.app',
      ...envOrigins,
      ...(process.env.NODE_ENV !== 'production' ? ['http://localhost:3000'] : []),
    ]),
  );

  app.enableCors({
    origin: (origin, callback) => {
      const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : '';
      if (!origin || allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }
      return callback(new Error(`CORS blocked for origin: ${origin}`), false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'x-store-id', 'x-business-id', 'x-company-id'],
  });

  // Support both /api and /api/v1 prefixes seamlessly
  app.use((req: any, _res: any, next: any) => {
    if (req.url && req.url.startsWith('/api/v1/')) {
      req.url = req.url.replace('/api/v1/', '/api/');
    } else if (req.url === '/api/v1') {
      req.url = '/api';
    }
    next();
  });

  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  const port = parseInt(process.env.PORT || '3001', 10);
  await app.listen(port, '0.0.0.0');
  console.log(`Application is running on: http://localhost:${port}/api`);
}
bootstrap();
