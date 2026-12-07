import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { OrganizationRole } from '../../../../packages/database/generated/client';
import { PrismaService } from '../common/prisma.service';
import type { CreateOrganizationDto } from './dto/create-organization.dto';
import type { CreateInvitationDto } from './dto/create-invitation.dto';

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async listForUser(userId: string) {
    const memberships = await this.prisma.organizationMembership.findMany({
      where: { userId },
      include: { organization: true },
      orderBy: { createdAt: 'asc' },
    });
    return memberships.map(({ organization, role }) => ({
      ...organization,
      role,
    }));
  }

  async create(userId: string, input: CreateOrganizationDto) {
    const baseSlug = this.slugify(input.name);
    const exists = await this.prisma.organization.findUnique({
      where: { slug: baseSlug },
      select: { id: true },
    });
    const slug = exists ? `${baseSlug}-${randomUUID().slice(0, 8)}` : baseSlug;

    return this.prisma.organization.create({
      data: {
        name: input.name.trim(),
        slug,
        memberships: {
          create: { userId, role: OrganizationRole.OWNER },
        },
      },
      select: {
        id: true,
        name: true,
        slug: true,
        createdAt: true,
        memberships: {
          where: { userId },
          select: { role: true },
        },
      },
    });
  }

  async invite(
    userId: string,
    organizationId: string,
    input: CreateInvitationDto,
  ) {
    await this.assertAdministrator(userId, organizationId);
    const email = input.email.trim().toLowerCase();
    const existing = await this.prisma.organizationMembership.findFirst({
      where: { organizationId, user: { email } },
      select: { id: true },
    });
    if (existing) throw new ConflictException('This user is already a member');

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await this.prisma.organizationInvitation.create({
      data: {
        organizationId,
        invitedById: userId,
        email,
        role: input.role,
        tokenHash: this.hashToken(token),
        expiresAt,
      },
    });

    return { email, role: input.role, token, expiresAt };
  }

  async acceptInvitation(userId: string, email: string, token: string) {
    const invitation = await this.prisma.organizationInvitation.findUnique({
      where: { tokenHash: this.hashToken(token) },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.expiresAt <= new Date()
    ) {
      throw new NotFoundException('Invitation is invalid or has expired');
    }
    if (invitation.email !== email) {
      throw new ForbiddenException('Invitation was sent to a different email');
    }

    await this.prisma.$transaction(async (transaction) => {
      await transaction.organizationMembership.create({
        data: {
          userId,
          organizationId: invitation.organizationId,
          role: invitation.role,
        },
      });
      await transaction.organizationInvitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      });
    });

    return { organizationId: invitation.organizationId, role: invitation.role };
  }

  async assertAdministrator(userId: string, organizationId: string) {
    const membership = await this.prisma.organizationMembership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
    });
    if (!membership) throw new NotFoundException('Organization not found');
    if (
      membership.role !== OrganizationRole.OWNER &&
      membership.role !== OrganizationRole.ADMIN
    ) {
      throw new ForbiddenException('Owner or admin role required');
    }
    return membership;
  }

  async assertMember(userId: string, organizationId: string) {
    const membership = await this.prisma.organizationMembership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
    });
    if (!membership) throw new NotFoundException('Organization not found');
    return membership;
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private slugify(value: string): string {
    const slug = value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 72);
    if (!slug)
      throw new BadRequestException(
        'Organization name must contain letters or numbers',
      );
    return slug;
  }
}
