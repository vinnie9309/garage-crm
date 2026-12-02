import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { type AuthUser, CurrentUser, Roles } from '../auth/auth-user';
import {
  type CreateAppointmentInput,
  CreateAppointmentSchema,
  type ListAppointmentsInput,
  ListAppointmentsQuery,
  type UpdateAppointmentInput,
  UpdateAppointmentSchema,
} from './appointments.schemas';
import { AppointmentsService } from './appointments.service';

/** Owners and advisors run the calendar; mechanics can read their own appointments. */
@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @Get()
  list(@Query(new ZodValidationPipe(ListAppointmentsQuery)) query: ListAppointmentsInput, @CurrentUser() user: AuthUser) {
    return this.appointments.list(query, user);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.appointments.get(id, user);
  }

  @Post()
  @Roles('owner', 'advisor')
  create(@Body(new ZodValidationPipe(CreateAppointmentSchema)) body: CreateAppointmentInput) {
    return this.appointments.create(body);
  }

  @Patch(':id')
  @Roles('owner', 'advisor')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(UpdateAppointmentSchema)) body: UpdateAppointmentInput) {
    return this.appointments.update(id, body);
  }
}
