import { Controller, Get, HttpStatus, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse,
  ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  notificationListSchema, notificationReadSchema, Permission, notificationsQuerySchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { NotificationsService } from './notifications.service';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

@ApiTags('Notifications')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing Task Assignment read permission' })
@RequirePermissions(Permission.TaskAssignmentRead)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiQuery({ name: 'unreadOnly', type: Boolean, required: false })
  @ApiQuery({ name: 'cursor', type: String, required: false, description: 'nextCursor từ trang trước với cùng bộ lọc.' })
  @ApiOkResponse({ schema: openApiSchema(notificationListSchema) })
  @ApiBadRequestResponse({ description: 'Invalid unread filter or cursor' })
  list(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.notifications.list(user.userId, validate(notificationsQuerySchema, query));
  }

  @Put(':id/read')
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({ schema: openApiSchema(notificationReadSchema) })
  @ApiNotFoundResponse({ description: 'Notification not found in the account' })
  markRead(@Param('id', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.notifications.markRead(user.userId, id);
  }
}
