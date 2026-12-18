import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiInternalServerErrorResponse,
  ApiOkResponse, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  dashboardBlockingQuerySchema, dashboardBlockingSchema, dashboardCurrentBlockingSchema, Permission, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { DashboardService } from './dashboard.service';

@ApiTags('Dashboard')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('blocking')
  @RequirePermissions(Permission.BlockingRead)
  @ApiQuery({ name: 'date', required: false, schema: { type: 'string', format: 'date' } })
  @ApiOkResponse({ schema: openApiSchema(dashboardBlockingSchema) })
  @ApiBadRequestResponse({ description: 'Invalid calendar date' })
  @ApiInternalServerErrorResponse({ description: 'Unable to read the Blocking configuration' })
  readBlocking(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const result = dashboardBlockingQuerySchema.safeParse(query);
    if (!result.success) {
      throw new BadRequestException({
        statusCode: 400, field: 'date', message: 'Chọn ngày hợp lệ theo định dạng YYYY-MM-DD.',
      });
    }
    return this.dashboard.readBlocking(user.userId, result.data.date);
  }

  @Get('blocking/current')
  @RequirePermissions(Permission.BlockingRead)
  @ApiOkResponse({ schema: openApiSchema(dashboardCurrentBlockingSchema) })
  @ApiInternalServerErrorResponse({ description: 'Unable to read the Blocking configuration' })
  readCurrentBlocking(@CurrentUser() user: SessionUser) {
    return this.dashboard.readCurrentBlocking(user.userId);
  }
}
