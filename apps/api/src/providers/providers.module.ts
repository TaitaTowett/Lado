import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module';
import { CloudflareConnectionController } from './cloudflare-connection.controller';
import { CommerceController } from './commerce.controller';
import { CommerceService } from './commerce.service';
import { DarajaService } from './daraja.service';
import { CloudflareService } from './cloudflare.service';
import { McpController } from './mcp.controller';
import { OpenSrsService } from './opensrs.service';
import { ProviderConnectionsService } from './provider-connections.service';

@Module({
  imports: [OrganizationsModule],
  controllers: [
    CloudflareConnectionController,
    CommerceController,
    McpController,
  ],
  providers: [
    CommerceService,
    DarajaService,
    OpenSrsService,
    ProviderConnectionsService,
    CloudflareService,
  ],
  exports: [
    CommerceService,
    CloudflareService,
    OpenSrsService,
    ProviderConnectionsService,
  ],
})
export class ProvidersModule {}
