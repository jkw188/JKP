import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { SESSION_COOKIE } from './auth/auth-cookie';
import { configureApp } from './http/configure-app';
import { OverdueNotificationWorker } from './notifications/overdue-notification.worker';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  configureApp(app);

  if (process.env.NODE_ENV !== 'production') {
    const swagger = new DocumentBuilder()
      .setTitle('JKP API')
      .setDescription('US-13, US-01, US-02, US-03, US-14, US-04, US-05, US-06, US-07, US-15, US-16, US-17, US-18, US-08, US-09, US-19, US-10, US-20, US-11, US-21, US-22, US-23, US-12, US-24')
      .setVersion('0.1.0')
      .addCookieAuth(SESSION_COOKIE, { type: 'apiKey' }, 'session')
      .build();
    SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, swagger));
  }

  await app.listen(Number(process.env.PORT ?? 24000), process.env.API_HOST ?? '127.0.0.1');
  app.get(OverdueNotificationWorker).start();
}

void bootstrap();
