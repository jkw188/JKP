import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Permission, productDtoSchema, quarterProductCreateSchema, quarterProductLinkProjectSchema,
  quarterProductProgressDtoSchema, quarterProductProgressSchema, quarterProductsQuerySchema,
  quarterProductUpdateSchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiListSchema, openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { QuarterProductsService } from './quarter-products.service';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const uuid = { type: 'string', format: 'uuid' } as const;
const productSchema = openApiSchema(productDtoSchema);

@ApiTags('Quarter products')
@ApiCookieAuth('session')
@ApiParam({ name: 'projectId', schema: uuid })
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing required permission' })
@ApiNotFoundResponse({ description: 'Project or product not found in scope' })
@ApiBadRequestResponse({ description: 'Invalid input' })
@RequirePermissions(Permission.QuarterProjectRead)
@Controller('quarter-projects/:projectId/products')
export class QuarterProductsController {
  constructor(private readonly products: QuarterProductsService) {}

  @Get()
  @ApiQuery({ name: 'field', type: String, required: false })
  @ApiOkResponse({ schema: openApiListSchema(productDtoSchema) })
  async list(
    @Param('projectId', idPipe) projectId: string, @Query() query: unknown, @CurrentUser() user: SessionUser,
  ) {
    const { field } = validate(quarterProductsQuerySchema, query);
    return { items: await this.products.list(user.userId, projectId, field) };
  }

  @Get(':productId')
  @ApiParam({ name: 'productId', schema: uuid })
  @ApiOkResponse({ schema: productSchema })
  get(
    @Param('projectId', idPipe) projectId: string, @Param('productId', idPipe) productId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.products.get(user.userId, projectId, productId);
  }

  @Post()
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiBody({ schema: openApiSchema(quarterProductCreateSchema) })
  @ApiCreatedResponse({ schema: productSchema })
  create(@Param('projectId', idPipe) projectId: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.products.create(user.userId, projectId, validate(quarterProductCreateSchema, body));
  }

  @Post('link-project')
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiBody({ schema: openApiSchema(quarterProductLinkProjectSchema) })
  @ApiCreatedResponse({ schema: productSchema })
  @ApiConflictResponse({ description: 'Project already linked to this quarter project' })
  linkProject(
    @Param('projectId', idPipe) projectId: string, @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.products.linkProject(user.userId, projectId, validate(quarterProductLinkProjectSchema, body));
  }

  @Patch(':productId')
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiParam({ name: 'productId', schema: uuid })
  @ApiBody({ schema: { ...openApiSchema(quarterProductUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: productSchema })
  update(
    @Param('projectId', idPipe) projectId: string, @Param('productId', idPipe) productId: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.products.update(user.userId, projectId, productId, validate(quarterProductUpdateSchema, body));
  }

  @Patch(':productId/progress')
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiParam({ name: 'productId', schema: uuid })
  @ApiBody({ schema: openApiSchema(quarterProductProgressSchema) })
  @ApiOkResponse({ schema: openApiSchema(quarterProductProgressDtoSchema) })
  updateProgress(
    @Param('projectId', idPipe) projectId: string, @Param('productId', idPipe) productId: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.products.updateProgress(user.userId, projectId, productId, validate(quarterProductProgressSchema, body));
  }

  @Delete(':productId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiParam({ name: 'productId', schema: uuid })
  @ApiNoContentResponse({ description: 'Product removed' })
  remove(
    @Param('projectId', idPipe) projectId: string, @Param('productId', idPipe) productId: string,
    @CurrentUser() user: SessionUser,
  ) {
    return this.products.remove(user.userId, projectId, productId);
  }
}
