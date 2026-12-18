import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { OverdueNotificationWorker } from './overdue-notification.worker';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, OverdueNotificationWorker],
})
export class NotificationsModule {}
