import { Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { AdminService } from './admin.service';

/** For the operator only (ADMIN_EMAILS); everyone else gets 403. */
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  @Get('signups')
  pendingSignups() {
    return this.admin.pendingSignups();
  }

  @Post('signups/:shopId/approve')
  @HttpCode(204)
  approve(@Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.admin.approve(shopId);
  }

  @Get('shops')
  shops() {
    return this.admin.shops();
  }

  @Post('shops/:shopId/suspend')
  @HttpCode(204)
  suspend(@Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.admin.suspend(shopId);
  }

  @Post('shops/:shopId/restore')
  @HttpCode(204)
  restore(@Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.admin.restore(shopId);
  }

  @Delete('signups/:shopId')
  @HttpCode(204)
  reject(@Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.admin.reject(shopId);
  }
}
