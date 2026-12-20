import {
  Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Patch, Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse,
  ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Permission, quarterProjectCreateSchema, quarterProjectDtoSchema, quarterProjectUpdateSchema,
  type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiListSchema, openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { QuarterProjectsService } from './quarter-projects.service';

const projectIdPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const projectSchema = openApiSchema(quarterProjectDtoSchema);

@ApiTags('Quarter projects')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@RequirePermissions(Permission.QuarterProjectRead)
@Controller('quarter-projects')
export class QuarterProjectsController {
  constructor(private readonly projects: QuarterProjectsService) {}

  @Get()
  @ApiOkResponse({ schema: openApiListSchema(quarterProjectDtoSchema) })
  async list(@CurrentUser() user: SessionUser) {
    return { items: await this.projects.list(user.userId) };
  }

  @Get('fields')
  async fields(@CurrentUser() user: SessionUser) {
    return { items: await this.projects.listFields(user.userId) };
  }

  @Post()
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiBody({ schema: openApiSchema(quarterProjectCreateSchema) })
  @ApiCreatedResponse({ schema: projectSchema })
  @ApiBadRequestResponse({ description: 'Invalid input or non-quarter period' })
  @ApiNotFoundResponse({ description: 'Period not found in the account' })
  @ApiConflictResponse({ description: 'Project code already used in the account' })
  create(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.projects.create(user.userId, validate(quarterProjectCreateSchema, body));
  }

  @Post(':projectId/link')
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiBody({ schema: openApiSchema(quarterProjectCreateSchema) })
  @ApiCreatedResponse({ schema: projectSchema })
  link(@Param('projectId', projectIdPipe) projectId: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.projects.link(user.userId, projectId, validate(quarterProjectCreateSchema, body));
  }

  @Get(':projectId')
  @ApiParam({ name: 'projectId', schema: { type: 'string', format: 'uuid' } })
  @ApiOkResponse({ schema: projectSchema })
  @ApiNotFoundResponse({ description: 'Project not found in the account' })
  get(@Param('projectId', projectIdPipe) projectId: string, @CurrentUser() user: SessionUser) {
    return this.projects.get(user.userId, projectId);
  }

  @Patch(':projectId')
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiParam({ name: 'projectId', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: { ...openApiSchema(quarterProjectUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: projectSchema })
  @ApiBadRequestResponse({ description: 'Invalid input or non-quarter period' })
  @ApiNotFoundResponse({ description: 'Project or period not found in the account' })
  @ApiConflictResponse({ description: 'Project code already used in the account' })
  update(
    @Param('projectId', projectIdPipe) projectId: string, @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.projects.update(user.userId, projectId, validate(quarterProjectUpdateSchema, body));
  }
}
