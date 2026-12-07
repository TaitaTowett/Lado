import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../../../packages/database/generated/client';
import { OrganizationsService } from '../organizations/organizations.service';
import { PrismaService } from '../common/prisma.service';
import type { CreateProjectDto } from './dto/create-project.dto';
import type { UpdateProjectDto } from './dto/update-project.dto';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organizations: OrganizationsService,
  ) {}

  async list(userId: string, organizationId: string) {
    await this.organizations.assertMember(userId, organizationId);
    return this.prisma.project.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async create(
    userId: string,
    organizationId: string,
    input: CreateProjectDto,
  ) {
    await this.organizations.assertAdministrator(userId, organizationId);
    try {
      return await this.prisma.project.create({
        data: {
          organizationId,
          createdById: userId,
          name: input.name.trim(),
          slug: this.slugify(input.name),
          description: input.description?.trim(),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('A project with this name already exists');
      }
      throw error;
    }
  }

  async update(
    userId: string,
    organizationId: string,
    projectId: string,
    input: UpdateProjectDto,
  ) {
    await this.organizations.assertAdministrator(userId, organizationId);
    const existing = await this.prisma.project.findFirst({
      where: { id: projectId, organizationId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Project not found');

    try {
      return await this.prisma.project.update({
        where: { id: projectId },
        data: {
          ...input,
          name: input.name?.trim(),
          slug: input.name ? this.slugify(input.name) : undefined,
          description: input.description?.trim(),
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('A project with this name already exists');
      }
      throw error;
    }
  }

  async remove(userId: string, organizationId: string, projectId: string) {
    await this.organizations.assertAdministrator(userId, organizationId);
    const result = await this.prisma.project.deleteMany({
      where: { id: projectId, organizationId },
    });
    if (result.count === 0) throw new NotFoundException('Project not found');
    return { deleted: true };
  }

  private slugify(value: string): string {
    return value
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 72);
  }
}
