import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { sessionBindingMiddleware } from './auth/session-binding.middleware';
import { sessionMiddleware } from './auth/session.config';
import { configureProxyTrust } from './auth/proxy.config';

/**
 * Applies the production HTTP boundary to any Nest application instance.
 * Black-box tests call this function as well, so tests cannot accidentally
 * bypass sessions, CSRF, validation, proxy handling, or cache controls.
 */
export function configureHttpApplication(app: INestApplication): void {
  const config = app.get(ConfigService);
  const express = app.getHttpAdapter().getInstance();
  const production = config.get<string>('NODE_ENV') === 'production';

  configureProxyTrust(app, config);
  express.disable('etag');
  app.use((req: { path: string }, res: { setHeader: (name: string, value: string) => void }, next: () => void) => {
    if (/^\/(auth|dashboard|workspace)(\/|$)/.test(req.path)) {
      res.setHeader('Cache-Control', 'private, no-store, max-age=0');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });
  app.use(helmet());
  app.use(sessionMiddleware(config));
  app.use(sessionBindingMiddleware(config));
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));

  if (!production) {
    const origins = (config.get<string>('CORS_ORIGINS') || 'http://localhost:5173')
      .split(',').map(value => value.trim()).filter(Boolean);
    app.enableCors({ origin: origins, credentials: true });
  }

  const enableSwagger = config.get<string>('SWAGGER_ENABLED') === 'true' ||
    (!production && config.get<string>('SWAGGER_ENABLED') !== 'false');
  if (enableSwagger) {
    const documentConfig = new DocumentBuilder()
      .setTitle('Ayu API')
      .setDescription('Nutrition and patient-management API. Login requires GET /auth/csrf, then POST /auth/login using the CSRF token and session cookie. For protected write requests, send the current x-ayu-csrf header. Patient data is role- and assignment-scoped.')
      .setVersion('0.1.0')
      .addCookieAuth(production ? '__Host-ayu.sid' : 'ayu.sid')
      .addApiKey({ type: 'apiKey', in: 'header', name: 'x-ayu-csrf', description: 'CSRF token returned by /auth/csrf (refresh after login).' }, 'csrf')
      .build();
    const document = SwaggerModule.createDocument(app, documentConfig);
    SwaggerModule.setup('api/docs', app, document, {
      jsonDocumentUrl: 'api/docs-json',
      swaggerOptions: { persistAuthorization: false, withCredentials: true },
    });
  }
}
