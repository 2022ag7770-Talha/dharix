import { SetMetadata } from '@nestjs/common';

export const TENANT_HEADER = 'x-tenant-id';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const TENANT_KEY = 'tenant';
export const Tenant = () => SetMetadata(TENANT_KEY, true);

export const SKIP_THROTTLE_KEY = 'skipThrottle';
export const SkipThrottle = () => SetMetadata(SKIP_THROTTLE_KEY, true);
