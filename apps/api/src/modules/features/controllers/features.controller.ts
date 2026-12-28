import { Controller, Get, UseGuards, Request } from '@nestjs/common';
import { Roles } from '../../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../../common/guards/tenant-membership.guard';
import { JwtAuthGuard } from '../../../modules/auth/guards/jwt-auth.guard';
import { FeaturesService } from '../services/features.service';

@Controller('features')
@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
export class FeaturesController {
  constructor(private readonly featuresService: FeaturesService) {}

  @Get()
  @Roles('OWNER', 'ADMIN')
  findAll(@Request() req: { tenant: { id: string } }) {
    return this.featuresService.findAll(req.tenant.id);
  }
}
