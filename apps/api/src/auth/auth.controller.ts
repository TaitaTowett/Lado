import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../common/current-user.decorator';
import type { AuthenticatedUser } from '../common/auth.guard';
import { Public } from '../common/public.decorator';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register a user account' })
  async register(
    @Body() input: RegisterDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.register(input);
    this.setSessionCookie(response, result.accessToken);
    return { user: result.user };
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign in to an account' })
  async login(
    @Body() input: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.auth.login(input);
    this.setSessionCookie(response, result.accessToken);
    return { user: result.user };
  }

  @Get('me')
  @ApiCookieAuth()
  @ApiOperation({ summary: 'Return the authenticated user' })
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.getProfile(user.sub);
  }

  @Post('logout')
  @ApiCookieAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  logout(@Res({ passthrough: true }) response: Response): void {
    response.clearCookie('lado_access', this.cookieOptions());
  }

  private setSessionCookie(response: Response, token: string): void {
    response.cookie('lado_access', token, {
      ...this.cookieOptions(),
      maxAge: 60 * 60 * 1000,
    });
  }

  private cookieOptions() {
    const production = this.config.get('NODE_ENV') === 'production';
    const sameSite = this.config.get<'lax' | 'none' | 'strict'>(
      'COOKIE_SAME_SITE',
      production ? 'none' : 'lax',
    );
    return {
      httpOnly: true,
      secure: production || sameSite === 'none',
      sameSite,
      path: '/',
    } as const;
  }
}
