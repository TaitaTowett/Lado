import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from 'node:crypto';
import { Prisma } from '../../../../packages/database/generated/client';
import { PrismaService } from '../common/prisma.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { DarajaService } from './daraja.service';
import { OpenSrsService, type RegistrantContact } from './opensrs.service';
import {
  CloudflareService,
  type PagesProjectInput,
} from './cloudflare.service';
import {
  calculateKesAmount,
  calculateKesFloorAmount,
  kenyaDate,
} from './pricing';

const LADO_FEE_USD = '2.0000';
const QUOTE_LIFETIME_MS = 15 * 60 * 1000;
const DOMAIN_PATTERN =
  /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

@Injectable()
export class CommerceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organizations: OrganizationsService,
    private readonly registrar: OpenSrsService,
    private readonly daraja: DarajaService,
    private readonly cloudflare: CloudflareService,
    private readonly config: ConfigService,
  ) {}

  async quoteDomain(
    userId: string,
    organizationId: string,
    domainName: string,
  ) {
    await this.organizations.assertMember(userId, organizationId);
    const normalizedDomain = domainName.trim().toLowerCase();
    if (!DOMAIN_PATTERN.test(normalizedDomain)) {
      throw new BadRequestException(
        'Enter a valid fully qualified domain name',
      );
    }

    const registrarQuote = await this.registrar.quoteDomain(normalizedDomain);
    if (!registrarQuote.available) return registrarQuote;
    if (registrarQuote.currency !== 'USD') {
      throw new BadGatewayException(
        'The configured registrar price currency must be USD',
      );
    }

    return this.createQuote(
      userId,
      organizationId,
      'DOMAIN',
      normalizedDomain,
      normalizedDomain,
      registrarQuote.providerCost,
    );
  }

  async quoteHosting(
    userId: string,
    organizationId: string,
    input: PagesProjectInput,
  ) {
    await this.organizations.assertMember(userId, organizationId);
    await this.cloudflare.assertPagesAccess(
      userId,
      organizationId,
      input.projectName,
    );
    if (input.customDomain) {
      const domainOrder = await this.prisma.commerceOrder.findFirst({
        where: {
          userId,
          organizationId,
          status: 'COMPLETED',
          quote: {
            productType: 'DOMAIN',
            domainName: input.customDomain.toLowerCase(),
          },
        },
        select: { id: true },
      });
      if (!domainOrder) {
        throw new NotFoundException(
          'Custom domain must be purchased through Lado in this organization before it can be attached',
        );
      }
    }

    const productData: Prisma.InputJsonObject = {
      projectName: input.projectName,
      repositoryOwner: input.repositoryOwner,
      repositoryName: input.repositoryName,
      productionBranch: input.productionBranch,
      ...(input.buildCommand ? { buildCommand: input.buildCommand } : {}),
      ...(input.buildDirectory ? { buildDirectory: input.buildDirectory } : {}),
      ...(input.customDomain
        ? { customDomain: input.customDomain.toLowerCase() }
        : {}),
    };
    return this.createQuote(
      userId,
      organizationId,
      'HOSTING',
      `Cloudflare Pages: ${input.projectName}`,
      input.customDomain?.toLowerCase(),
      '0.0000',
      productData,
    );
  }

  private async createQuote(
    userId: string,
    organizationId: string,
    productType: 'DOMAIN' | 'HOSTING',
    productName: string,
    domainName: string | undefined,
    providerCostUsd: string,
    productData?: Prisma.InputJsonObject,
  ) {
    const rateDateText = kenyaDate();
    const rateDate = new Date(`${rateDateText}T00:00:00.000Z`);
    const rate = await this.prisma.dailyFxRate.findUnique({
      where: {
        baseCurrency_quoteCurrency_rateDate: {
          baseCurrency: 'USD',
          quoteCurrency: 'KES',
          rateDate,
        },
      },
    });
    if (!rate) {
      throw new ConflictException(
        'Today’s CBK USD/KES selling rate has not been configured',
      );
    }

    const amountKes = calculateKesAmount(
      providerCostUsd,
      LADO_FEE_USD,
      rate.rate.toString(),
    );
    const expiresAt = new Date(Date.now() + QUOTE_LIFETIME_MS);
    const quote = await this.prisma.commerceQuote.create({
      data: {
        userId,
        organizationId,
        productType,
        productName,
        domainName,
        productData,
        providerCostUsd: new Prisma.Decimal(providerCostUsd),
        ladoFeeUsd: new Prisma.Decimal(LADO_FEE_USD),
        fxRate: rate.rate,
        fxRateDate: rate.rateDate,
        fxRateSource: rate.source,
        amountKes,
        expiresAt,
      },
      select: {
        id: true,
        productType: true,
        productName: true,
        domainName: true,
        providerCostUsd: true,
        ladoFeeUsd: true,
        fxRate: true,
        fxRateDate: true,
        fxRateSource: true,
        amountKes: true,
        expiresAt: true,
      },
    });

    return {
      ...quote,
      providerCostUsd: quote.providerCostUsd.toString(),
      ladoFeeUsd: quote.ladoFeeUsd.toString(),
      fxRate: quote.fxRate.toString(),
      providerCostKes: calculateKesFloorAmount(
        quote.providerCostUsd.toString(),
        quote.fxRate.toString(),
      ),
      ladoFeeKes: amountKes -
        calculateKesFloorAmount(
          quote.providerCostUsd.toString(),
          quote.fxRate.toString(),
        ),
      totalKes: amountKes,
    };
  }

  async searchDomains(
    userId: string,
    organizationId: string,
    query: string,
    limit = 5,
  ) {
    await this.organizations.assertMember(userId, organizationId);
    if (query.trim().length < 1 || query.trim().length > 100) {
      throw new BadRequestException('Search query must be 1 to 100 characters');
    }
    return this.registrar.searchDomains(query, limit);
  }

  async listDomains(userId: string, organizationId: string) {
    await this.organizations.assertMember(userId, organizationId);
    const orders = await this.prisma.commerceOrder.findMany({
      where: {
        organizationId,
        status: 'COMPLETED',
        quote: { productType: 'DOMAIN', domainName: { not: null } },
      },
      orderBy: { completedAt: 'desc' },
      select: {
        id: true,
        status: true,
        createdAt: true,
        completedAt: true,
        quote: { select: { domainName: true } },
      },
    });
    return orders.map((order) => ({
      id: order.id,
      domainName: order.quote.domainName,
      status: order.status,
      registeredAt: order.completedAt ?? order.createdAt,
    }));
  }

  async startDomainPurchase(
    userId: string,
    organizationId: string,
    quoteId: string,
    confirmedAmountKes: number,
    userConfirmedPurchase: boolean,
    phoneNumber: string,
    contact: RegistrantContact,
  ) {
    return this.startPaidOrder(
      userId,
      organizationId,
      quoteId,
      confirmedAmountKes,
      userConfirmedPurchase,
      phoneNumber,
      'DOMAIN',
      contact,
    );
  }

  async startHostingPurchase(
    userId: string,
    organizationId: string,
    quoteId: string,
    confirmedAmountKes: number,
    userConfirmedPurchase: boolean,
    phoneNumber: string,
  ) {
    return this.startPaidOrder(
      userId,
      organizationId,
      quoteId,
      confirmedAmountKes,
      userConfirmedPurchase,
      phoneNumber,
      'HOSTING',
    );
  }

  private async startPaidOrder(
    userId: string,
    organizationId: string,
    quoteId: string,
    confirmedAmountKes: number,
    userConfirmedPurchase: boolean,
    phoneNumber: string,
    productType: 'DOMAIN' | 'HOSTING',
    contact?: RegistrantContact,
  ) {
    await this.organizations.assertMember(userId, organizationId);
    if (!userConfirmedPurchase) {
      throw new BadRequestException(
        'Explicit approval of the exact quote total is required',
      );
    }
    const quote = await this.prisma.commerceQuote.findFirst({
      where: { id: quoteId, userId, organizationId },
    });
    if (!quote || quote.productType !== productType) {
      throw new NotFoundException('Matching purchase quote not found');
    }
    if (quote.expiresAt <= new Date()) {
      throw new ConflictException(
        'Purchase quote has expired; request a new quote',
      );
    }
    if (quote.amountKes !== confirmedAmountKes) {
      throw new ConflictException(
        'Confirmed M-Pesa amount does not match the quoted total',
      );
    }

    const phone = this.normalizeKenyanPhone(phoneNumber);
    const encryptedRegistrantData = contact
      ? this.encryptContact(contact)
      : null;
    this.daraja.assertConfigured();
    const orderId = randomUUID();
    const order = await this.prisma.commerceOrder
      .create({
        data: {
          id: orderId,
          quoteId,
          userId,
          organizationId,
          phoneNumber: phone,
          encryptedRegistrantData,
          amountKes: quote.amountKes,
        },
        select: {
          id: true,
          status: true,
          amountKes: true,
          createdAt: true,
        },
      })
      .catch((error: unknown) => {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw new ConflictException('This quote already has an order');
        }
        throw error;
      });

    try {
      const payment = await this.daraja.initiateStkPush(
        phone,
        quote.amountKes,
        order.id,
      );
      await this.prisma.commerceOrder.update({
        where: { id: order.id },
        data: {
          mpesaCheckoutRequestId: payment.checkoutRequestId,
          mpesaMerchantRequestId: payment.merchantRequestId,
        },
      });
      return {
        ...order,
        status: 'PAYMENT_PENDING' as const,
        customerMessage: payment.customerMessage,
      };
    } catch (error) {
      await this.prisma.commerceOrder.update({
        where: { id: order.id },
        data: {
          status: 'PAYMENT_REVIEW',
          failureReason:
            'Payment request outcome is unknown. Check the order before retrying.',
        },
      });
      throw error;
    }
  }

  async processMpesaCallback(payload: unknown) {
    const callback = this.readCallback(payload);
    const order = await this.prisma.commerceOrder.findUnique({
      where: { mpesaCheckoutRequestId: callback.checkoutRequestId },
      select: { id: true, status: true, mpesaCheckoutRequestId: true },
    });
    if (!order) throw new NotFoundException('M-Pesa order was not found');
    if (
      order.status === 'COMPLETED' ||
      order.status === 'FULFILLING' ||
      order.status === 'FULFILLMENT_FAILED'
    ) {
      return { received: true, status: order.status };
    }

    await this.reconcilePayment(order.id);
    const updated = await this.prisma.commerceOrder.findUniqueOrThrow({
      where: { id: order.id },
      select: { status: true },
    });
    return { received: true, status: updated.status };
  }

  async getOrder(
    userId: string,
    orderId: string,
    productType?: 'DOMAIN' | 'HOSTING',
  ) {
    const order = await this.prisma.commerceOrder.findFirst({
      where: {
        id: orderId,
        userId,
        ...(productType ? { quote: { productType } } : {}),
      },
      select: {
        id: true,
        quoteId: true,
        status: true,
        amountKes: true,
        phoneNumber: true,
        mpesaReceipt: true,
        failureReason: true,
        createdAt: true,
        paidAt: true,
        completedAt: true,
        quote: {
          select: {
            productType: true,
            productName: true,
            domainName: true,
            expiresAt: true,
          },
        },
      },
    });
    if (!order) throw new NotFoundException('Order not found');
    if (
      order.status === 'PAYMENT_PENDING' ||
      order.status === 'PAYMENT_REVIEW'
    ) {
      const checkout = await this.prisma.commerceOrder.findUnique({
        where: { id: orderId },
        select: { mpesaCheckoutRequestId: true },
      });
      if (checkout?.mpesaCheckoutRequestId) {
        await this.reconcilePayment(orderId);
        const refreshed = await this.prisma.commerceOrder.findFirst({
          where: {
            id: orderId,
            userId,
            ...(productType ? { quote: { productType } } : {}),
          },
          select: {
            id: true,
            quoteId: true,
            status: true,
            amountKes: true,
            phoneNumber: true,
            mpesaReceipt: true,
            failureReason: true,
            createdAt: true,
            paidAt: true,
            completedAt: true,
            quote: {
              select: {
                productType: true,
                productName: true,
                domainName: true,
                expiresAt: true,
              },
            },
          },
        });
        if (!refreshed) throw new NotFoundException('Order not found');
        return refreshed;
      }
    }
    return order;
  }

  async setTodayFxRate(rateValue: string) {
    const numericRate = Number(rateValue);
    if (
      !/^\d+(?:\.\d{1,6})?$/.test(rateValue) ||
      !Number.isFinite(numericRate) ||
      numericRate <= 0 ||
      numericRate >= 100_000_000
    ) {
      throw new BadRequestException('Rate must be a positive decimal');
    }
    const rateDateText = kenyaDate();
    const rateDate = new Date(`${rateDateText}T00:00:00.000Z`);
    return this.prisma.dailyFxRate.upsert({
      where: {
        baseCurrency_quoteCurrency_rateDate: {
          baseCurrency: 'USD',
          quoteCurrency: 'KES',
          rateDate,
        },
      },
      create: {
        baseCurrency: 'USD',
        quoteCurrency: 'KES',
        rate: new Prisma.Decimal(rateValue),
        rateDate,
        source: 'Central Bank of Kenya daily USD selling rate',
      },
      update: {
        rate: new Prisma.Decimal(rateValue),
        source: 'Central Bank of Kenya daily USD selling rate',
      },
      select: {
        baseCurrency: true,
        quoteCurrency: true,
        rate: true,
        source: true,
        rateDate: true,
        createdAt: true,
      },
    });
  }

  private async reconcilePayment(orderId: string) {
    const order = await this.prisma.commerceOrder.findUnique({
      where: { id: orderId },
      include: { quote: true },
    });
    if (!order || !order.mpesaCheckoutRequestId) return;
    if (
      order.status !== 'PAYMENT_PENDING' &&
      order.status !== 'PAYMENT_REVIEW'
    ) {
      return;
    }
    const paid = await this.daraja.verifyStkPayment(
      order.mpesaCheckoutRequestId,
    );
    if (!paid) return;

    const claimed = await this.prisma.commerceOrder.updateMany({
      where: {
        id: order.id,
        status: { in: ['PAYMENT_PENDING', 'PAYMENT_REVIEW'] },
      },
      data: {
        status: 'PAID',
        paidAt: new Date(),
      },
    });
    if (claimed.count === 0) return;
    await this.prisma.commerceOrder.update({
      where: { id: order.id },
      data: { status: 'FULFILLING' },
    });

    try {
      let providerOrderId: string | null = null;
      if (order.quote.productType === 'DOMAIN') {
        if (!order.quote.domainName || !order.encryptedRegistrantData) {
          throw new Error('Domain order is missing registration data');
        }
        const contact = this.decryptContact(order.encryptedRegistrantData);
        const registration = await this.registrar.registerDomain(
          order.quote.domainName,
          order.quote.providerCostUsd.toString(),
          contact,
        );
        providerOrderId = registration.providerOrderId || null;
      } else {
        const hostingInput = this.readHostingInput(order.quote.productData);
        const deployment = await this.cloudflare.createPagesProject(
          order.userId,
          order.organizationId,
          hostingInput,
        );
        providerOrderId = hostingInput.projectName;
        if (!deployment.project) {
          throw new Error('Cloudflare did not return the created Pages project');
        }
      }
      await this.prisma.commerceOrder.update({
        where: { id: order.id },
        data: {
          status: 'COMPLETED',
          providerOrderId,
          completedAt: new Date(),
          encryptedRegistrantData: null,
          failureReason: null,
        },
      });
    } catch (error) {
      const failureReason =
        error instanceof Error
          ? error.message.slice(0, 500)
          : 'Unknown registrar error';
      await this.prisma.commerceOrder.update({
        where: { id: order.id },
        data: { status: 'FULFILLMENT_FAILED', failureReason },
      });
      throw error;
    }
  }

  private readCallback(payload: unknown) {
    if (typeof payload !== 'object' || payload === null) {
      throw new BadRequestException('Invalid M-Pesa callback');
    }
    const stkCallback = (payload as Record<string, unknown>).Body;
    if (typeof stkCallback !== 'object' || stkCallback === null) {
      throw new BadRequestException('Invalid M-Pesa callback');
    }
    const callback = (stkCallback as Record<string, unknown>).stkCallback;
    if (typeof callback !== 'object' || callback === null) {
      throw new BadRequestException('Invalid M-Pesa callback');
    }
    const values = callback as Record<string, unknown>;
    if (typeof values.CheckoutRequestID !== 'string') {
      throw new BadRequestException(
        'M-Pesa callback has no checkout request ID',
      );
    }
    return {
      checkoutRequestId: values.CheckoutRequestID,
    };
  }

  private normalizeKenyanPhone(value: string): string {
    const digits = value.replace(/[\s+-]/g, '');
    const normalized = digits.startsWith('0')
      ? `254${digits.slice(1)}`
      : digits;
    if (!/^254[17]\d{8}$/.test(normalized)) {
      throw new BadRequestException(
        'Use a valid Kenyan M-Pesa number, such as 0712345678',
      );
    }
    return normalized;
  }

  private encryptContact(contact: RegistrantContact): string {
    const key = this.commerceEncryptionKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([
      cipher.update(JSON.stringify(contact), 'utf8'),
      cipher.final(),
    ]);
    return [
      iv.toString('hex'),
      cipher.getAuthTag().toString('hex'),
      encrypted.toString('hex'),
    ].join(':');
  }

  private decryptContact(encrypted: string): RegistrantContact {
    const [ivHex, tagHex, dataHex] = encrypted.split(':');
    if (!ivHex || !tagHex || !dataHex) {
      throw new Error('Stored registrar contact data is invalid');
    }
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.commerceEncryptionKey(),
      Buffer.from(ivHex, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]).toString('utf8');
    return JSON.parse(plaintext) as RegistrantContact;
  }

  private readHostingInput(value: Prisma.JsonValue | null): PagesProjectInput {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error('Stored hosting quote data is invalid');
    }
    const data = value as Prisma.JsonObject;
    const projectName = data.projectName;
    const repositoryOwner = data.repositoryOwner;
    const repositoryName = data.repositoryName;
    const productionBranch = data.productionBranch;
    if (
      typeof projectName !== 'string' ||
      typeof repositoryOwner !== 'string' ||
      typeof repositoryName !== 'string' ||
      typeof productionBranch !== 'string'
    ) {
      throw new Error('Stored hosting quote data is incomplete');
    }
    return {
      projectName,
      repositoryOwner,
      repositoryName,
      productionBranch,
      buildCommand:
        typeof data.buildCommand === 'string' ? data.buildCommand : undefined,
      buildDirectory:
        typeof data.buildDirectory === 'string'
          ? data.buildDirectory
          : undefined,
      customDomain:
        typeof data.customDomain === 'string' ? data.customDomain : undefined,
    };
  }

  private commerceEncryptionKey(): Buffer {
    const key = this.config.get<string>('COMMERCE_ENCRYPTION_KEY');
    if (!key || !/^[a-f0-9]{64}$/i.test(key)) {
      throw new ConflictException(
        'COMMERCE_ENCRYPTION_KEY must be configured before creating an order',
      );
    }
    return Buffer.from(key, 'hex');
  }
}
