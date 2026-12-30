import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { createHash, timingSafeEqual } from 'node:crypto';
import { CurrentUser } from '../common/current-user.decorator';
import type { AuthenticatedUser } from '../common/auth.guard';
import { Public } from '../common/public.decorator';
import { requireAgentScope } from '../auth/agent-token-scopes';
import { CommerceService } from './commerce.service';
import { DomainOrderDto } from './dto/domain-order.dto';
import { DomainQuoteDto } from './dto/domain-quote.dto';
import { DomainSearchDto } from './dto/domain-search.dto';
import { HostingOrderDto } from './dto/hosting-order.dto';
import { HostingQuoteDto } from './dto/hosting-quote.dto';
import { UpdateFxRateDto } from './dto/update-fx-rate.dto';

@ApiTags('Commerce')
@ApiCookieAuth()
@ApiBearerAuth('agentToken')
@Controller()
export class CommerceController {
  constructor(
    private readonly commerce: CommerceService,
    private readonly config: ConfigService,
  ) {}

  @Post('commerce/domain-quotes')
  quoteDomain(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: DomainQuoteDto,
  ) {
    requireAgentScope(user, 'domains:read');
    return this.commerce.quoteDomain(
      user.sub,
      input.organizationId,
      input.domainName,
    );
  }

  @Post('commerce/domain-search')
  searchDomains(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: DomainSearchDto,
  ) {
    requireAgentScope(user, 'domains:read');
    return this.commerce.searchDomains(
      user.sub,
      input.organizationId,
      input.query,
      input.limit,
    );
  }

  @Get('organizations/:organizationId/domains')
  listDomains(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
  ) {
    requireAgentScope(user, 'domains:read');
    return this.commerce.listDomains(user.sub, organizationId);
  }

  @Post('commerce/domain-orders')
  createDomainOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: DomainOrderDto,
  ) {
    requireAgentScope(user, 'domains:purchase');
    return this.commerce.startDomainPurchase(
      user.sub,
      input.organizationId,
      input.quoteId,
      input.confirmedAmountKes,
      input.userConfirmedPurchase,
      input.phoneNumber,
      input.contact,
    );
  }

  @Post('commerce/hosting-quotes')
  quoteHosting(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: HostingQuoteDto,
  ) {
    requireAgentScope(user, 'hosting:purchase');
    return this.commerce.quoteHosting(
      user.sub,
      input.organizationId,
      input,
    );
  }

  @Post('commerce/hosting-orders')
  createHostingOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: HostingOrderDto,
  ) {
    requireAgentScope(user, 'hosting:purchase');
    return this.commerce.startHostingPurchase(
      user.sub,
      input.organizationId,
      input.quoteId,
      input.confirmedAmountKes,
      input.userConfirmedPurchase,
      input.phoneNumber,
    );
  }

  @Get('commerce/hosting-orders/:orderId')
  getHostingOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    requireAgentScope(user, 'hosting:purchase');
    return this.commerce.getOrder(user.sub, orderId, 'HOSTING');
  }

  @Get('commerce/domain-orders/:orderId')
  getDomainOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('orderId', new ParseUUIDPipe()) orderId: string,
  ) {
    requireAgentScope(user, 'domains:purchase');
    return this.commerce.getOrder(user.sub, orderId, 'DOMAIN');
  }

  @Public()
  @Post('mpesa/callback')
  mpesaCallback(@Body() payload: unknown) {
    return this.commerce.processMpesaCallback(payload);
  }

  @Public()
  @Post('admin/fx-rates/usd-kes')
  setTodayFxRate(
    @Headers('x-lado-admin-key') providedKey: string | undefined,
    @Body() input: UpdateFxRateDto,
  ) {
    this.requireFxAdministrator(providedKey);
    return this.commerce.setTodayFxRate(input.rate);
  }

  private requireFxAdministrator(providedKey: string | undefined): void {
    const configuredKey = this.config.get<string>('FX_ADMIN_API_KEY');
    if (!configuredKey || !providedKey) {
      throw new UnauthorizedException(
        'FX administrator authentication required',
      );
    }
    const providedDigest = createHash('sha256').update(providedKey).digest();
    const configuredDigest = createHash('sha256')
      .update(configuredKey)
      .digest();
    if (!timingSafeEqual(providedDigest, configuredDigest)) {
      throw new UnauthorizedException('Invalid FX administrator key');
    }
  }
}
