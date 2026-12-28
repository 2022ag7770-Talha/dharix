export const JWT_SECRET = process.env.JWT_SECRET || 'change-me';
export const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'change-me';
export const JWT_EXPIRY = process.env.JWT_EXPIRY || '15m';
export const JWT_REFRESH_EXPIRY = process.env.JWT_REFRESH_EXPIRY || '7d';
export const ARGON2_SECRET = process.env.ARGON2_SECRET || 'change-me';
export const DATABASE_URL = process.env.DATABASE_URL;

export const DEFAULT_SYSTEM_ROLES = {
  OWNER: {
    name: 'Owner',
    description: 'Full access to all features',
    permissions: {
      dashboard: true,
      pos: true,
      products: true,
      customers: true,
      inventory: true,
      expenses: true,
      reports: true,
      settings: true,
      subscription: true,
      users: true,
    },
  },
  ADMIN: {
    name: 'Admin',
    description: 'Administrative access',
    permissions: {
      dashboard: true,
      pos: true,
      products: true,
      customers: true,
      inventory: true,
      expenses: true,
      reports: true,
      settings: true,
      subscription: false,
      users: true,
    },
  },
  STORE_MANAGER: {
    name: 'Store Manager',
    description: 'Store operations, inventory, and reporting access',
    permissions: {
      dashboard: true,
      pos: true,
      products: true,
      customers: true,
      inventory: true,
      expenses: true,
      reports: true,
      settings: false,
      subscription: false,
      users: false,
    },
  },
  CASHIER: {
    name: 'Cashier',
    description: 'Point of sale access only',
    permissions: {
      dashboard: true,
      pos: true,
      products: false,
      customers: false,
      inventory: false,
      expenses: false,
      reports: false,
      settings: false,
      subscription: false,
      users: false,
    },
  },
};
