import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module';
import { PartsModule } from '../parts/parts.module';
import { VehiclesModule } from '../vehicles/vehicles.module';
import { WorkOrderIntakeService } from './work-order-intake.service';
import { WorkOrderLinesService } from './work-order-lines.service';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';

@Module({
  imports: [PartsModule, CustomersModule, VehiclesModule],
  controllers: [WorkOrdersController],
  providers: [WorkOrdersService, WorkOrderLinesService, WorkOrderIntakeService],
  exports: [WorkOrdersService],
})
export class WorkOrdersModule {}
