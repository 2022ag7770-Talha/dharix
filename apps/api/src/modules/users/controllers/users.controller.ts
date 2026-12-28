import { Controller, Delete, Get, Post, UseGuards, Request, Param, Body, Patch, Query, HttpCode, HttpStatus } from '@nestjs/common';
import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, Matches, MinLength } from 'class-validator';
import { Roles } from '../../../common/decorators/tenant.decorator';
import { RolesGuard } from '../../../common/guards/roles.guard';
import { TenantMembershipGuard } from '../../../common/guards/tenant-membership.guard';
import { JwtAuthGuard } from '../../../modules/auth/guards/jwt-auth.guard';
import { UsersService } from '../services/users.service';

export class InviteUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsOptional()
  @IsString()
  roleId?: string;

  @IsOptional()
  @IsString()
  @MinLength(4)
  password?: string;

  @IsOptional()
  @IsString()
  storeId?: string;

  @IsOptional()
  @IsIn(['COMPANY_OWNER', 'STORE_MANAGER', 'SALESPERSON'])
  storeRole?: 'COMPANY_OWNER' | 'STORE_MANAGER' | 'SALESPERSON';

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}$/, { message: 'PIN must be exactly 4 digits' })
  pinCode?: string;
}

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @IsOptional()
  @IsString()
  roleId?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

@Controller('users')
@UseGuards(JwtAuthGuard, TenantMembershipGuard, RolesGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('seat-usage')
  @Roles('OWNER', 'ADMIN', 'STORE_MANAGER')
  seatUsage(
    @Request() req: { tenant: { id: string }; activeStoreId?: string },
    @Query('storeId') storeId?: string,
  ) {
    return this.usersService.getSeatUsage(req.tenant.id, storeId || req.activeStoreId);
  }

  @Get()
  @Roles('OWNER', 'ADMIN')
  findAll(@Request() req: { tenant: { id: string } }) {
    return this.usersService.findAll(req.tenant.id);
  }

  @Post('invite')
  @Roles('OWNER', 'ADMIN')
  @HttpCode(HttpStatus.CREATED)
  invite(
    @Request() req: { tenant: { id: string }; activeStoreId?: string },
    @Body() body: InviteUserDto,
  ) {
    return this.usersService.inviteUser(req.tenant.id, body, req.activeStoreId);
  }

  @Get(':id')
  @Roles('OWNER', 'ADMIN')
  findOne(
    @Request() req: { user: { isSuperAdmin?: boolean }; tenant: { id: string } },
    @Param('id') id: string,
  ) {
    return this.usersService.findOne(req.tenant.id, id, req.user?.isSuperAdmin);
  }

  @Patch(':id')
  @Roles('OWNER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  updateUser(
    @Request() req: { user: { id: string; isSuperAdmin?: boolean }; tenant: { id: string } },
    @Param('id') id: string,
    @Body() body: UpdateUserDto,
  ) {
    return this.usersService.updateUser(req.tenant.id, id, body, req.user.id, req.user?.isSuperAdmin);
  }

  @Post(':id/reset-password')
  @Roles('OWNER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  resetPassword(
    @Request() req: { user: { isSuperAdmin?: boolean }; tenant: { id: string } },
    @Param('id') id: string,
    @Body('newPassword') newPassword: string,
  ) {
    return this.usersService.resetUserPassword(req.tenant.id, id, newPassword, req.user?.isSuperAdmin);
  }

  @Patch(':id/role')
  @Roles('OWNER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  updateRole(
    @Request() req: { user: { id: string; isSuperAdmin?: boolean }; tenant: { id: string } },
    @Param('id') id: string,
    @Body('roleId') roleId: string,
  ) {
    return this.usersService.updateRole(req.tenant.id, id, roleId, req.user.id, req.user?.isSuperAdmin);
  }

  @Patch(':id/deactivate')
  @Roles('OWNER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  deactivate(
    @Request() req: { user: { id: string; isSuperAdmin?: boolean }; tenant: { id: string } },
    @Param('id') id: string,
  ) {
    return this.usersService.deactivate(req.tenant.id, id, req.user.id, req.user?.isSuperAdmin);
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  @HttpCode(HttpStatus.OK)
  remove(
    @Request() req: { user: { id: string; isSuperAdmin?: boolean }; tenant: { id: string } },
    @Param('id') id: string,
  ) {
    return this.usersService.deactivate(req.tenant.id, id, req.user.id, req.user?.isSuperAdmin);
  }
}
