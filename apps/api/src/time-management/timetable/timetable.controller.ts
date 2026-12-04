import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse,
  ApiForbiddenResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiQuery, ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Permission, timetableCreateSchema, timetableInputErrorSchema, timetableItemSchema, timetableQuerySchema,
  timetableUpdateSchema, timetableWeekSchema, timetableWeekStartSchema, type SessionUser,
} from '@jkp/contracts';
import type { Response } from 'express';
import { CurrentUser, RequirePermissions } from '../../auth/auth.decorators';
import { openApiSchema } from '../../http/openapi-schema';
import { TimetableService } from './timetable.service';
import { validateTimetableInput } from './timetable-validation';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const itemResponse = { schema: openApiSchema(timetableItemSchema) };
const inputError = { schema: openApiSchema(timetableInputErrorSchema) };
const missingItem = { description: 'Item is unavailable in the account' };

@ApiTags('Timetable')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@RequirePermissions(Permission.TimetableRead)
@Controller('timetable')
export class TimetableController {
  constructor(private readonly timetable: TimetableService) {}

  @Get()
  @ApiQuery({
    name: 'weekStart', required: false, description: 'Local Monday. Defaults to the current week.',
    schema: openApiSchema(timetableWeekStartSchema),
  })
  @ApiOkResponse({
    description: 'Monday–Sunday. Blocking slots require blocking:read.',
    schema: openApiSchema(timetableWeekSchema),
  })
  @ApiBadRequestResponse(inputError)
  read(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { weekStart } = validateTimetableInput(timetableQuerySchema, query);
    return this.timetable.readWeek(user.userId, weekStart, user.permissions.includes(Permission.BlockingRead));
  }

  @Post('items')
  @RequirePermissions(Permission.TimetableWrite)
  @ApiBody({ schema: openApiSchema(timetableCreateSchema) })
  @ApiCreatedResponse(itemResponse)
  @ApiOkResponse({ ...itemResponse, description: 'Existing item for an identical creation request' })
  @ApiBadRequestResponse(inputError)
  @ApiNotFoundResponse(missingItem)
  @ApiConflictResponse({ description: 'Request ID was already used with a different payload' })
  async create(@Body() body: unknown, @CurrentUser() user: SessionUser, @Res({ passthrough: true }) response: Response) {
    const input = validateTimetableInput(timetableCreateSchema, body);
    const { item, created } = await this.timetable.create(user.userId, input);
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return item;
  }

  @Patch('items/:id')
  @RequirePermissions(Permission.TimetableWrite)
  @ApiBody({ schema: { ...openApiSchema(timetableUpdateSchema), minProperties: 1 } })
  @ApiOkResponse(itemResponse)
  @ApiBadRequestResponse(inputError)
  @ApiNotFoundResponse(missingItem)
  update(@Param('id', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const input = validateTimetableInput(timetableUpdateSchema, body);
    return this.timetable.update(user.userId, id, input);
  }

  @Delete('items/:id')
  @RequirePermissions(Permission.TimetableWrite)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiNotFoundResponse(missingItem)
  remove(@Param('id', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.timetable.remove(user.userId, id);
  }
}
