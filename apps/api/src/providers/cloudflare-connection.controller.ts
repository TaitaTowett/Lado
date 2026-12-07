import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import type { AuthenticatedUser } from '../common/auth.guard';
import { ConnectCloudflareDto } from './dto/connect-cloudflare.dto';
import { ProviderConnectionsService } from './provider-connections.service';

@ApiTags('Infrastructure providers')
@ApiCookieAuth()
@Controller('organizations/:organizationId/providers/cloudflare')
export class CloudflareConnectionController {
  constructor(private readonly connections: ProviderConnectionsService) {}

  @Get()
  @ApiOperation({ summary: 'Get Cloudflare connection status' })
  status(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
  ) {
    return this.connections.status(user.sub, organizationId);
  }

  @Put()
  @ApiOperation({ summary: 'Connect or replace Cloudflare credentials' })
  connect(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() input: ConnectCloudflareDto,
  ) {
    this.requireSession(user);
    return this.connections.connect(
      user.sub,
      organizationId,
      input.accountId,
      input.apiToken,
    );
  }

  @Delete()
  @ApiOperation({ summary: 'Disconnect Cloudflare credentials' })
  async disconnect(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
  ): Promise<void> {
    this.requireSession(user);
    await this.connections.disconnect(user.sub, organizationId);
  }

  private requireSession(user: AuthenticatedUser): void {
    if (user.authMethod !== 'session') {
      throw new UnauthorizedException(
        'Use a browser session to manage provider credentials',
      );
    }
  }
}
