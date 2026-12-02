import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import type { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { UsersService } from '../users/users.service';
import { type AuthUser, CurrentUser, Public } from './auth-user';
import { LoginSchema, RefreshTokenSchema, RegisterShopSchema } from './auth.schemas';
import { AuthService } from './auth.service';
import { DemoService } from './demo.service';

/** Rate-limited per client IP (AUTH_RATE_LIMIT_PER_MINUTE per route) against password guessing. */
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly demo: DemoService,
    private readonly users: UsersService,
  ) {}

  @Public()
  @Post('register-shop')
  registerShop(@Body(new ZodValidationPipe(RegisterShopSchema)) body: z.output<typeof RegisterShopSchema>) {
    return this.auth.registerShop(body);
  }

  /** Creates a private demo shop full of sample data and logs the visitor in as its owner. */
  @Public()
  @Post('demo')
  startDemo() {
    return this.demo.start();
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  login(@Body(new ZodValidationPipe(LoginSchema)) body: z.output<typeof LoginSchema>) {
    return this.auth.login(body.email, body.password);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body(new ZodValidationPipe(RefreshTokenSchema)) body: z.output<typeof RefreshTokenSchema>) {
    return this.auth.refresh(body.refreshToken);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Body(new ZodValidationPipe(RefreshTokenSchema)) body: z.output<typeof RefreshTokenSchema>) {
    await this.auth.logout(body.refreshToken);
  }

  @Get('me')
  @SkipThrottle()
  me(@CurrentUser() user: AuthUser) {
    return this.users.get(user.userId);
  }
}
