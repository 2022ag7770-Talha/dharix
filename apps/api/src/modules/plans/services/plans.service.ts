import { Injectable } from '@nestjs/common';
import { PLAN_TIER_CONFIG, type PlanTierKey } from '../../../common/constants/plan-tiers';
import { AppPrismaService } from '../../../common/services/prisma.service';

@Injectable()
export class PlansService {
  constructor(private readonly prisma: AppPrismaService) {}

  async findAll() {
    const orderedTiers: PlanTierKey[] = ['TRIAL', 'SIMPLE_SHOP', 'BASIC', 'PRO', 'ENTERPRISE'];
    if (typeof this.prisma.platformPlanConfig?.findMany !== 'function') {
      return orderedTiers.map((tier) => ({
        ...PLAN_TIER_CONFIG[tier],
        trialDurationDays: 3,
        featureFlags: {},
      }));
    }

    const dbConfigs = await this.prisma.platformPlanConfig.findMany({
      where: { isActive: true },
      orderBy: { pricePkr: 'asc' },
    });

    if (dbConfigs.length === 0) {
      return orderedTiers.map((tier) => ({
        ...PLAN_TIER_CONFIG[tier],
        trialDurationDays: 3,
        featureFlags: {},
      }));
    }

    const byTier = new Map(dbConfigs.map((c) => [c.tier as PlanTierKey, c]));
    return orderedTiers
      .filter((tier) => byTier.has(tier))
      .map((tier) => {
        const cfg = byTier.get(tier)!;
        const fallback = PLAN_TIER_CONFIG[tier];
        const monthlyPricePkr = Number(cfg.monthlyPricePkr ?? cfg.pricePkr ?? fallback.monthlyPricePkr);
        const annualPricePkr = Number(cfg.annualPricePkr ?? (monthlyPricePkr > 0 ? monthlyPricePkr * 10 : 0));
        const flags = (cfg.featureFlags && typeof cfg.featureFlags === 'object' ? cfg.featureFlags : {}) as Record<
          string,
          unknown
        >;
        return {
          id: cfg.id,
          tier,
          name: cfg.displayName || cfg.name || fallback.name,
          displayName: cfg.displayName || cfg.name || fallback.displayName,
          tagline: cfg.tagline || fallback.tagline,
          pricePkr: monthlyPricePkr,
          monthlyPricePkr,
          annualPricePkr,
          billingLabel: monthlyPricePkr > 0 ? `Rs. ${monthlyPricePkr.toLocaleString()} / month` : 'Free',
          maxStores: cfg.maxStores,
          maxUsersPerStore: cfg.maxUsersPerStore,
          trialDurationDays: Math.max(1, Number(flags.trialDurationDays ?? 3) || 3),
          highlights: cfg.featuresList?.length ? cfg.featuresList : fallback.featuresList,
          featuresList: cfg.featuresList?.length ? cfg.featuresList : fallback.featuresList,
          featureFlags: flags,
        };
      });
  }

  findOne(id: string) {
    return this.prisma.plan.findFirst({
      where: { id, isActive: true },
      include: {
        planFeatures: {
          include: { feature: true },
          orderBy: { feature: { name: 'asc' } },
        },
      },
    });
  }
}
