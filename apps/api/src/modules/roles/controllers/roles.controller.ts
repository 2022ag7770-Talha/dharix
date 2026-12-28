import { Controller, Get, UseGuards, Request, Body, Post, HttpCode, HttpStatus } from '@nestjs/common';
import { Roles } from '../../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../../common/guards/tenant-membership.guard';
import { JwtAuthGuard } from '../../../modules/auth/guards/jwt-auth.guard';
import { RolesService } from '../services/roles.service';

@Controller('roles')
@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @Roles('OWNER', 'ADMIN')
  findAll(@Request() req: { tenant: { id: string } }) {
    return this.rolesService.findAll(req.tenant.id);
  }

  @Post()
  @Roles('OWNER')
  @HttpCode(HttpStatus.CREATED)
  create(@Request() req: { tenant: { id: string } }, @Body() body: { name: string; description?: string; permissions: Record<string, boolean> }) {
    return this.rolesService.create(req.tenant.id, body);
  }
}
