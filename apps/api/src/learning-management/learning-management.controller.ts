import { BadRequestException, Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  lessonCreateSchema, lessonDtoSchema, lessonUpdateSchema, Permission, roadmapCreateSchema, roadmapDetailSchema,
  roadmapDtoSchema, roadmapListSchema, roadmapUpdateSchema, subjectCreateSchema, subjectDetailSchema,
  subjectDtoSchema, subjectUpdateSchema, type SessionUser,
} from '@jkp/contracts';
import { z, type ZodType } from 'zod';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { LearningManagementService } from './learning-management.service';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const uuid = { type: 'string', format: 'uuid' } as const;
const invalidInput = openApiSchema(z.object({ statusCode: z.literal(400), message: z.string(), field: z.string().optional() }));
const missingItem = { description: 'Bản ghi không khả dụng trong tài khoản.' };

function validateInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue.path[0] ?? (issue.code === 'unrecognized_keys' ? issue.keys[0] : undefined);
  const message = (typeof issue.path[0] === 'string' || issue.code === 'custom')
    ? issue.message : 'Thông tin nhập không hợp lệ.';
  throw new BadRequestException({ statusCode: 400, message, field });
}

@ApiTags('Learning Management')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Phiên không hợp lệ.' })
@ApiForbiddenResponse({ description: 'Thiếu quyền học tập.' })
@RequirePermissions(Permission.LearningRead)
@Controller('learning')
export class LearningManagementController {
  constructor(private readonly learning: LearningManagementService) {}

  @Get('roadmaps')
  @ApiOkResponse({ schema: openApiSchema(roadmapListSchema) })
  listRoadmaps(@CurrentUser() user: SessionUser) {
    return this.learning.listRoadmaps(user.userId);
  }

  @Post('roadmaps')
  @RequirePermissions(Permission.LearningWrite)
  @ApiBody({ schema: openApiSchema(roadmapCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(roadmapDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  createRoadmap(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.learning.createRoadmap(user.userId, validateInput(roadmapCreateSchema, body));
  }

  @Get('roadmaps/:roadmapId')
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(roadmapDetailSchema) })
  @ApiNotFoundResponse(missingItem)
  getRoadmap(@Param('roadmapId', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.learning.getRoadmap(user.userId, id);
  }

  @Patch('roadmaps/:roadmapId')
  @RequirePermissions(Permission.LearningWrite)
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(roadmapUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(roadmapDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiNotFoundResponse(missingItem)
  updateRoadmap(@Param('roadmapId', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.learning.updateRoadmap(user.userId, id, validateInput(roadmapUpdateSchema, body));
  }

  @Post('roadmaps/:roadmapId/subjects')
  @RequirePermissions(Permission.LearningWrite)
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiBody({ schema: openApiSchema(subjectCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(subjectDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiNotFoundResponse(missingItem)
  createSubject(@Param('roadmapId', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.learning.createSubject(user.userId, id, validateInput(subjectCreateSchema, body));
  }

  @Get('subjects/:subjectId')
  @ApiParam({ name: 'subjectId', schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(subjectDetailSchema) })
  @ApiNotFoundResponse(missingItem)
  getSubject(@Param('subjectId', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.learning.getSubject(user.userId, id);
  }

  @Patch('subjects/:subjectId')
  @RequirePermissions(Permission.LearningWrite)
  @ApiParam({ name: 'subjectId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(subjectUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(subjectDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiNotFoundResponse(missingItem)
  updateSubject(@Param('subjectId', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.learning.updateSubject(user.userId, id, validateInput(subjectUpdateSchema, body));
  }

  @Post('subjects/:subjectId/lessons')
  @RequirePermissions(Permission.LearningWrite)
  @ApiParam({ name: 'subjectId', schema: uuid })
  @ApiBody({ schema: openApiSchema(lessonCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(lessonDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiNotFoundResponse(missingItem)
  createLesson(@Param('subjectId', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.learning.createLesson(user.userId, id, validateInput(lessonCreateSchema, body));
  }

  @Patch('lessons/:lessonId')
  @RequirePermissions(Permission.LearningWrite)
  @ApiParam({ name: 'lessonId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(lessonUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(lessonDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiNotFoundResponse(missingItem)
  updateLesson(@Param('lessonId', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.learning.updateLesson(user.userId, id, validateInput(lessonUpdateSchema, body));
  }
}
