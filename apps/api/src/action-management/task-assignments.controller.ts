import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from "@nestjs/swagger";
import {
  completedTaskAssignmentPageSchema,
  completedTaskAssignmentsQuerySchema,
  defaultTaskPageSize,
  maxTaskPageSize,
  Permission,
  taskAssignmentCreateSchema,
  taskAssignmentDtoSchema,
  taskAssignmentPageSchema,
  taskAssignmentsQuerySchema,
  taskAssignmentSummarySchema,
  taskAssignmentUpdateSchema,
  taskPriorityGroupSchema,
  type SessionUser,
} from "@jkp/contracts";
import type { ZodType } from "zod";
import { CurrentUser, RequirePermissions } from "../auth/auth.decorators";
import { openApiSchema } from "../http/openapi-schema";
import { validate } from "../http/validation";
import { TaskAssignmentsService } from "./task-assignments.service";

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const uuid = { type: "string", format: "uuid" } as const;

function validateTask<T>(schema: ZodType<T>, body: unknown): T {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue.path[0];
  const message =
    field === "dueDate"
      ? "Nhập hạn hợp lệ theo định dạng YYYY-MM-DD."
      : typeof field === "string"
        ? issue.message
        : "Thông tin nhập không hợp lệ.";
  throw new BadRequestException({ statusCode: 400, message, field });
}

@ApiTags("Task Assignment")
@ApiCookieAuth("session")
@ApiUnauthorizedResponse({ description: "Invalid session" })
@ApiForbiddenResponse({ description: "Missing required permission" })
@RequirePermissions(Permission.TaskAssignmentRead)
@Controller("task-assignments")
export class TaskAssignmentsController {
  constructor(private readonly tasks: TaskAssignmentsService) {}

  @Get()
  @ApiQuery({
    name: "priorityGroup",
    enum: taskPriorityGroupSchema.options,
    required: true,
  })
  @ApiQuery({ name: "cursor", type: String, required: false })
  @ApiQuery({
    name: "pageSize",
    required: false,
    schema: {
      type: "integer",
      minimum: 1,
      maximum: maxTaskPageSize,
      default: defaultTaskPageSize,
    },
  })
  @ApiOkResponse({ schema: openApiSchema(taskAssignmentPageSchema) })
  @ApiBadRequestResponse({ description: "Invalid pagination query" })
  list(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.tasks.list(
      user.userId,
      validate(taskAssignmentsQuerySchema, query),
    );
  }

  @Get("summary")
  @ApiOkResponse({ schema: openApiSchema(taskAssignmentSummarySchema) })
  summary(@CurrentUser() user: SessionUser) {
    return this.tasks.summary(user.userId);
  }

  @Get("completed")
  @ApiQuery({ name: "cursor", type: String, required: false })
  @ApiQuery({
    name: "pageSize",
    required: false,
    schema: {
      type: "integer",
      minimum: 1,
      maximum: maxTaskPageSize,
      default: defaultTaskPageSize,
    },
  })
  @ApiOkResponse({ schema: openApiSchema(completedTaskAssignmentPageSchema) })
  @ApiBadRequestResponse({ description: "Invalid pagination query" })
  listCompleted(@Query() query: unknown, @CurrentUser() user: SessionUser) {
    return this.tasks.listCompleted(
      user.userId,
      validate(completedTaskAssignmentsQuerySchema, query),
    );
  }

  @Get(":id")
  @ApiParam({ name: "id", schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(taskAssignmentDtoSchema) })
  @ApiNotFoundResponse({ description: "Open task not found in the account" })
  getOpen(@Param("id", idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.tasks.getOpen(user.userId, id);
  }

  @Post()
  @RequirePermissions(Permission.TaskAssignmentWrite)
  @ApiBody({ schema: openApiSchema(taskAssignmentCreateSchema) })
  @ApiCreatedResponse({ schema: openApiSchema(taskAssignmentDtoSchema) })
  @ApiBadRequestResponse({ description: "Invalid task fields" })
  create(@Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.tasks.create(
      user.userId,
      validateTask(taskAssignmentCreateSchema, body),
    );
  }

  @Patch(":id")
  @RequirePermissions(Permission.TaskAssignmentWrite)
  @ApiParam({ name: "id", schema: uuid })
  @ApiBody({
    schema: {
      ...openApiSchema(taskAssignmentUpdateSchema),
      minProperties: 1
    },
  })
  @ApiOkResponse({ schema: openApiSchema(taskAssignmentDtoSchema) })
  @ApiBadRequestResponse({ description: "Invalid task fields" })
  @ApiNotFoundResponse({ description: "Task not found in the account" })
  @ApiConflictResponse({ description: "Task already completed" })
  update(
    @Param("id", idPipe) id: string,
    @Body() body: unknown,
    @CurrentUser() user: SessionUser,
  ) {
    return this.tasks.update(
      user.userId,
      id,
      validateTask(taskAssignmentUpdateSchema, body),
    );
  }

  @Put(":id/completion")
  @RequirePermissions(Permission.TaskAssignmentWrite)
  @ApiParam({ name: "id", schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(taskAssignmentDtoSchema) })
  @ApiNotFoundResponse({ description: "Task not found in the account" })
  complete(@Param("id", idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.tasks.complete(user.userId, id);
  }

  @Delete(":id/completion")
  @RequirePermissions(Permission.TaskAssignmentWrite)
  @ApiParam({ name: "id", schema: uuid })
  @ApiOkResponse({ schema: openApiSchema(taskAssignmentDtoSchema) })
  @ApiNotFoundResponse({ description: "Task not found in the account" })
  restore(@Param("id", idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.tasks.restore(user.userId, id);
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(Permission.TaskAssignmentWrite)
  @ApiParam({ name: "id", schema: uuid })
  @ApiNoContentResponse({ description: "Task deleted" })
  @ApiNotFoundResponse({ description: "Task not found in the account" })
  remove(@Param("id", idPipe) id: string, @CurrentUser() user: SessionUser) {
    return this.tasks.remove(user.userId, id);
  }
}
