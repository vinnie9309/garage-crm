import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { type AuthUser, CurrentUser, Roles } from '../auth/auth-user';
import { type CreatePaymentInput, CreatePaymentSchema, type ListInvoicesInput, ListInvoicesQuery } from './invoices.schemas';
import { InvoicesService } from './invoices.service';

/** Owners and advisors only: mechanics never see invoices or payments. */
@Controller()
@Roles('owner', 'advisor')
export class InvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Post('work-orders/:id/invoice')
  issue(@Param('id', ParseUUIDPipe) workOrderId: string, @CurrentUser() user: AuthUser) {
    return this.invoices.issue(workOrderId, user);
  }

  @Get('invoices')
  list(@Query(new ZodValidationPipe(ListInvoicesQuery)) query: ListInvoicesInput) {
    return this.invoices.list(query);
  }

  @Get('invoices/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.get(id);
  }

  @Post('invoices/:id/payments')
  addPayment(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(CreatePaymentSchema)) body: CreatePaymentInput) {
    return this.invoices.addPayment(id, body);
  }

  @Post('invoices/:id/void')
  @HttpCode(200)
  void(@Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.void(id);
  }
}
