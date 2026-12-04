import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  milestoneCreateSchema, milestoneDtoSchema, milestoneListSchema, milestoneUpdateSchema, Permission, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { MilestonesService } from './milestones.service';
import { invalidProjectInputSchema, projectIdPipe, uuid, validateProjectInput } from './project-management.http';

@ApiTags('Project Management')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Phiên không hợp lệ.' })
@ApiForbiddenResponse({ description: 'Thiếu quyền dự án.' })
@ApiParam({ name: 'projectId', schema: uuid })
@ApiNotFoundResponse({ description: 'Dự án hoặc mốc không khả dụng.' })
@RequirePermissions(Permission.ProjectRead)
@Controller('projects/:projectId/milestones')
export class MilestonesController {
  constructor(private readonly milestones: MilestonesService) {}

  @Get()
  @ApiOkResponse({ schema: openApiSchema(milestoneListSchema) })
  list(@Param('projectId', projectIdPipe) projectId: string, @CurrentUser() user: SessionUser) {
    return this.milestones.list(user.userId, projectId);
  }

  @Post()
  @RequirePermissions(Permission.ProjectWrite)
  @ApiBody({ schema: openApiSchema(milestoneCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(milestoneDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  create(
    @Param('projectId', projectIdPipe) projectId: string, @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.milestones.create(user.userId, projectId, validateProjectInput(milestoneCreateSchema, body));
  }

  @Patch(':milestoneId')
  @RequirePermissions(Permission.ProjectWrite)
  @ApiParam({ name: 'milestoneId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(milestoneUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(milestoneDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidProjectInputSchema })
  update(
    @Param('projectId', projectIdPipe) projectId: string, @Param('milestoneId', projectIdPipe) milestoneId: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.milestones.update(user.userId, projectId, milestoneId, validateProjectInput(milestoneUpdateSchema, body));
  }
}
