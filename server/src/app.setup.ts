import { INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AUTH_COOKIE } from './auth/auth-cookie.js';
import { csrfMiddleware } from './common/middleware/csrf.middleware.js';
import type { AppConfig } from './config/app-config.js';

/** Shared HTTP setup used by main.ts and the e2e tests, so tests match production. */
export function configureApp(app: INestApplication, config: AppConfig): void {
  const express = app as NestExpressApplication;
  // Client IP for rate limiting; only trust X-Forwarded-For when explicitly configured.
  express.set('trust proxy', config.trustProxy);
  express.disable('x-powered-by');
  express.useBodyParser('json', { limit: '256kb' });
  // Security headers. Swagger UI (served from 'self') works with the default CSP.
  // HSTS and upgrade-insecure-requests only when the deployment is HTTPS (COOKIE_SECURE=true).
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
      hsts: config.cookieSecure,
      contentSecurityPolicy: { directives: { upgradeInsecureRequests: config.cookieSecure ? [] : null } },
    }),
  );
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      // Never echo internal target objects or values back in validation errors.
      validationError: { target: false, value: false },
    }),
  );
  app.use(cookieParser());
  app.use(csrfMiddleware(config.corsOrigins));
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Protection', 'X-Tenant-Id'],
    maxAge: 600,
  });
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Content Publishing Platform API')
    .setDescription(
      'Multi-tenant content management and publishing API. Open these docs through the client origin ' +
        '(e.g. http://localhost:3000/api/docs) so "Try it out" requests pass the CSRF Origin check. ' +
        'Click Authorize and enter `1` for X-CSRF-Protection, then call POST /api/auth/login: the httpOnly ' +
        'cookie it sets authenticates later calls. A Super Admin also sends X-Tenant-Id on tenant-scoped routes.',
    )
    .setVersion('1.0.0')
    .addCookieAuth(AUTH_COOKIE)
    // CSRF header required on POST/PUT/PATCH/DELETE (architecture §4.1).
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-CSRF-Protection', description: 'Send the value 1' }, 'csrf')
    .addSecurityRequirements('csrf')
    .build();
  SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, swaggerConfig), {
    swaggerOptions: { persistAuthorization: false, withCredentials: true },
  });
}
