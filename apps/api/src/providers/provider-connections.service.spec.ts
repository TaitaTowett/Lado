import { ConfigService } from '@nestjs/config';
import { OrganizationsService } from '../organizations/organizations.service';
import { PrismaService } from '../common/prisma.service';
import { ProviderConnectionsService } from './provider-connections.service';

describe('ProviderConnectionsService', () => {
  const storedConnections: Array<{
    organizationId: string;
    provider: string;
    accountId: string;
    encryptedToken: string;
    encryptionIv: string;
    encryptionAuthTag: string;
  }> = [];
  const prisma = {
    providerConnection: {
      upsert: jest.fn(),
      findUnique: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const organizations = {
    assertAdministrator: jest.fn(),
    assertMember: jest.fn(),
  };
  const config = { get: jest.fn().mockReturnValue('a'.repeat(64)) };
  let service: ProviderConnectionsService;

  beforeEach(() => {
    jest.clearAllMocks();
    storedConnections.length = 0;
    organizations.assertAdministrator.mockResolvedValue(undefined);
    organizations.assertMember.mockResolvedValue(undefined);
    prisma.providerConnection.upsert.mockImplementation(
      (args: { create: (typeof storedConnections)[number] }) => {
        storedConnections.push(args.create);
        return Promise.resolve({});
      },
    );
    service = new ProviderConnectionsService(
      prisma as unknown as PrismaService,
      organizations as unknown as OrganizationsService,
      config as unknown as ConfigService,
    );
  });

  it('encrypts credentials before storage and decrypts them for provider calls', async () => {
    const apiToken = 'cloudflare-secret-token-value';

    await service.connect(
      'user-1',
      'organization-1',
      '0123456789abcdef0123456789abcdef',
      apiToken,
    );

    expect(storedConnections).toHaveLength(1);
    expect(storedConnections[0].encryptedToken).not.toBe(apiToken);
    expect(storedConnections[0].encryptionIv).toHaveLength(24);
    prisma.providerConnection.findUnique.mockResolvedValue(
      storedConnections[0],
    );

    await expect(
      service.credentials('user-1', 'organization-1'),
    ).resolves.toEqual({
      accountId: '0123456789abcdef0123456789abcdef',
      apiToken,
    });
    expect(organizations.assertMember).toHaveBeenCalledWith(
      'user-1',
      'organization-1',
    );
  });
});
