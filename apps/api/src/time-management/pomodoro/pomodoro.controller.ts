import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse,
  ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Permission, calendarDateSchema, pomodoroBlockRefSchema, pomodoroBlocksUpdateSchema, pomodoroCommandSchema,
  pomodoroDaySchema, pomodoroHistoryQuerySchema, pomodoroStartSchema, pomodoroTimerSchema,
  pomodoroTrackingQuerySchema, pomodoroTrackingSchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { openApiListSchema, openApiSchema } from '../../http/openapi-schema';
import { validate } from '../../http/validation';
import { PomodoroService } from './pomodoro.service';

@ApiTags('Pomodoro')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@RequirePermissions(Permission.PomodoroRead)
@Controller('pomodoro')
export class PomodoroController {
  constructor(private readonly pomodoro: PomodoroService) {}

  @Get('blocks')
  @ApiOkResponse({ schema: openApiListSchema(pomodoroBlockRefSchema) })
  async blocks(@CurrentUser() user: SessionUser) {
    return { items: await this.pomodoro.listBlocks(user.userId) };
  }

  @Get('timer')
  @ApiOkResponse({ schema: openApiSchema(pomodoroTimerSchema) })
  timer(@CurrentUser() user: SessionUser) {
    return this.pomodoro.readTimer(user.userId);
  }

  @Post('timer/heartbeat')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(Permission.PomodoroWrite)
  @ApiOkResponse({
    schema: openApiSchema(pomodoroTimerSchema),
    description: 'Reports an open tab; running focus pauses when no tab has reported for a while',
  })
  heartbeat(@CurrentUser() user: SessionUser) {
    return this.pomodoro.heartbeat(user.userId);
  }

  @Get('sessions')
  @ApiQuery({ name: 'date', required: false, schema: openApiSchema(calendarDateSchema) })
  @ApiOkResponse({ schema: openApiSchema(pomodoroDaySchema) })
  @ApiBadRequestResponse({ description: 'Invalid history date' })
  history(@CurrentUser() user: SessionUser, @Query() query: unknown) {
    return this.pomodoro.readDay(user.userId, validate(pomodoroHistoryQuerySchema, query).date);
  }

  @Get('tracking')
  @ApiQuery({ name: 'from', required: false, schema: openApiSchema(calendarDateSchema) })
  @ApiQuery({ name: 'to', required: false, schema: openApiSchema(calendarDateSchema) })
  @ApiOkResponse({ schema: openApiSchema(pomodoroTrackingSchema) })
  @ApiBadRequestResponse({ description: 'Invalid tracking date range' })
  tracking(@CurrentUser() user: SessionUser, @Query() query: unknown) {
    return this.pomodoro.readTracking(user.userId, validate(pomodoroTrackingQuerySchema, query));
  }

  @Post('sessions')
  @RequirePermissions(Permission.PomodoroWrite)
  @ApiBody({ schema: openApiSchema(pomodoroStartSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(pomodoroTimerSchema) })
  @ApiBadRequestResponse({ description: 'Invalid session input' })
  @ApiConflictResponse({ description: 'An active session exists or the requested phase is no longer current' })
  start(@CurrentUser() user: SessionUser, @Body() body: unknown) {
    return this.pomodoro.start(user.userId, validate(pomodoroStartSchema, body));
  }

  @Patch('sessions/:id/blocks')
  @RequirePermissions(Permission.PomodoroWrite)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: openApiSchema(pomodoroBlocksUpdateSchema) })
  @ApiOkResponse({ schema: openApiSchema(pomodoroTimerSchema) })
  @ApiBadRequestResponse({ description: 'Invalid block selection' })
  @ApiNotFoundResponse({ description: 'Session not found in the account' })
  updateBlocks(
    @CurrentUser() user: SessionUser,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) id: string,
    @Body() body: unknown,
  ) {
    return this.pomodoro.updateSessionBlocks(
      user.userId,
      id.toLowerCase(),
      validate(pomodoroBlocksUpdateSchema, body).blockIds,
    );
  }

  @Post('sessions/:id/:command')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(Permission.PomodoroWrite)
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiParam({ name: 'command', schema: openApiSchema(pomodoroCommandSchema) })
  @ApiOkResponse({ schema: openApiSchema(pomodoroTimerSchema) })
  @ApiBadRequestResponse({ description: 'Invalid command' })
  @ApiNotFoundResponse({ description: 'Session not found in the account' })
  @ApiConflictResponse({ description: 'Command is invalid for the current session state' })
  command(
    @CurrentUser() user: SessionUser,
    @Param('id', new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND })) id: string,
    @Param('command') command: string,
  ) {
    return this.pomodoro.command(user.userId, id.toLowerCase(), validate(pomodoroCommandSchema, command));
  }
}
