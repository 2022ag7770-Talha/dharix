import { Module } from '@nestjs/common';
import {
  PublicSubscriptionsController,
  SubscriptionsController,
  TenantSubscriptionAccountsController,
} from './controllers/subscriptions.controller';
import { SubscriptionsService } from './services/subscriptions.service';

@Module({
  controllers: [
    PublicSubscriptionsController,
    TenantSubscriptionAccountsController,
    SubscriptionsController,
  ],
  providers: [SubscriptionsService],
  exports: [SubscriptionsService],
})
export class SubscriptionsModule {}
