import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const TENANT_KEY = 'tenant';
export const Tenant = () => SetMetadata(TENANT_KEY, true);

export const SKIP_THROTTLE_KEY = 'skipThrottle';
export const SkipThrottle = () => SetMetadata(SKIP_THROTTLE_KEY, true);

export const ROLES_KEY = 'roles';
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);

export const FEATURE_KEY = 'feature';
export const RequiresFeature = (feature: string) => SetMetadata(FEATURE_KEY, feature);
