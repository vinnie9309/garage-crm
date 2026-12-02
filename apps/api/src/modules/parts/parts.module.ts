import { Module } from '@nestjs/common';
import { PartsController } from './parts.controller';
import { PartsService } from './parts.service';
import { StockService } from './stock.service';

@Module({
  controllers: [PartsController],
  providers: [PartsService, StockService],
  exports: [StockService],
})
export class PartsModule {}
