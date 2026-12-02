import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { Roles } from '../auth/auth-user';
import {
  type CreateCustomerInput,
  CreateCustomerSchema,
  type ListCustomersInput,
  ListCustomersQuery,
  type UpdateCustomerInput,
  UpdateCustomerSchema,
} from './customers.schemas';
import { CustomersService } from './customers.service';

/** All staff can read; owners and advisors can change. */
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  list(@Query(new ZodValidationPipe(ListCustomersQuery)) query: ListCustomersInput) {
    return this.customers.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.customers.get(id);
  }

  @Post()
  @Roles('owner', 'advisor')
  create(@Body(new ZodValidationPipe(CreateCustomerSchema)) body: CreateCustomerInput) {
    return this.customers.create(body);
  }

  @Patch(':id')
  @Roles('owner', 'advisor')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(UpdateCustomerSchema)) body: UpdateCustomerInput) {
    return this.customers.update(id, body);
  }

  @Delete(':id')
  @Roles('owner', 'advisor')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.customers.remove(id);
  }
}
