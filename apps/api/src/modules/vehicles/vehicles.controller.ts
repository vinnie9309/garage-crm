import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { Roles } from '../auth/auth-user';
import {
  type CreateVehicleInput,
  CreateVehicleSchema,
  type ListVehiclesInput,
  ListVehiclesQuery,
  type UpdateVehicleInput,
  UpdateVehicleSchema,
} from './vehicles.schemas';
import { VehiclesService } from './vehicles.service';

/** All staff can read; owners and advisors can change. */
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get()
  list(@Query(new ZodValidationPipe(ListVehiclesQuery)) query: ListVehiclesInput) {
    return this.vehicles.list(query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.vehicles.get(id);
  }

  @Get(':id/history')
  history(@Param('id', ParseUUIDPipe) id: string) {
    return this.vehicles.history(id);
  }

  @Post()
  @Roles('owner', 'advisor')
  create(@Body(new ZodValidationPipe(CreateVehicleSchema)) body: CreateVehicleInput) {
    return this.vehicles.create(body);
  }

  @Patch(':id')
  @Roles('owner', 'advisor')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(UpdateVehicleSchema)) body: UpdateVehicleInput) {
    return this.vehicles.update(id, body);
  }

  @Delete(':id')
  @Roles('owner', 'advisor')
  @HttpCode(204)
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.vehicles.remove(id);
  }
}
