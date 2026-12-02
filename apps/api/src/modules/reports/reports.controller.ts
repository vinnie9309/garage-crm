import { Controller, Get, Query } from '@nestjs/common';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { Roles } from '../auth/auth-user';
import {
  type RevenueInput,
  RevenueQuery,
  type TopPartsInput,
  TopPartsQuery,
  type UtilisationInput,
  UtilisationQuery,
} from './reports.schemas';
import { ReportsService } from './reports.service';

/** Financial reports: owners and advisors only. */
@Controller('reports')
@Roles('owner', 'advisor')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('revenue')
  revenue(@Query(new ZodValidationPipe(RevenueQuery)) query: RevenueInput) {
    return this.reports.revenue(query);
  }

  @Get('mechanic-utilisation')
  utilisation(@Query(new ZodValidationPipe(UtilisationQuery)) query: UtilisationInput) {
    return this.reports.utilisation(query);
  }

  @Get('top-parts')
  topParts(@Query(new ZodValidationPipe(TopPartsQuery)) query: TopPartsInput) {
    return this.reports.topParts(query);
  }
}
