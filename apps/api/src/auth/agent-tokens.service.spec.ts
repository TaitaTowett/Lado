import { createHash } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../common/prisma.service';
import { AgentTokensService } from './agent-tokens.service';

describe('AgentTokensService', () => {
  const createCalls: Array<{ data: { secretHash: string } }> = [];
  const prisma = {
    agentToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      findMany: jest.fn(),
    },
  };
  let service: AgentTokensService;

  beforeEach(() => {
    jest.clearAllMocks();
    createCalls.length = 0;
    service = new AgentTokensService(prisma as unknown as PrismaService);
  });

  it('returns a one-time token while persisting only its hash', async () => {
    prisma.agentToken.create.mockImplementation(
      (args: { data: { secretHash: string } }) => {
        createCalls.push(args);
        return Promise.resolve({
          id: '1c3e4567-e89b-42d3-a456-426614174000',
          name: 'Deploy key',
          scopes: ['hosting:deploy'],
          createdAt: new Date(),
          expiresAt: null,
        });
      },
    );

    const result = await service.create('user-1', 'Deploy key', [
      'hosting:deploy',
    ]);

    expect(result.token).toMatch(/^lado_[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/i);
    const [, secret] = result.token.split('.');
    expect(createCalls[0].data.secretHash).toBe(
      createHash('sha256').update(secret).digest('hex'),
    );
  });

  it('authenticates tokens, returns their scopes, and records usage', async () => {
    const secret = 'a'.repeat(43);
    const id = '1c3e4567-e89b-42d3-a456-426614174000';
    prisma.agentToken.findUnique.mockResolvedValue({
      id,
      secretHash: createHash('sha256').update(secret).digest('hex'),
      scopes: ['domains:read'],
      revokedAt: null,
      expiresAt: null,
      user: { id: 'user-1', email: 'user@example.com' },
    });

    await expect(
      service.authenticate(`lado_${id}.${secret}`),
    ).resolves.toMatchObject({
      sub: 'user-1',
      authMethod: 'agent-token',
      scopes: ['domains:read'],
    });
    expect(prisma.agentToken.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id } }),
    );
  });

  it('rejects invalid tokens without comparing hash buffers of unequal lengths', async () => {
    prisma.agentToken.findUnique.mockResolvedValue(null);

    await expect(
      service.authenticate(
        'lado_1c3e4567-e89b-42d3-a456-426614174000.' + 'a'.repeat(43),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
