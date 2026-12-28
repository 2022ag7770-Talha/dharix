import { Injectable, BadRequestException } from '@nestjs/common';
import argon2 from 'argon2';

@Injectable()
export class HashService {
  async hash(plain: string): Promise<string> {
    try {
      return await argon2.hash(plain, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 1,
        secret: Buffer.from(process.env.ARGON2_SECRET || ''),
      });
    } catch {
      throw new BadRequestException('Password hashing failed');
    }
  }

  async compare(plain: string, hash: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain, { secret: Buffer.from(process.env.ARGON2_SECRET || '') });
    } catch {
      return false;
    }
  }
}
