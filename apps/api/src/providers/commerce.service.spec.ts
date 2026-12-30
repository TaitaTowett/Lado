import { BadRequestException, ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../common/prisma.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { CommerceService } from './commerce.service';
import { DarajaService } from './daraja.service';
import { OpenSrsService } from './opensrs.service';

describe('CommerceService domain purchase', () => {
  const organizationId = 'c3b25ae4-f502-4bc8-9dd2-249bdb928c1a';
  const quoteId = '784f9485-15f9-4c7a-a973-55ae8b3744f2';
  const orderId = 'a4d9056c-44d0-44e1-aebc-927b63f3bd76';
  const contact = {
    firstName: 'Jane',
    lastName: 'Doe',
    email: 'jane@example.com',
    phone: '+254712345678',
    address1: '1 Example Road',
    city: 'Nairobi',
    postalCode: '00100',
    country: 'KE',
  };
  const prisma = {
    commerceQuote: { findFirst: jest.fn() },
    commerceOrder: {
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  const organizations = {
    assertMember: jest.fn().mockResolvedValue(undefined),
  };
  const registrar = {};
  const cloudflare = {};
  const daraja = {
    assertConfigured: jest.fn(),
    initiateStkPush: jest.fn(),
  };
  const config = {
    get: jest.fn().mockReturnValue('a'.repeat(64)),
  };
  let createdOrderData:
    { encryptedRegistrantData: string; phoneNumber: string } | undefined;
  let service: CommerceService;

  beforeEach(() => {
    jest.clearAllMocks();
    createdOrderData = undefined;
    prisma.commerceQuote.findFirst.mockResolvedValue({
      id: quoteId,
      expiresAt: new Date(Date.now() + 60_000),
      amountKes: 2_860,
      productType: 'DOMAIN',
    });
    prisma.commerceOrder.create.mockImplementation(
      (args: {
        data: { encryptedRegistrantData: string; phoneNumber: string };
      }) => {
        createdOrderData = args.data;
        return Promise.resolve({
          id: orderId,
          status: 'PAYMENT_PENDING',
          amountKes: 2_860,
          createdAt: new Date(),
        });
      },
    );
    daraja.initiateStkPush.mockResolvedValue({
      checkoutRequestId: 'ws_CO_123',
      merchantRequestId: 'merchant_123',
      customerMessage: 'Check your phone',
    });
    service = new CommerceService(
      prisma as unknown as PrismaService,
      organizations as unknown as OrganizationsService,
      registrar as OpenSrsService,
      daraja as unknown as DarajaService,
      cloudflare as never,
      config as unknown as ConfigService,
    );
  });

  it('starts M-Pesa only for an explicitly confirmed exact quote total', async () => {
    await expect(
      service.startDomainPurchase(
        'user-id',
        organizationId,
        quoteId,
        2_860,
        true,
        '0712345678',
        contact,
      ),
    ).resolves.toMatchObject({
      id: orderId,
      status: 'PAYMENT_PENDING',
      customerMessage: 'Check your phone',
    });

    expect(daraja.initiateStkPush).toHaveBeenCalledWith(
      '254712345678',
      2_860,
      orderId,
    );
    if (!createdOrderData) throw new Error('Order was not stored');
    expect(createdOrderData.phoneNumber).toBe('254712345678');
    expect(createdOrderData.encryptedRegistrantData).not.toContain(
      contact.email,
    );
  });

  it('rejects a changed amount without creating an order or charging the user', async () => {
    await expect(
      service.startDomainPurchase(
        'user-id',
        organizationId,
        quoteId,
        2_859,
        true,
        '0712345678',
        contact,
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.commerceOrder.create).not.toHaveBeenCalled();
    expect(daraja.initiateStkPush).not.toHaveBeenCalled();
  });

  it('rejects a purchase without affirmative user approval', async () => {
    await expect(
      service.startDomainPurchase(
        'user-id',
        organizationId,
        quoteId,
        2_860,
        false,
        '0712345678',
        contact,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.commerceOrder.create).not.toHaveBeenCalled();
  });
});
