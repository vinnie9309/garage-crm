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

  @Delete('signups/:shopId')
  @HttpCode(204)
  reject(@Param('shopId', ParseUUIDPipe) shopId: string) {
    return this.admin.reject(shopId);
  }
}
