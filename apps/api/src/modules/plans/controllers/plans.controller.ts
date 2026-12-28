import { Controller, Get, UseGuards, Request, Param } from '@nestjs/common';
import { TenantMembershipGuard } from '../../../common/guards/tenant-membership.guard';
import { JwtAuthGuard } from '../../../modules/auth/guards/jwt-auth.guard';
import { PlansService } from '../services/plans.service';

@Controller('plans')
@UseGuards(JwtAuthGuard, TenantMembershipGuard)
export class PlansController {
  constructor(private readonly plansService: PlansService) {}

  @Get()
  findAll() {
    return this.plansService.findAll();
  }

  @Get(':id')
  findOne(@Request() req: { tenant: { id: string } }, @Param('id') id: string) {
    return this.plansService.findOne(id);
  }
}
