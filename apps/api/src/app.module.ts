import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { SentryModule } from '@sentry/nestjs/setup';
import { AllExceptionsFilter } from './common/all-exceptions.filter';
import { TenantInterceptor } from './common/tenant.interceptor';
import { CONFIG, type Config, ConfigModule } from './config';
import { DatabaseModule } from './db/database.module';
import { HealthController } from './health.controller';
import { AuthGuard, RolesGuard } from './modules/auth/auth.guards';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { CustomersModule } from './modules/customers/customers.module';
import { InvoicesModule } from './modules/invoices/invoices.module';
import { PartOrdersModule } from './modules/part-orders/part-orders.module';
import { PartsModule } from './modules/parts/parts.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ShopModule } from './modules/shop/shop.module';
import { UsersModule } from './modules/users/users.module';
import { VehiclesModule } from './modules/vehicles/vehicles.module';
import { WorkOrdersModule } from './modules/work-orders/work-orders.module';

@Module({
  imports: [
    SentryModule.forRoot(), // names each request's trace after its route
    ConfigModule,
    DatabaseModule,
    ThrottlerModule.forRootAsync({
      inject: [CONFIG],
      useFactory: (config: Config) => [
        { name: 'default', ttl: 60_000, limit: config.AUTH_RATE_LIMIT_PER_MINUTE },
        // Only shop registration counts against this one (see AuthController).
        { name: 'signup', ttl: 3_600_000, limit: config.SIGNUP_LIMIT_PER_HOUR },
      ],
    }),
    AuthModule,
    AdminModule,
    UsersModule,
    CustomersModule,
    VehiclesModule,
    PartsModule,
    PartOrdersModule,
    WorkOrdersModule,
    InvoicesModule,
    AppointmentsModule,
    ReportsModule,
    ShopModule,
  ],
  controllers: [HealthController],
  providers: [
    // Order matters: authenticate, then check roles, then open the tenant transaction.
    { provide: APP_GUARD, useExisting: AuthGuard },
    { provide: APP_GUARD, useExisting: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: TenantInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
