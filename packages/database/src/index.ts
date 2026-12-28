import { PrismaClient } from '@prisma/client';

export class DharixPrismaClient extends PrismaClient {
  constructor() {
    super({
      log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
    });
  }
}

export { PrismaClient } from '@prisma/client';
