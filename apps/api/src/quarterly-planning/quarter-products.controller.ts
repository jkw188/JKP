import {
  Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query,
} from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Permission, productDtoSchema, quarterProductCreateSchema, quarterProductsQuerySchema,
  quarterProductUpdateSchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiListSchema, openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { QuarterProductsService } from './quarter-products.service';

const idPipe = new ParseUUIDPipe({ errorHttpStatusCode: HttpStatus.NOT_FOUND });
const productSchema = openApiSchema(productDtoSchema);

@ApiTags('Quarter products')
@ApiCookieAuth('session')
@ApiParam({ name: 'projectId', schema: { type: 'string', format: 'uuid' } })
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

  @Post()
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiBody({ schema: openApiSchema(quarterProductCreateSchema) })
  @ApiCreatedResponse({ schema: productSchema })
  create(@Param('projectId', idPipe) projectId: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    return this.products.create(user.userId, projectId, validate(quarterProductCreateSchema, body));
  }

  @Patch(':productId')
  @RequirePermissions(Permission.QuarterProjectWrite)
  @ApiParam({ name: 'productId', schema: { type: 'string', format: 'uuid' } })
  @ApiBody({ schema: { ...openApiSchema(quarterProductUpdateSchema), minProperties: 1 } })
  @ApiOkResponse({ schema: productSchema })
  update(
    @Param('projectId', idPipe) projectId: string, @Param('productId', idPipe) productId: string,
    @Body() body: unknown, @CurrentUser() user: SessionUser,
  ) {
    return this.products.update(user.userId, projectId, productId, validate(quarterProductUpdateSchema, body));
  }
}
