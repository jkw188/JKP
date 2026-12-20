import { Body, Controller, Get, Post, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse,
  ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Permission, periodTypeSchema, planPeriodDtoSchema, planPeriodsQuerySchema,
  planScheduleDtoSchema, planScheduleInputSchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequireAnyPermission, RequirePermissions } from '../auth/auth.decorators';
import { openApiListSchema, openApiSchema } from '../http/openapi-schema';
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

  @Get('schedule')
  @ApiOkResponse({ schema: openApiSchema(planScheduleDtoSchema) })
  getSchedule(@CurrentUser() user: SessionUser) {
    return this.periods.getSchedule(user.userId);
  }

  @Put('schedule')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiBody({ schema: openApiSchema(planScheduleInputSchema) })
  @ApiOkResponse({ schema: openApiSchema(planScheduleDtoSchema) })
  @ApiBadRequestResponse({ description: 'Invalid plan start date' })
  setSchedule(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { startDate } = validate(planScheduleInputSchema, body);
    return this.periods.configureThreeYearSchedule(user.userId, startDate);
  }

  @Post('schedule')
  @RequirePermissions(Permission.ActionPlanWrite)
  @ApiBody({ schema: openApiSchema(planScheduleInputSchema) })
  createSchedule(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { startDate } = validate(planScheduleInputSchema, body);
    return this.periods.configureThreeYearSchedule(user.userId, startDate, true);
  }
}
