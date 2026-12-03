import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import type { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { Roles } from '../auth/auth-user';
import { CreateUserSchema, UpdateUserSchema, UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @Roles('owner', 'advisor')
  list() {
    return this.users.list();
  }

  @Post()
  @Roles('owner')
  create(@Body(new ZodValidationPipe(CreateUserSchema)) body: z.output<typeof CreateUserSchema>) {
    return this.users.create(body);
  }

  @Patch(':id')
  @Roles('owner')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateUserSchema)) body: z.output<typeof UpdateUserSchema>,
  ) {
    return this.users.update(id, body);
  }

  @Delete(':id')
  @Roles('owner')
  @HttpCode(204)
  remove(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.remove(id);
  }
}
