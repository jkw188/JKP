import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe,
  Patch, Post, Put, Query, Res,
} from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse,
  ApiForbiddenResponse, ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiQuery, ApiResponse, ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  actionLogCreateSchema, actionLogDtoSchema, actionLogInputErrorSchema, actionLogListSchema, actionLogQuerySchema,
  actionLogUpdateSchema, actionLogRegistrationInputSchema, actionLogRegistrationSchema, actionLogProjectsSchema,
  actionLogCustomFieldInputSchema, actionLogUnlinkQuerySchema, featureAccessErrorSchema, Permission, type SessionUser,
} from '@jkp/contracts';
import type { Response } from 'express';
import type { ZodType } from 'zod';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiListSchema, openApiSchema } from '../http/openapi-schema';
import { ActionLogsService } from './action-logs.service';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const queryFields = actionLogQuerySchema.shape;
const ApiFeatureLocked = () => ApiResponse({
  status: HttpStatus.LOCKED,
  description: 'FEATURE_LOCKED when Action Log is read-only',
  schema: openApiSchema(featureAccessErrorSchema),
});

function validateLogInput<T>(schema: ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new BadRequestException({
    statusCode: 400,
    message: 'Thông tin Action Log không hợp lệ.',
    issues: parsed.error.issues.map(({ path, message }) => ({ field: path.join('.'), message })),
  });
}

@ApiTags('Action Log')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission or FEATURE_DISABLED when Action Log is disabled' })
@ApiBadRequestResponse({ description: 'Invalid Action Log input', schema: openApiSchema(actionLogInputErrorSchema) })
@ApiNotFoundResponse({ description: 'Action or log not found in the account' })
@RequirePermissions(Permission.ActionPlanRead, Permission.ActionLogRead)
@Controller('action-logs')
export class ActionLogsController {
  constructor(private readonly logs: ActionLogsService) {}

  @Get('registrations')
  @ApiQuery({ name: 'quarterProjectId', required: false, schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({ schema: openApiListSchema(actionLogRegistrationSchema) })
  async listRegistrations(@Query('quarterProjectId') quarterProjectId: string | undefined, @CurrentUser() user: SessionUser) {
    return { items: await this.logs.listRegistrations(user.userId, quarterProjectId) };
  }

  @Get('projects')
  @ApiOkResponse({ schema: openApiSchema(actionLogProjectsSchema) })
  listProjects(@CurrentUser() user: SessionUser) {
    return this.logs.listProjects(user.userId);
  }

  @Put('registrations/:actionId')
  @RequirePermissions(Permission.ActionLogWrite)
  @ApiFeatureLocked()
  @ApiBody({ schema: openApiSchema(actionLogRegistrationInputSchema) })
  @ApiOkResponse({ schema: openApiSchema(actionLogRegistrationSchema) })
  register(@Param('actionId', idPipe) actionId: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { quarterProjectId } = validateLogInput(actionLogRegistrationInputSchema, body);
    return this.logs.register(user.userId, actionId, quarterProjectId);
  }

  @Delete('registrations/:actionId')
  @RequirePermissions(Permission.ActionLogWrite)
  @ApiFeatureLocked()
  @ApiQuery({ name: 'quarterProjectId', required: true, schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'scope', required: true, enum: ['CURRENT_QUARTER', 'FROM_CURRENT_TO_END'] })
  unregister(
    @Param('actionId', idPipe) actionId: string,
    @Query() query: unknown,
    @CurrentUser() user: SessionUser,
  ) {
    const { quarterProjectId, scope } = validateLogInput(actionLogUnlinkQuerySchema, query);
    return this.logs.unregister(user.userId, actionId, quarterProjectId, scope);
  }

  @Post('registrations/:actionId/fields')
  @RequirePermissions(Permission.ActionLogWrite)
  @ApiFeatureLocked()
  @ApiBody({ schema: openApiSchema(actionLogCustomFieldInputSchema) })
  addField(@Param('actionId', idPipe) actionId: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const { label } = validateLogInput(actionLogCustomFieldInputSchema, body);
    return this.logs.addField(user.userId, actionId, label);
  }

  @Get()
  @ApiQuery({ name: 'actionId', required: false, schema: openApiSchema(queryFields.actionId.unwrap()) })
  @ApiQuery({ name: 'from', required: false, schema: openApiSchema(queryFields.from.unwrap()) })
  @ApiQuery({ name: 'to', required: false, schema: openApiSchema(queryFields.to.unwrap()) })
  @ApiQuery({ name: 'category', required: false, schema: openApiSchema(queryFields.category.unwrap()) })
  @ApiQuery({ name: 'cursor', required: false, schema: openApiSchema(queryFields.cursor.unwrap()) })
  @ApiOkResponse({ schema: openApiSchema(actionLogListSchema) })
  list(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.logs.list(user.userId, validateLogInput(actionLogQuerySchema, query));
  }

  @Post()
  @RequirePermissions(Permission.ActionLogWrite)
  @ApiBody({ schema: openApiSchema(actionLogCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(actionLogDtoSchema) })
  @ApiOkResponse({ description: 'Idempotent replay of an existing log', schema: openApiSchema(actionLogDtoSchema) })
  @ApiConflictResponse({ description: 'Request ID already used with different input' })
  @ApiFeatureLocked()
  async create(@Body() body: unknown, @CurrentUser() user: SessionUser, @Res({ passthrough: true }) response: Response) {
    const { log, created } = await this.logs.create(user.userId, validateLogInput(actionLogCreateSchema, body));
    response.status(created ? HttpStatus.CREATED : HttpStatus.OK);
    return log;
  }

  @Get(':id')
  @ApiOkResponse({ schema: openApiSchema(actionLogDtoSchema) })
  read(@Param('id', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.logs.read(user.userId, id);
  }

  @Patch(':id')
  @RequirePermissions(Permission.ActionLogWrite)
  @ApiBody({ schema: { ...openApiSchema(actionLogUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(actionLogDtoSchema) })
  @ApiFeatureLocked()
  update(@Param('id', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.logs.update(user.userId, id, validateLogInput(actionLogUpdateSchema, body));
  }

  @Delete(':id')
  @RequirePermissions(Permission.ActionLogWrite)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  @ApiFeatureLocked()
  remove(@Param('id', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.logs.remove(user.userId, id);
  }
}
