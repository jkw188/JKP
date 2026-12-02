import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { loginSchema, type SessionUser } from '@jkp/contracts';
import type { Request, Response } from 'express';
import { validate } from '../http/validation';
import { readSessionToken, SESSION_COOKIE, sessionCookieOptions } from './auth-cookie';
import { CurrentUser, Public } from './auth.decorators';
import { AuthService } from './auth.service';
import type { SessionRequest } from './session.guard';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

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

  @Post('logout')
  @HttpCode(204)
  @ApiCookieAuth('session')
  @ApiOperation({ summary: 'Revoke the current session' })
  async logout(@Req() request: SessionRequest, @Res({ passthrough: true }) response: Response) {
    await this.auth.logout(request.sessionToken);
    response.clearCookie(SESSION_COOKIE, sessionCookieOptions());
  }
}
