import { BadRequestException, Body, Controller, Get, Param, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiForbiddenResponse,
  ApiOkResponse, ApiParam, ApiTags, ApiUnauthorizedResponse, ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import {
  blockingDaySchema, blockingDayUpdateSchema, blockingRowIssueSchema, blockingWeekdaySchema,
  blockingWeekSchema, Permission, type SessionUser,
} from '@jkp/contracts';
import { z } from 'zod';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { openApiSchema } from '../../http/openapi-schema';
import { BlockingService } from './blocking.service';

const inputErrorSchema = openApiSchema(z.object({
  statusCode: z.int(),
  message: z.string(),
  issues: z.array(blockingRowIssueSchema).optional(),
}));

@ApiTags('Batching & Blocking')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@RequirePermissions(Permission.BlockingRead)
@Controller('blocking/week')
export class BlockingController {
  constructor(private readonly blocking: BlockingService) {}

  @Get()
  @ApiOkResponse({ schema: openApiSchema(blockingWeekSchema) })
  readWeek(@CurrentUser() user: SessionUser) {
    return this.blocking.readWeek(user.userId);
  }

  @Put(':weekday')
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
}
