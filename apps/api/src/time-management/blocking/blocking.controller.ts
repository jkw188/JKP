import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put,
} from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiTags, ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  blockCreateSchema, blockSchema, blockingDaySchema, blockingDayUpdateSchema, blockingRowIssueSchema,
  blockingImportResultSchema, blockingImportSchema,
  blockingScheduleIssueSchema, blockingScheduleSchema, blockingScheduleUpdateSchema, blockingWeekdaySchema,
  blockingWeekSchema, todayBlockingSchema, todayBlockingUpdateSchema, Permission, type SessionUser,
} from '@jkp/contracts';
import { z } from 'zod';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { openApiSchema } from '../../http/openapi-schema';
import { BlockingService } from './blocking.service';
import { TodayBlockingService } from './today-blocking.service';

const inputErrorSchema = openApiSchema(z.object({
  statusCode: z.int(),
  message: z.string(),
  issues: z.array(blockingRowIssueSchema).optional(),
}));
const scheduleErrorSchema = openApiSchema(z.object({
  statusCode: z.int(),
  message: z.string(),
  issues: z.array(blockingScheduleIssueSchema).optional(),
}));
const blockIdPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });

function parseBlock(body: unknown) {
  const input = blockCreateSchema.safeParse(body);
  if (!input.success) throw new BadRequestException(input.error.issues[0].message);
  return input.data;
}

@ApiTags('Batching & Blocking')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@RequirePermissions(Permission.BlockingRead)
@Controller('blocking')
export class BlockingController {
  constructor(private readonly blocking: BlockingService, private readonly today: TodayBlockingService) {}

  @Get('today')
  @ApiOkResponse({ schema: openApiSchema(todayBlockingSchema) })
  readToday(@CurrentUser() user: SessionUser) {
    return this.today.read(user.userId);
  }

  @Put('today')
  @RequirePermissions(Permission.BlockingWrite)
  @ApiBody({ schema: openApiSchema(todayBlockingUpdateSchema) })
  @ApiOkResponse({ schema: openApiSchema(todayBlockingSchema) })
  @ApiBadRequestResponse({ schema: inputErrorSchema })
  @ApiUnprocessableEntityResponse({ description: 'Overlapping slots', schema: scheduleErrorSchema })
  replaceToday(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const input = todayBlockingUpdateSchema.safeParse(body);
    if (!input.success) {
      const issues = input.error.issues.flatMap(({ path, message }) => {
        if (path[0] !== 'slots' || typeof path[1] !== 'number') return [];
        return [{ index: path[1], field: typeof path[2] === 'string' ? path[2] : 'startMinute', message }];
      });
      throw new BadRequestException({ statusCode: 400, message: 'Dữ liệu Blocking hôm nay không hợp lệ.', issues });
    }
    return this.today.replace(user.userId, input.data);
  }

  @Delete('today')
  @RequirePermissions(Permission.BlockingWrite)
  @ApiOkResponse({ schema: openApiSchema(todayBlockingSchema), description: 'Reset to the default schedule' })
  resetToday(@CurrentUser() user: SessionUser) {
    return this.today.reset(user.userId);
  }

  @Get('week')
  @ApiOkResponse({ schema: openApiSchema(blockingWeekSchema) })
  readWeek(@CurrentUser() user: SessionUser) {
    return this.blocking.readWeek(user.userId);
  }

  @Put('week/:weekday')
  @RequirePermissions(Permission.BlockingWrite)
  @ApiParam({ name: 'weekday', schema: openApiSchema(blockingWeekdaySchema) })
  @ApiBody({ schema: openApiSchema(blockingDayUpdateSchema) })
  @ApiOkResponse({ schema: openApiSchema(blockingDaySchema) })
  @ApiBadRequestResponse({ description: 'Invalid weekday or day data', schema: inputErrorSchema })
  @ApiUnprocessableEntityResponse({ description: 'Overlapping slots', schema: inputErrorSchema })
  @ApiConflictResponse({ description: 'Stale weekday revision' })
  replaceDay(@Param('weekday') value: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const weekday = blockingWeekdaySchema.safeParse(/^[1-7]$/.test(value) ? Number(value) : value);
    if (!weekday.success) throw new BadRequestException('Chọn thứ từ 1 đến 7.');

    const input = blockingDayUpdateSchema.safeParse(body);
    if (!input.success) {
      const issues = input.error.issues.flatMap(({ path, message }) => {
        if (path[0] !== 'slots' || typeof path[1] !== 'number') return [];
        const issue = blockingRowIssueSchema.safeParse({ index: path[1], field: path[2] ?? 'startMinute', message });
        return issue.success ? [issue.data] : [];
      });
      throw new BadRequestException({ statusCode: 400, message: 'Dữ liệu cấu hình Blocking không hợp lệ.', issues });
    }

    return this.blocking.replaceDay(user.userId, weekday.data, input.data);
  }

  @Get('schedule')
  @ApiOkResponse({ schema: openApiSchema(blockingScheduleSchema) })
  readSchedule(@CurrentUser() user: SessionUser) {
    return this.blocking.readSchedule(user.userId);
  }

  @Put('schedule')
  @RequirePermissions(Permission.BlockingWrite)
  @ApiBody({ schema: openApiSchema(blockingScheduleUpdateSchema) })
  @ApiOkResponse({ schema: openApiSchema(blockingScheduleUpdateSchema) })
  @ApiBadRequestResponse({ schema: scheduleErrorSchema })
  @ApiUnprocessableEntityResponse({ schema: scheduleErrorSchema })
  @ApiConflictResponse({ description: 'Stale weekday revision' })
  replaceSchedule(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const input = blockingScheduleUpdateSchema.safeParse(body);
    if (!input.success) {
      const supplied = z.object({ days: z.array(z.unknown()) }).safeParse(body);
      const issues = input.error.issues.flatMap(({ path, message }) => {
        if (!supplied.success || typeof path[1] !== 'number' ||
          path[2] !== 'slots' || typeof path[3] !== 'number') return [];
        const day = z.object({ weekday: blockingWeekdaySchema }).safeParse(supplied.data.days[path[1]]);
        if (!day.success) return [];
        const issue = blockingScheduleIssueSchema.safeParse({
          weekday: day.data.weekday, index: path[3], field: path[4] ?? 'startMinute', message,
        });
        return issue.success ? [issue.data] : [];
      });
      throw new BadRequestException({ statusCode: 400, message: 'Dữ liệu cấu hình Blocking không hợp lệ.', issues });
    }
    return this.blocking.replaceSchedule(user.userId, input.data);
  }

  @Put('schedule/import')
  @RequirePermissions(Permission.BlockingWrite)
  @ApiBody({ schema: openApiSchema(blockingImportSchema) })
  @ApiOkResponse({ schema: openApiSchema(blockingImportResultSchema) })
  @ApiBadRequestResponse({ description: 'Invalid import data' })
  @ApiUnprocessableEntityResponse({ schema: scheduleErrorSchema })
  @ApiConflictResponse({ description: 'Stale weekday revision or duplicate block code or name' })
  importSchedule(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    const input = blockingImportSchema.safeParse(body);
    if (!input.success) throw new BadRequestException(input.error.issues[0].message);
    return this.blocking.importSchedule(user.userId, input.data);
  }

  @Get('blocks')
  @ApiOkResponse({ schema: openApiSchema(z.array(blockSchema)) })
  readBlocks(@CurrentUser() user: SessionUser) {
    return this.blocking.readBlocks(user.userId);
  }

  @Post('blocks')
  @RequirePermissions(Permission.BlockingWrite)
  @ApiBody({ schema: openApiSchema(blockCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(blockSchema) })
  @ApiBadRequestResponse({ description: 'Invalid block data' })
  @ApiConflictResponse({ description: 'Duplicate block code or name' })
  createBlock(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.blocking.createBlock(user.userId, parseBlock(body));
  }

  @Put('blocks/:id')
  @RequirePermissions(Permission.BlockingWrite)
  @ApiParam({ name: 'id', schema: openApiSchema(z.uuid()) })
  @ApiBody({ schema: openApiSchema(blockCreateSchema) })
  @ApiOkResponse({ schema: openApiSchema(blockSchema) })
  @ApiBadRequestResponse({ description: 'Invalid block data' })
  @ApiNotFoundResponse({ description: 'Block is unavailable in the account' })
  @ApiConflictResponse({ description: 'Duplicate block code or name' })
  updateBlock(@Param('id', blockIdPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.blocking.updateBlock(user.userId, id, parseBlock(body));
  }

  @Delete('blocks/:id')
  @RequirePermissions(Permission.BlockingWrite)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'id', schema: openApiSchema(z.uuid()) })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Block is unavailable in the account' })
  @ApiConflictResponse({ description: 'Block is in use by the weekly schedule' })
  deleteBlock(@Param('id', blockIdPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.blocking.deleteBlock(user.userId, id);
  }
}
