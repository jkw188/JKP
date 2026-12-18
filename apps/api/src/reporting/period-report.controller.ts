import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiInternalServerErrorResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Permission, periodReportQuerySchema, periodReportSchema, type SessionUser } from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { PeriodReportService } from './period-report.service';

@ApiTags('Performance reports')
@ApiCookieAuth('session')
@RequirePermissions(Permission.AnalyticsRead)
@Controller('reports')
export class PeriodReportController {
  constructor(private readonly reports: PeriodReportService) {}

  @Get('period-overview')
  @ApiQuery({ name: 'periodId', required: true, schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({ schema: openApiSchema(periodReportSchema) })
  @ApiBadRequestResponse({ description: 'Missing or invalid period ID' })
  @ApiUnauthorizedResponse({ description: 'Invalid session' })
  @ApiForbiddenResponse({ description: 'Missing analytics:read permission' })
  @ApiNotFoundResponse({ description: 'Period not found in the account' })
  @ApiInternalServerErrorResponse({ description: 'Unable to read the period or report' })
  read(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { periodId } = validate(periodReportQuerySchema, query);
    return this.reports.read(user, periodId);
  }
}
