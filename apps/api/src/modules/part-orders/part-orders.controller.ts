import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { Roles } from '../auth/auth-user';
import {
  type CreateShopOrderInput,
  CreateShopOrderSchema,
  type PartOrdersInput,
  PartOrdersQuery,
  UpdateShopOrderSchema,
} from './part-orders.schemas';
import { PartOrdersService } from './part-orders.service';

/**
 * Parts still to order or on their way, the shop's own orders, and its
 * suppliers. Front desk only. Parts for a car are changed through their work
 * order; the ids here for those are part line ids.
 */
@Controller()
@Roles('owner', 'advisor')
export class PartOrdersController {
  constructor(private readonly partOrders: PartOrdersService) {}

  @Get('part-orders')
  list(@Query(new ZodValidationPipe(PartOrdersQuery)) { status }: PartOrdersInput) {
    return this.partOrders.list(status);
  }

  @Post('part-orders')
  create(@Body(new ZodValidationPipe(CreateShopOrderSchema)) body: CreateShopOrderInput) {
    return this.partOrders.createShopOrder(body);
  }

  @Patch('part-orders/:id')
  receive(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(UpdateShopOrderSchema)) _body: unknown) {
    return this.partOrders.receiveShopOrder(id);
  }

  @Delete('part-orders/:id')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.partOrders.deleteShopOrder(id);
  }

  @Get('suppliers')
  suppliers() {
    return this.partOrders.suppliers();
  }
}
