import { Body, Controller, Get, Patch } from '@nestjs/common';
import type { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { Roles } from '../auth/auth-user';
import { ShopService, UpdateShopSchema } from './shop.service';

/** Everyone reads the shop's settings; only the owner changes them. */
@Controller('shop')
export class ShopController {
  constructor(private readonly shop: ShopService) {}

  @Get()
  get() {
    return this.shop.get();
  }

  @Patch()
  @Roles('owner')
  update(@Body(new ZodValidationPipe(UpdateShopSchema)) body: z.output<typeof UpdateShopSchema>) {
    return this.shop.update(body);
  }
}
