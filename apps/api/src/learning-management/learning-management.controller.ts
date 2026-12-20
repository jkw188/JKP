import { BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  learningReviewResultSchema, learningReviewSchema, learningScheduleSchema,
  learningSessionCreateSchema, learningSessionSchema, learningSessionUpdateSchema,
  lessonCreateSchema, lessonDtoSchema, lessonUpdateSchema, Permission, roadmapCreateSchema, roadmapDetailSchema,
  roadmapDtoSchema, roadmapListQuerySchema, roadmapListSchema, roadmapQuarterProjectsSchema, roadmapUpdateSchema,
  subjectCreateSchema, subjectDetailSchema, subjectDtoSchema, subjectUpdateSchema, type SessionUser,
} from '@jkp/contracts';
import { z, type ZodType } from 'zod';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiSchema } from '../http/openapi-schema';
import { LearningManagementService } from './learning-management.service';
import { LearningScheduleService } from './learning-schedule.service';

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
  constructor(private readonly learning: LearningManagementService, private readonly schedule: LearningScheduleService) {}

  @Get('quarter-projects')
  @ApiOkResponse({ schema: openApiSchema(roadmapQuarterProjectsSchema) })
  listQuarterProjects(@CurrentUser() user: SessionUser) {
    return this.learning.listQuarterProjects(user.userId);
  }

  @Get('roadmaps')
  @ApiQuery({ name: 'quarterProjectId', required: false, schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(roadmapListSchema) })
  listRoadmaps(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    const { quarterProjectId } = validateInput(roadmapListQuerySchema, query);
    return this.learning.listRoadmaps(user.userId, quarterProjectId);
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

  @Put('roadmaps/:roadmapId/quarter-projects/:quarterProjectId')
  @RequirePermissions(Permission.LearningWrite)
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiParam({ name: 'quarterProjectId', schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(roadmapDtoSchema) })
  @ApiNotFoundResponse(missingItem)
  linkQuarterProject(
    @Param('roadmapId', idPipe) roadmapId: string,
    @Param('quarterProjectId', idPipe) quarterProjectId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.learning.linkQuarterProject(user.userId, roadmapId, quarterProjectId);
  }

  @Delete('roadmaps/:roadmapId/quarter-projects/:quarterProjectId')
  @RequirePermissions(Permission.LearningWrite)
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiParam({ name: 'quarterProjectId', schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(roadmapDtoSchema) })
  @ApiNotFoundResponse(missingItem)
  unlinkQuarterProject(
    @Param('roadmapId', idPipe) roadmapId: string,
    @Param('quarterProjectId', idPipe) quarterProjectId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.learning.unlinkQuarterProject(user.userId, roadmapId, quarterProjectId);
  }

  @Get('roadmaps/:roadmapId/sessions')
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(learningScheduleSchema) })
  @ApiNotFoundResponse(missingItem)
  getSchedule(@Param('roadmapId', idPipe) roadmapId: string, @CurrentUser() user: SessionUser) {
    return this.schedule.getSchedule(user.userId, roadmapId);
  }

  @Post('roadmaps/:roadmapId/sessions')
  @RequirePermissions(Permission.LearningWrite)
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiBody({ schema: openApiSchema(learningSessionCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(learningSessionSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiNotFoundResponse(missingItem)
  @ApiConflictResponse()
  createSession(@Param('roadmapId', idPipe) roadmapId: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.schedule.createSession(user.userId, roadmapId, validateInput(learningSessionCreateSchema, body));
  }

  @Patch('roadmaps/:roadmapId/sessions/:sessionId')
  @RequirePermissions(Permission.LearningWrite)
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiParam({ name: 'sessionId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(learningSessionUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: openApiSchema(learningSessionSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiNotFoundResponse(missingItem)
  @ApiConflictResponse()
  updateSession(@Param('roadmapId', idPipe) roadmapId: string, @Param('sessionId', idPipe) id: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.schedule.updateSession(user.userId, roadmapId, id, validateInput(learningSessionUpdateSchema, body));
  }

  @Post('roadmaps/:roadmapId/sessions/:sessionId/review')
  @RequirePermissions(Permission.LearningWrite)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiParam({ name: 'sessionId', schema: uuid })
  @ApiBody({ schema: openApiSchema(learningReviewSchema) })
  @ApiOkResponse({ schema: openApiSchema(learningReviewResultSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiNotFoundResponse(missingItem)
  @ApiConflictResponse()
  rateSession(@Param('roadmapId', idPipe) roadmapId: string, @Param('sessionId', idPipe) id: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.schedule.rateSession(user.userId, roadmapId, id, validateInput(learningReviewSchema, body));
  }

  @Post('roadmaps/:roadmapId/sessions/:sessionId/review-preview')
  @RequirePermissions(Permission.LearningWrite)
  @HttpCode(HttpStatus.OK)
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiParam({ name: 'sessionId', schema: uuid })
  @ApiBody({ schema: openApiSchema(learningReviewSchema) })
  @ApiOkResponse({ schema: openApiSchema(learningReviewResultSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiNotFoundResponse(missingItem)
  @ApiConflictResponse()
  previewReview(@Param('roadmapId', idPipe) roadmapId: string, @Param('sessionId', idPipe) id: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.schedule.previewReview(user.userId, roadmapId, id, validateInput(learningReviewSchema, body));
  }

  @Delete('roadmaps/:roadmapId/sessions/:sessionId')
  @RequirePermissions(Permission.LearningWrite)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiParam({ name: 'sessionId', schema: uuid })
  @ApiNoContentResponse()
  @ApiNotFoundResponse(missingItem)
  deleteSession(@Param('roadmapId', idPipe) roadmapId: string, @Param('sessionId', idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.schedule.deleteSession(user.userId, roadmapId, id);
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

  @Post('roadmaps/:roadmapId/lessons')
  @RequirePermissions(Permission.LearningWrite)
  @ApiParam({ name: 'roadmapId', schema: uuid })
  @ApiBody({ schema: openApiSchema(lessonCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(lessonDtoSchema) })
  @ApiBadRequestResponse({ schema: invalidInput })
  @ApiNotFoundResponse(missingItem)
  createRoadmapLesson(@Param('roadmapId', idPipe) id: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.learning.createRoadmapLesson(user.userId, id, validateInput(lessonCreateSchema, body));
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
