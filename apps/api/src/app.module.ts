import path from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { ActivityAuditInterceptor } from './common/interceptors/activity-audit.interceptor';
import { validateEnvironment } from './config/env.validation';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { BackupsModule } from './modules/backups/backups.module';
import { BusinessesModule } from './modules/businesses/businesses.module';
import { CustomersModule } from './modules/customers/customers.module';
import { EmployeesModule } from './modules/employees/employees.module';
import { RealtimeEventsModule } from './modules/events/realtime-events.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { FeaturesModule } from './modules/features/features.module';
import { HealthModule } from './modules/health/health.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { LoyaltyPromosModule } from './modules/loyalty-promos/loyalty-promos.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { PlansModule } from './modules/plans/plans.module';
import { PosControlsModule } from './modules/pos-controls/pos-controls.module';
import { ProductsModule } from './modules/products/products.module';
import { ReportsModule } from './modules/reports/reports.module';
import { RolesModule } from './modules/roles/roles.module';
import { SaleReturnsModule } from './modules/sales/returns.module';
import { SalesModule } from './modules/sales/sales.module';
import { StockTransfersModule } from './modules/stock-transfers/stock-transfers.module';
import { StoresModule } from './modules/stores/stores.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { SuperAdminModule } from './modules/super-admin/super-admin.module';
import { SuppliersModule } from './modules/suppliers/suppliers.module';
import { SyncModule } from './modules/sync/sync.module';
import { TaxRulesModule } from './modules/tax-rules/tax-rules.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: [
        path.resolve(__dirname, '../.env'),
        path.resolve(process.cwd(), 'apps/api/.env'),
        '.env',
      ],
      validate: validateEnvironment,
    }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }]),
    DatabaseModule,
    RealtimeEventsModule,
    AuthModule,
    BackupsModule,
    UsersModule,
    RolesModule,
    SubscriptionsModule,
    PlansModule,
    FeaturesModule,
    BusinessesModule,
    CustomersModule,
    EmployeesModule,
    ExpensesModule,
    HealthModule,
    InventoryModule,
    LoyaltyPromosModule,
    NotificationsModule,
    PosControlsModule,
    ProductsModule,
    ReportsModule,
    SaleReturnsModule,
    SalesModule,
    StockTransfersModule,
    StoresModule,
    SuperAdminModule,
    SuppliersModule,
    SyncModule,
    TaxRulesModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: ActivityAuditInterceptor,
    },
  ],
})
export class AppModule {}
