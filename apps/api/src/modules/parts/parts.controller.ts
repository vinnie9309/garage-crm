import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import type { z } from 'zod';
import { PageQuery } from '../../common/pagination';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { Roles } from '../auth/auth-user';
import {
  type AdjustStockInput,
  AdjustStockSchema,
  type CreatePartInput,
  CreatePartSchema,
  type ListPartsInput,
  ListPartsQuery,
  type ReceiveStockInput,
  ReceiveStockSchema,
  SuggestionsQuery,
  type UpdatePartInput,
  UpdatePartSchema,
} from './parts.schemas';
import { PartsService } from './parts.service';
import { StockService } from './stock.service';

/** All staff can read; owners and advisors manage the catalogue and stock. */
@Controller('parts')
export class PartsController {
  constructor(
    private readonly parts: PartsService,
    private readonly stock: StockService,
  ) {}

  @Get()
  list(@Query(new ZodValidationPipe(ListPartsQuery)) query: ListPartsInput) {
    return this.parts.list(query);
  }

  /** What to suggest while a part's name is typed on a work order. */
  @Get('suggestions')
  suggestions(@Query(new ZodValidationPipe(SuggestionsQuery)) query: z.output<typeof SuggestionsQuery>) {
    return this.parts.suggestions(query.q);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.parts.get(id);
  }

  @Get(':id/movements')
  movements(@Param('id', ParseUUIDPipe) id: string, @Query(new ZodValidationPipe(PageQuery)) page: z.output<typeof PageQuery>) {
    return this.parts.movements(id, page.limit, page.cursor);
  }

  @Post()
  @Roles('owner', 'advisor')
  create(@Body(new ZodValidationPipe(CreatePartSchema)) body: CreatePartInput) {
    return this.parts.create(body);
  }

  @Patch(':id')
  @Roles('owner', 'advisor')
  update(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(UpdatePartSchema)) body: UpdatePartInput) {
    return this.parts.update(id, body);
  }

  @Post(':id/receive')
  @Roles('owner', 'advisor')
  receive(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(ReceiveStockSchema)) body: ReceiveStockInput) {
    return this.stock.receive(id, body.qty, body.costCents);
  }

  @Post(':id/adjust')
  @Roles('owner', 'advisor')
  adjust(@Param('id', ParseUUIDPipe) id: string, @Body(new ZodValidationPipe(AdjustStockSchema)) body: AdjustStockInput) {
    return this.stock.adjust(id, body.qtyDelta);
  }
}
