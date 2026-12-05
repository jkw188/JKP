import { BadRequestException, Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import {
  loginSchema, registerAccountIssuesSchema, registerAccountSchema, registerResultSchema, type SessionUser,
} from '@jkp/contracts';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { openApiSchema } from '../http/openapi-schema';
import { validate } from '../http/validation';
import { readSessionToken, SESSION_COOKIE, sessionCookieOptions } from './auth-cookie';
import { CurrentUser, Public } from './auth.decorators';
import { AuthService } from './auth.service';
import type { SessionRequest } from './session.guard';

const registerInputErrorSchema = z.object({
  statusCode: z.literal(400),
  message: z.string(),
  issues: registerAccountIssuesSchema,
});

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('register')
  @ApiOperation({ summary: 'Register an account with all declared permissions' })
  @ApiBody({ schema: openApiSchema(registerAccountSchema) })
  @ApiResponse({ status: 201, description: 'Account created', schema: openApiSchema(registerResultSchema) })
  @ApiResponse({ status: 400, description: 'Invalid registration input', schema: openApiSchema(registerInputErrorSchema) })
  @ApiResponse({ status: 409, description: 'Email already registered' })
  @ApiResponse({ status: 429, description: 'Too many attempts' })
  @ApiResponse({ status: 500, description: 'Account or permission grants could not be saved' })
  register(@Body() body: unknown) {
    const result = registerAccountSchema.safeParse(body);
    if (!result.success) {
      const issues = result.error.issues.flatMap(issue => {
        const field = registerAccountIssuesSchema.element.shape.field.safeParse(issue.path[0]);
        if (!field.success) return [];
        const message = field.data === 'email' && issue.code === 'invalid_type' ? 'Nhập email hợp lệ.' : issue.message;
        return [{ field: field.data, message }];
      });
      throw new BadRequestException({
        statusCode: 400, message: 'Thông tin đăng ký không hợp lệ.', issues,
      });
    }
    return this.auth.register(result.data);
  }

  @Public()
  @UseGuards(ThrottlerGuard)
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Create a session with email and password' })
  @ApiBody({ schema: { type: 'object', required: ['email', 'password'], properties: {
    email: { type: 'string', format: 'email' },
    password: { type: 'string', format: 'password' },
  } } })
  @ApiResponse({ status: 200, description: 'Session cookie and current account with permissions' })
  @ApiResponse({ status: 400, description: 'Invalid request' })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  @ApiResponse({ status: 429, description: 'Too many attempts' })
  async login(@Body() body: unknown, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const input = validate(loginSchema, body);
    const result = await this.auth.login(input, readSessionToken(request));
    response.cookie(SESSION_COOKIE, result.token, { ...sessionCookieOptions(), expires: result.expiresAt });
    return result.user;
  }

  @Get('me')
  @ApiCookieAuth('session')
  @ApiOperation({ summary: 'Read the current account and permissions' })
  me(@CurrentUser() user: SessionUser) {
    return user;
  }

  @Get('session')
  @ApiCookieAuth('session')
  @ApiOperation({ summary: 'Read the current session and effective permissions' })
  @ApiResponse({ status: 200, description: 'Current account and permissions' })
  @ApiResponse({ status: 401, description: 'Invalid session' })
  session(@CurrentUser() user: SessionUser) {
    return user;
  }

  @Post('logout')
  @HttpCode(204)
  @ApiCookieAuth('session')
  @ApiOperation({ summary: 'Revoke the current session' })
  async logout(@Req() request: SessionRequest, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.sessionToken);
    response.clearCookie(SESSION_COOKIE, sessionCookieOptions());
  }
}
