import {
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { InfrastructureProvider } from '../../../../packages/database/generated/client';
import { OrganizationsService } from '../organizations/organizations.service';
import { PrismaService } from '../common/prisma.service';

@Injectable()
export class ProviderConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organizations: OrganizationsService,
    private readonly config: ConfigService,
  ) {}

  async status(userId: string, organizationId: string) {
    await this.organizations.assertMember(userId, organizationId);
    const connection = await this.prisma.providerConnection.findUnique({
      where: {
        organizationId_provider: {
          organizationId,
          provider: InfrastructureProvider.CLOUDFLARE,
        },
      },
      select: { accountId: true, updatedAt: true },
    });
    return connection
      ? { provider: 'cloudflare', connected: true, ...connection }
      : { provider: 'cloudflare', connected: false };
  }

  async connect(
    userId: string,
    organizationId: string,
    accountId: string,
    apiToken: string,
  ) {
    await this.organizations.assertAdministrator(userId, organizationId);
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    const encryptedToken = Buffer.concat([
      cipher.update(apiToken, 'utf8'),
      cipher.final(),
    ]).toString('base64');
    const encryptionAuthTag = cipher.getAuthTag().toString('hex');
    const encryptionIv = iv.toString('hex');

    await this.prisma.providerConnection.upsert({
      where: {
        organizationId_provider: {
          organizationId,
          provider: InfrastructureProvider.CLOUDFLARE,
        },
      },
      create: {
        organizationId,
        provider: InfrastructureProvider.CLOUDFLARE,
        accountId,
        encryptedToken,
        encryptionIv,
        encryptionAuthTag,
      },
      update: {
        accountId,
        encryptedToken,
        encryptionIv,
        encryptionAuthTag,
      },
    });

    return { provider: 'cloudflare', connected: true, accountId };
  }

  async disconnect(userId: string, organizationId: string): Promise<void> {
    await this.organizations.assertAdministrator(userId, organizationId);
    const result = await this.prisma.providerConnection.deleteMany({
      where: {
        organizationId,
        provider: InfrastructureProvider.CLOUDFLARE,
      },
    });
    if (result.count === 0) {
      throw new NotFoundException('Cloudflare is not connected');
    }
  }

  async credentials(userId: string, organizationId: string) {
    await this.organizations.assertMember(userId, organizationId);
    const connection = await this.prisma.providerConnection.findUnique({
      where: {
        organizationId_provider: {
          organizationId,
          provider: InfrastructureProvider.CLOUDFLARE,
        },
      },
    });
    if (!connection) {
      throw new NotFoundException('Cloudflare is not connected');
    }

    try {
      const decipher = createDecipheriv(
        'aes-256-gcm',
        this.encryptionKey(),
        Buffer.from(connection.encryptionIv, 'hex'),
      );
      decipher.setAuthTag(Buffer.from(connection.encryptionAuthTag, 'hex'));
      const apiToken = Buffer.concat([
        decipher.update(Buffer.from(connection.encryptedToken, 'base64')),
        decipher.final(),
      ]).toString('utf8');
      return { accountId: connection.accountId, apiToken };
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException(
        'Stored Cloudflare credentials could not be decrypted; reconnect the provider',
      );
    }
  }

  private encryptionKey(): Buffer {
    const key = this.config.get<string>('PROVIDER_ENCRYPTION_KEY');
    if (!key || !/^[a-f0-9]{64}$/i.test(key)) {
      throw new ServiceUnavailableException(
        'Provider credential encryption is not configured',
      );
    }
    return Buffer.from(key, 'hex');
  }
}
