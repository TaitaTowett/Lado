import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module';
import { CloudflareConnectionController } from './cloudflare-connection.controller';
import { CloudflareService } from './cloudflare.service';
import { McpController } from './mcp.controller';
import { ProviderConnectionsService } from './provider-connections.service';

@Module({
  imports: [OrganizationsModule],
  controllers: [CloudflareConnectionController, McpController],
  providers: [ProviderConnectionsService, CloudflareService],
  exports: [CloudflareService, ProviderConnectionsService],
})
export class ProvidersModule {}
