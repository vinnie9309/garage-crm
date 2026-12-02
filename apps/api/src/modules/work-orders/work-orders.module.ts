import { Module } from '@nestjs/common';
import { PartsModule } from '../parts/parts.module';
import { WorkOrderLinesService } from './work-order-lines.service';
import { WorkOrdersController } from './work-orders.controller';
import { WorkOrdersService } from './work-orders.service';

@Module({
  imports: [PartsModule],
  controllers: [WorkOrdersController],
  providers: [WorkOrdersService, WorkOrderLinesService],
  exports: [WorkOrdersService],
})
export class WorkOrdersModule {}
