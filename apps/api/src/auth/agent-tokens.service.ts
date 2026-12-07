import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import { PrismaService } from '../common/prisma.service';
import type { AgentTokenScope } from './agent-token-scopes';

@Injectable()
export class AgentTokensService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    name: string,
    scopes: AgentTokenScope[],
    expiresAt?: Date,
  ) {
    if (expiresAt && expiresAt <= new Date()) {
      throw new BadRequestException('Token expiry must be in the future');
    }
    const id = randomUUID();
    const secret = randomBytes(32).toString('base64url');
    const token = `lado_${id}.${secret}`;
    const record = await this.prisma.agentToken.create({
      data: {
        id,
        userId,
        name: name.trim(),
        scopes,
        secretHash: this.hash(secret),
        expiresAt,
      },
      select: {
        id: true,
        name: true,
        scopes: true,
        createdAt: true,
        expiresAt: true,
      },
    });

    return { ...record, token };
  }

  async list(userId: string) {
    return this.prisma.agentToken.findMany({
      where: { userId },
      select: {
        id: true,
        name: true,
        scopes: true,
        createdAt: true,
        expiresAt: true,
        revokedAt: true,
        lastUsedAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revoke(userId: string, id: string): Promise<void> {
    const result = await this.prisma.agentToken.updateMany({
      where: { id, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (result.count === 0) {
      throw new NotFoundException('Active agent token not found');
    }
  }

  async authenticate(token: string) {
    const match = /^lado_([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/i.exec(token);
    if (!match) throw new UnauthorizedException('Invalid agent token');

    const record = await this.prisma.agentToken.findUnique({
      where: { id: match[1] },
      include: { user: { select: { id: true, email: true } } },
    });
    const candidateHash = this.hash(match[2]);
    const storedHash = Buffer.from(record?.secretHash ?? '', 'hex');
    if (
      !record ||
      storedHash.length !== 32 ||
      !timingSafeEqual(Buffer.from(candidateHash, 'hex'), storedHash) ||
      record.revokedAt ||
      (record.expiresAt !== null && record.expiresAt <= new Date())
    ) {
      throw new UnauthorizedException('Invalid or expired agent token');
    }

    await this.prisma.agentToken.update({
      where: { id: record.id },
      data: { lastUsedAt: new Date() },
    });

    return {
      sub: record.user.id,
      email: record.user.email,
      authMethod: 'agent-token' as const,
      agentTokenId: record.id,
      scopes: record.scopes,
    };
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }
}
