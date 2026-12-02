import { Module } from '@nestjs/common';
import { PartOrdersController } from './part-orders.controller';
import { PartOrdersService } from './part-orders.service';

@Module({
  controllers: [PartOrdersController],
  providers: [PartOrdersService],
})
export class PartOrdersModule {}
