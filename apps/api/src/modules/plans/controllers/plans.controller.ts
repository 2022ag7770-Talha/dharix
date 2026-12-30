import { Controller, Get, Param, Request, UseGuards } from '@nestjs/common';
import { TenantMembershipGuard } from '../../../common/guards/tenant-membership.guard';
import { JwtAuthGuard } from '../../../modules/auth/guards/jwt-auth.guard';
import { PlansService } from '../services/plans.service';

@Controller('plans')
export class PlansController {
  constructor(private readonly plansService: PlansService) {}

  @Get()
  findAll() {
    return this.plansService.findAll();
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, TenantMembershipGuard)
  findOne(@Request() _req: { tenant: { id: string } }, @Param('id') id: string) {
    return this.plansService.findOne(id);
  }
}
