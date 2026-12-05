import { Body, Controller, Get, NotFoundException, Param, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse, ApiBody, ApiConflictResponse, ApiCookieAuth, ApiForbiddenResponse,
  ApiInternalServerErrorResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  Permission, effectiveFeatureSchema, featureCodeSchema, featurePolicySchema, featurePolicyUpdateSchema, type SessionUser,
} from '@jkp/contracts';
import { CurrentUser, RequirePermissions } from '../auth/auth.decorators';
import { openApiListSchema, openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { FeaturePolicyService } from './feature-policy.service';

@ApiTags('Feature Control')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@Controller('features')
export class EffectiveFeaturesController {
  constructor(private readonly policies: FeaturePolicyService) {}

  @Get()
  @ApiOkResponse({ schema: openApiListSchema(effectiveFeatureSchema) })
  async list(@CurrentUser() user: SessionUser) {
    return { items: [await this.policies.actionLogAccess(user)] };
  }
}

@ApiTags('Feature Control')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Invalid session' })
@ApiForbiddenResponse({ description: 'Missing feature control permission' })
@Controller('admin/feature-policies')
export class FeaturePolicyController {
  constructor(private readonly policies: FeaturePolicyService) {}

  @Get()
  @RequirePermissions(Permission.FeatureControlRead)
  @ApiOkResponse({ schema: openApiListSchema(featurePolicySchema) })
  async list() {
    return { items: await this.policies.list() };
  }

  @Put(':code')
  @RequirePermissions(Permission.FeatureControlWrite)
  @ApiParam({ name: 'code', enum: featureCodeSchema.options })
  @ApiBody({ schema: openApiSchema(featurePolicyUpdateSchema) })
  @ApiOkResponse({ schema: openApiSchema(featurePolicySchema) })
  @ApiBadRequestResponse({ description: 'Invalid state or revision' })
  @ApiNotFoundResponse({ description: 'Unknown feature code' })
  @ApiConflictResponse({ description: 'Stale revision for a different state' })
  @ApiInternalServerErrorResponse({ description: 'Unable to save the policy and audit event' })
  update(@Param('code') code: string, @Body() body: unknown, @CurrentUser() user: SessionUser) {
    const feature = featureCodeSchema.safeParse(code);
    if (!feature.success) throw new NotFoundException('Không tìm thấy chức năng.');
    return this.policies.update(feature.data, validate(featurePolicyUpdateSchema, body), user.userId);
  }
}
