import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { type AuthUser, CurrentUser, Roles } from '../auth/auth-user';
import { WorkOrderIntakeService } from './work-order-intake.service';
import { WorkOrderLinesService } from './work-order-lines.service';
import {
  type CreateLaborLineInput,
  CreateLaborLineSchema,
  type CreatePartLineInput,
  CreatePartLineSchema,
  type CreateWorkOrderInput,
  CreateWorkOrderSchema,
  type IntakeInput,
  IntakeSchema,
  type ListWorkOrdersInput,
  ListWorkOrdersQuery,
  type ActionInput,
  ActionSchema,
  type UpdateLaborLineInput,
  UpdateLaborLineSchema,
  type UpdatePartLineInput,
  UpdatePartLineSchema,
  type UpdateWorkOrderInput,
  UpdateWorkOrderSchema,
} from './work-orders.schemas';
import { WorkOrdersService } from './work-orders.service';

/**
 * Owners and advisors manage every order. Mechanics see the orders they have
 * labour lines on, can record the diagnosis and mileage, and start and finish
 * the work; they cannot open orders or change lines.
 */
@Controller('work-orders')
export class WorkOrdersController {
  constructor(
    private readonly workOrders: WorkOrdersService,
    private readonly lines: WorkOrderLinesService,
    private readonly intake: WorkOrderIntakeService,
  ) {}

  @Get()
  list(@Query(new ZodValidationPipe(ListWorkOrdersQuery)) query: ListWorkOrdersInput, @CurrentUser() user: AuthUser) {
    return this.workOrders.list(query, user);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.workOrders.get(id, user);
  }

  @Post()
  @Roles('owner', 'advisor')
  create(@Body(new ZodValidationPipe(CreateWorkOrderSchema)) body: CreateWorkOrderInput, @CurrentUser() user: AuthUser) {
    return this.workOrders.create(body, user);
  }

  /** Opens an order from the one-step form: saves its owner and car on the way, all or nothing. */
  @Post('intake')
  @Roles('owner', 'advisor')
  open(@Body(new ZodValidationPipe(IntakeSchema)) body: IntakeInput, @CurrentUser() user: AuthUser) {
    return this.intake.open(body, user);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(UpdateWorkOrderSchema)) body: UpdateWorkOrderInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.workOrders.update(id, body, user);
  }

  @Post(':id/actions')
  @HttpCode(200)
  act(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(ActionSchema)) body: ActionInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.workOrders.act(id, body, user);
  }

  @Post(':id/labor-lines')
  @Roles('owner', 'advisor')
  addLabor(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(CreateLaborLineSchema)) body: CreateLaborLineInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.lines.addLabor(id, body, user);
  }

  @Patch(':id/labor-lines/:lineId')
  @Roles('owner', 'advisor')
  updateLabor(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body(new ZodValidationPipe(UpdateLaborLineSchema)) body: UpdateLaborLineInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.lines.updateLabor(id, lineId, body, user);
  }

  @Delete(':id/labor-lines/:lineId')
  @Roles('owner', 'advisor')
  @HttpCode(204)
  async removeLabor(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.lines.removeLabor(id, lineId, user);
  }

  @Post(':id/part-lines')
  @Roles('owner', 'advisor')
  addPart(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(CreatePartLineSchema)) body: CreatePartLineInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.lines.addPart(id, body, user);
  }

  @Patch(':id/part-lines/:lineId')
  @Roles('owner', 'advisor')
  updatePart(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body(new ZodValidationPipe(UpdatePartLineSchema)) body: UpdatePartLineInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.lines.updatePart(id, lineId, body, user);
  }

  @Delete(':id/part-lines/:lineId')
  @Roles('owner', 'advisor')
  @HttpCode(204)
  async removePart(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @CurrentUser() user: AuthUser,
  ) {
    await this.lines.removePart(id, lineId, user);
  }
}
