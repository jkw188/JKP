import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  dailyReflectionSchema, Permission, reflectionActionLinkDtoSchema, reflectionActionLinkInputSchema,
  reflectionActionLinkResponseSchema, reflectionDayParamsSchema, reflectionDaySchema, reflectionMonthDtoSchema,
  reflectionMonthQuerySchema, reflectionMonthSchema, reflectionSaveSchema, reflectionWeekDtoSchema,
  reflectionWeekQuerySchema, type SessionUser,
} from '@jkp/contracts';
import type { Response } from 'express';
import type { ZodType } from 'zod';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { PersonalReflectionService } from './personal-reflection.service';

function validateReflection<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const [issue] = result.error.issues;
  const field = issue.path[0] === 'root' ? undefined : issue.path[0];
  const message = field === 'entryDate' ? 'Chọn ngày hợp lệ theo định dạng YYYY-MM-DD.'
    : field === 'weekStart' ? 'Chọn ngày đầu tuần hợp lệ theo định dạng YYYY-MM-DD.'
    : typeof field === 'string' || issue.code === 'custom' ? issue.message : 'Thông tin nhật ký không hợp lệ.';
  throw new BadRequestException({ statusCode: 400, message, field });
}

@ApiTags('Personal Reflection')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@ApiBadRequestResponse({ description: 'Invalid reflection input' })
@RequirePermissions(Permission.ReflectionRead)
@Controller('reflections')
export class PersonalReflectionController {
  constructor(private readonly reflections: PersonalReflectionService) {}

  @Get()
  @ApiQuery({
    name: 'month', required: false, description: 'YYYY-MM. Defaults to the current month in the account time zone.',
    schema: openApiSchema(reflectionMonthSchema),
  })
  @ApiOkResponse({ schema: openApiSchema(reflectionMonthDtoSchema) })
  listMonth(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { month } = validateReflection(reflectionMonthQuerySchema, query);
    return this.reflections.listMonth(user.userId, month);
  }

  @Get('week')
  @ApiQuery({
    name: 'weekStart', required: false, description: 'YYYY-MM-DD inside the target week (Monday–Sunday). Defaults to current week.',
    schema: { type: 'string', format: 'date' },
  })
  @ApiOkResponse({ schema: openApiSchema(reflectionWeekDtoSchema) })
  listWeek(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { weekStart } = validateReflection(reflectionWeekQuerySchema, query);
    return this.reflections.listWeek(user.userId, weekStart);
  }

  @Get('action-plan-link')
  @ApiOkResponse({ schema: openApiSchema(reflectionActionLinkResponseSchema) })
  getActionPlanLink(@CurrentUser() user: SessionUser) {
    return this.reflections.getActionPlanLink(user.userId);
  }

  @Post('action-plan-link')
  @RequirePermissions(Permission.ReflectionWrite, Permission.ActionPlanWrite)
  @ApiBody({ schema: openApiSchema(reflectionActionLinkInputSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(reflectionActionLinkDtoSchema) })
  @ApiNotFoundResponse({ description: 'Action Plan field not found in account' })
  @ApiConflictResponse({ description: 'Reflection is already linked to Action Plan' })
  linkActionPlan(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const input = validateReflection(reflectionActionLinkInputSchema, body);
    return this.reflections.linkActionPlan(user.userId, input);
  }

  @Delete('action-plan-link')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(Permission.ReflectionWrite, Permission.ActionPlanWrite)
  @ApiNoContentResponse({ description: 'Action Plan link removed' })
  unlinkActionPlan(@CurrentUser() user: SessionUser) {
    return this.reflections.unlinkActionPlan(user.userId);
  }

  @Get(':entryDate')
  @ApiParam({ name: 'entryDate', schema: { type: 'string', format: 'date' } })
  @ApiOkResponse({ schema: openApiSchema(reflectionDaySchema) })
  getDay(@Param() params: unknown, @CurrentUser() user: SessionUser) {
    const { entryDate } = validateReflection(reflectionDayParamsSchema, params);
    return this.reflections.getDay(user.userId, entryDate);
  }

  @Put(':entryDate')
  @RequirePermissions(Permission.ReflectionWrite)
  @ApiParam({ name: 'entryDate', schema: { type: 'string', format: 'date' } })
  @ApiBody({ schema: openApiSchema(reflectionSaveSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(dailyReflectionSchema) })
  @ApiOkResponse({ schema: openApiSchema(dailyReflectionSchema) })
  @ApiConflictResponse({ description: 'The stored revision and content differ from the submitted version' })
  async save(@Param() params: unknown, @Body() body: unknown, @CurrentUser() user: SessionUser, @Res({ passthrough: true }) response: Response) {
    const { entryDate } = validateReflection(reflectionDayParamsSchema, params);
    const input = validateReflection(reflectionSaveSchema, body);
    const { created, entry } = await this.reflections.save(user.userId, entryDate, input);
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return entry;
  }
}
