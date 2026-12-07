import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import type { AuthenticatedUser } from '../common/auth.guard';
import { AgentTokensService } from './agent-tokens.service';
import { CreateAgentTokenDto } from './dto/create-agent-token.dto';

@ApiTags('Agent tokens')
@ApiCookieAuth()
@Controller('auth/agent-tokens')
export class AgentTokensController {
  constructor(private readonly tokens: AgentTokensService) {}

  @Get()
  @ApiOperation({ summary: 'List the authenticated user’s agent tokens' })
  list(@CurrentUser() user: AuthenticatedUser) {
    this.requireSession(user);
    return this.tokens.list(user.sub);
  }

  @Post()
  @ApiOperation({ summary: 'Create a one-time-display agent token' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateAgentTokenDto,
  ) {
    this.requireSession(user);
    return this.tokens.create(
      user.sub,
      input.name,
      input.scopes,
      input.expiresAt ? new Date(input.expiresAt) : undefined,
    );
  }

  @Delete(':tokenId')
  @ApiOperation({ summary: 'Revoke an agent token' })
  async revoke(
    @CurrentUser() user: AuthenticatedUser,
    @Param('tokenId', new ParseUUIDPipe()) tokenId: string,
  ): Promise<void> {
    this.requireSession(user);
    await this.tokens.revoke(user.sub, tokenId);
  }

  private requireSession(user: AuthenticatedUser): void {
    if (user.authMethod !== 'session') {
      throw new UnauthorizedException(
        'Use a browser session to manage agent tokens',
      );
    }
  }
}
