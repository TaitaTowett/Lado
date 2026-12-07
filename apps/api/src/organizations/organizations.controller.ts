import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/current-user.decorator';
import type { AuthenticatedUser } from '../common/auth.guard';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { CreateInvitationDto } from './dto/create-invitation.dto';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { OrganizationsService } from './organizations.service';

@ApiTags('Organizations')
@ApiCookieAuth()
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  @ApiOperation({ summary: 'List the authenticated user’s organizations' })
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.organizations.listForUser(user.sub);
  }

  @Post()
  @ApiOperation({ summary: 'Create an organization' })
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateOrganizationDto,
  ) {
    return this.organizations.create(user.sub, input);
  }

  @Post('invitations/accept')
  @ApiOperation({ summary: 'Accept an organization invitation' })
  accept(
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: AcceptInvitationDto,
  ) {
    return this.organizations.acceptInvitation(
      user.sub,
      user.email,
      input.token,
    );
  }

  @Post(':organizationId/invitations')
  @ApiOperation({ summary: 'Invite a user to an organization' })
  invite(
    @CurrentUser() user: AuthenticatedUser,
    @Param('organizationId', new ParseUUIDPipe()) organizationId: string,
    @Body() input: CreateInvitationDto,
  ) {
    return this.organizations.invite(user.sub, organizationId, input);
  }
}
