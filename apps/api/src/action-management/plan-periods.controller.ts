import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse,
  ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Permission, periodTypeSchema, planPeriodDtoSchema, planPeriodsQuerySchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequireAnyPermission } from '../auth/auth.decorators';
import { openApiListSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { PlanPeriodsService } from './plan-periods.service';

@ApiTags('Plan periods')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing read permission' })
@RequireAnyPermission(Permission.QuarterProjectRead, Permission.ActionPlanRead, Permission.AnalyticsRead)
@Controller('plan-periods')
export class PlanPeriodsController {
  constructor(private readonly periods: PlanPeriodsService) {}

  @Get()
  @ApiQuery({ name: 'type', enum: periodTypeSchema.options, required: true })
  @ApiOkResponse({ schema: openApiListSchema(planPeriodDtoSchema) })
  @ApiBadRequestResponse({ description: 'Invalid period type' })
  async list(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { type } = validate(planPeriodsQuerySchema, query);
    return { items: await this.periods.list(user.userId, type) };
  }
}
