import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import type { Request, Response, NextFunction } from 'express';

const writeMethods = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

export function configureApp(app: INestApplication) {
  const configuredOrigin = process.env.WEB_ORIGIN;
  if (process.env.NODE_ENV === 'production' && !configuredOrigin) {
    throw new Error('WEB_ORIGIN là bắt buộc ở production.');
  }
  const webOrigin = new URL(configuredOrigin ?? 'http://localhost:23000');
  if (process.env.NODE_ENV === 'production' && webOrigin.protocol !== 'https:') {
    throw new Error('WEB_ORIGIN phải dùng HTTPS ở production.');
  }

  app.use(cookieParser());
  app.use((request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    const origin = request.get('origin');
    if (writeMethods.has(request.method) && origin && origin !== webOrigin.origin) {
      response.status(403).json({ statusCode: 403, message: 'Nguồn yêu cầu không được phép.' });
      return;
    }
    next();
  });
}
