import { Body, Controller, Get, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import { SkipThrottle, Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { CONFIG, type Config } from '../../config';
import { UsersService } from '../users/users.service';
import { isAdminEmail } from './admins';
import { type AuthUser, CurrentUser, Public } from './auth-user';
import { LoginSchema, RefreshTokenSchema, RegisterShopSchema } from './auth.schemas';
import { AuthService } from './auth.service';
import { DemoService } from './demo.service';

/**
 * Every page load refreshes the session, and a garage's staff usually share one
 * IP, so refresh gets a far looser limit than password routes. Its tokens are 32
 * random bytes, so there is nothing to guess.
 */
const REFRESH_LIMIT_PER_MINUTE = 120;

/** Rate-limited per client IP (AUTH_RATE_LIMIT_PER_MINUTE per route) against password guessing. */
@Controller('auth')
@UseGuards(ThrottlerGuard)
@SkipThrottle({ signup: true }) // the hourly sign-up limit is for registerShop only
export class AuthController {
  constructor(
    @Inject(CONFIG) private readonly config: Config,
    private readonly auth: AuthService,
    private readonly demo: DemoService,
    private readonly users: UsersService,
  ) {}

  @Public()
  @Post('register-shop')
  @SkipThrottle({ signup: false })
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
  @Throttle({ default: { limit: REFRESH_LIMIT_PER_MINUTE, ttl: 60_000 } })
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
  async me(@CurrentUser() user: AuthUser) {
    const me = await this.users.get(user.userId);
    return { ...me, isAdmin: isAdminEmail(this.config, me.email) };
  }
}
