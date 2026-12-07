import { ConflictException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../common/prisma.service';
import { AuthService } from './auth.service';
import { Prisma } from '../../../../packages/database/generated/client';

describe('AuthService', () => {
  const prisma = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
  };
  const jwt = { signAsync: jest.fn() };
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuthService(
      prisma as unknown as PrismaService,
      jwt as unknown as JwtService,
    );
  });

  it('normalizes email before registering a user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      email: 'person@example.com',
      name: 'Person',
      createdAt: new Date(),
    });
    jwt.signAsync.mockResolvedValue('signed-token');

    const result = await service.register({
      email: ' Person@Example.com ',
      name: ' Person ',
      password: 'a-long-password',
    });

    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { email: 'person@example.com' },
    });
    expect(prisma.user.create).toHaveBeenCalled();
    expect(result.accessToken).toBe('signed-token');
  });

  it('rejects duplicate email registration', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'existing' });

    await expect(
      service.register({
        email: 'person@example.com',
        name: 'Person',
        password: 'a-long-password',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('handles a duplicate email created concurrently', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Duplicate email', {
        code: 'P2002',
        clientVersion: '6.19.3',
      }),
    );

    await expect(
      service.register({
        email: 'person@example.com',
        name: 'Person',
        password: 'a-long-password',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('returns a generic error for an unknown account', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(
      service.login({
        email: 'unknown@example.com',
        password: 'a-long-password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
