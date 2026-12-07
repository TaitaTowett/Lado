import { OrganizationsService } from '../organizations/organizations.service';
import { PrismaService } from '../common/prisma.service';
import { ProjectsService } from './projects.service';

describe('ProjectsService tenant boundaries', () => {
  const prisma = {
    project: {
      findMany: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      deleteMany: jest.fn(),
    },
  };
  const organizations = {
    assertMember: jest.fn(),
    assertAdministrator: jest.fn(),
  };
  let service: ProjectsService;

  beforeEach(() => {
    jest.clearAllMocks();
    organizations.assertAdministrator.mockResolvedValue(undefined);
    service = new ProjectsService(
      prisma as unknown as PrismaService,
      organizations as unknown as OrganizationsService,
    );
  });

  it('checks organization membership before listing projects', async () => {
    prisma.project.findMany.mockResolvedValue([]);

    await service.list('user-1', 'organization-1');

    expect(organizations.assertMember).toHaveBeenCalledWith(
      'user-1',
      'organization-1',
    );
    expect(prisma.project.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'organization-1' },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('does not create projects unless the caller is an organization admin', async () => {
    organizations.assertAdministrator.mockRejectedValue(new Error('forbidden'));

    await expect(
      service.create('user-1', 'organization-2', { name: 'Private project' }),
    ).rejects.toThrow('forbidden');
    expect(prisma.project.create).not.toHaveBeenCalled();
  });

  it('scopes project deletion by organization as well as project ID', async () => {
    prisma.project.deleteMany.mockResolvedValue({ count: 1 });

    await service.remove('user-1', 'organization-1', 'project-1');

    expect(prisma.project.deleteMany).toHaveBeenCalledWith({
      where: { id: 'project-1', organizationId: 'organization-1' },
    });
  });
});
