import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { ProviderConnectionsService } from './provider-connections.service';

interface CloudflareEnvelope<T> {
  success: boolean;
  errors?: Array<{ code?: number; message?: string }>;
  result?: T;
}

interface CloudflareDomain {
  name: string;
  registrable: boolean;
  tier?: string;
  reason?: string;
  pricing?: {
    currency?: string;
    registration_cost?: string;
    renewal_cost?: string;
  };
}

export interface PagesProjectInput {
  projectName: string;
  repositoryOwner: string;
  repositoryName: string;
  productionBranch: string;
  buildCommand?: string;
  buildDirectory?: string;
  customDomain?: string;
}

@Injectable()
export class CloudflareService {
  constructor(private readonly connections: ProviderConnectionsService) {}

  async searchDomains(
    userId: string,
    organizationId: string,
    query: string,
    limit = 5,
  ) {
    const params = new URLSearchParams({ q: query, limit: String(limit) });
    const response = await this.request<{ domains: CloudflareDomain[] }>(
      userId,
      organizationId,
      `/registrar/domain-search?${params}`,
    );
    return response.domains;
  }

  async checkDomains(
    userId: string,
    organizationId: string,
    domains: string[],
  ) {
    const response = await this.request<{ domains: CloudflareDomain[] }>(
      userId,
      organizationId,
      '/registrar/domain-check',
      { method: 'POST', body: JSON.stringify({ domains }) },
    );
    return response.domains;
  }

  async registerDomain(
    userId: string,
    organizationId: string,
    domainName: string,
    expectedRegistrationCost: string,
    expectedCurrency: string,
  ) {
    const [domain] = await this.checkDomains(userId, organizationId, [
      domainName,
    ]);
    if (!domain || domain.name.toLowerCase() !== domainName.toLowerCase()) {
      throw new BadGatewayException(
        'Cloudflare returned no result for the requested domain',
      );
    }
    if (!domain.registrable || domain.tier === 'premium') {
      throw new BadRequestException({
        message: 'Domain is not available for API registration',
        reason: domain.reason ?? domain.tier,
      });
    }

    const currentCost = domain.pricing?.registration_cost;
    const currentCurrency = domain.pricing?.currency?.toUpperCase();
    if (
      !currentCost ||
      !currentCurrency ||
      this.normalizeMoney(currentCost) !==
        this.normalizeMoney(expectedRegistrationCost) ||
      currentCurrency !== expectedCurrency.toUpperCase()
    ) {
      throw new ConflictException({
        message:
          'Availability or price changed. Check the domain again and confirm the current price before registering.',
        currentRegistrationCost: currentCost,
        currentCurrency,
      });
    }

    return this.request(userId, organizationId, '/registrar/registrations', {
      method: 'POST',
      body: JSON.stringify({
        domain_name: domain.name,
        auto_renew: false,
      }),
    });
  }

  async listPagesProjects(userId: string, organizationId: string) {
    const response = await this.request<unknown>(
      userId,
      organizationId,
      '/pages/projects?per_page=10',
    );
    return response;
  }

  async assertPagesAccess(
    userId: string,
    organizationId: string,
    projectName: string,
  ): Promise<void> {
    const result = await this.listPagesProjects(userId, organizationId);
    if (
      Array.isArray(result) &&
      result.some(
        (project) =>
          typeof project === 'object' &&
          project !== null &&
          'name' in project &&
          project.name === projectName,
      )
    ) {
      throw new ConflictException(
        'A Cloudflare Pages project with this name already exists',
      );
    }
  }

  async createPagesProject(
    userId: string,
    organizationId: string,
    input: PagesProjectInput,
  ) {
    const project = await this.request(
      userId,
      organizationId,
      '/pages/projects',
      {
        method: 'POST',
        body: JSON.stringify({
          name: input.projectName,
          production_branch: input.productionBranch,
          source: {
            type: 'github',
            config: {
              owner: input.repositoryOwner,
              repo_name: input.repositoryName,
              production_branch: input.productionBranch,
            },
          },
          build_config: {
            build_command: input.buildCommand ?? 'npm run build',
            destination_dir: input.buildDirectory ?? 'out',
          },
        }),
      },
    );
    if (input.customDomain) {
      await this.request(
        userId,
        organizationId,
        `/pages/projects/${encodeURIComponent(input.projectName)}/domains`,
        {
          method: 'POST',
          body: JSON.stringify({ name: input.customDomain }),
        },
      );
    }
    return { project, customDomain: input.customDomain ?? null };
  }

  async deployPagesBranch(
    userId: string,
    organizationId: string,
    projectName: string,
    branch: string,
  ) {
    const body = new FormData();
    body.set('branch', branch);
    return this.request(
      userId,
      organizationId,
      `/pages/projects/${encodeURIComponent(projectName)}/deployments`,
      { method: 'POST', body },
    );
  }

  async listPagesDeployments(
    userId: string,
    organizationId: string,
    projectName: string,
    environment?: 'production' | 'preview',
  ) {
    const params = new URLSearchParams({ per_page: '10' });
    if (environment) params.set('env', environment);
    return this.request(
      userId,
      organizationId,
      `/pages/projects/${encodeURIComponent(projectName)}/deployments?${params}`,
    );
  }

  private async request<T>(
    userId: string,
    organizationId: string,
    path: string,
    init: { method?: string; body?: BodyInit } = {},
  ): Promise<T> {
    const { accountId, apiToken } = await this.connections.credentials(
      userId,
      organizationId,
    );
    const headers = new Headers({ Authorization: `Bearer ${apiToken}` });
    if (typeof init.body === 'string') {
      headers.set('Content-Type', 'application/json');
    }

    let response: Response;
    try {
      response = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}${path}`,
        { ...init, headers },
      );
    } catch {
      throw new BadGatewayException('Could not reach the Cloudflare API');
    }

    let payload: CloudflareEnvelope<T>;
    try {
      payload = (await response.json()) as CloudflareEnvelope<T>;
    } catch {
      throw new BadGatewayException(
        'Cloudflare returned an invalid API response',
      );
    }
    if (!response.ok || !payload.success) {
      const providerError = payload.errors?.[0];
      throw new BadGatewayException({
        message: providerError?.message ?? 'Cloudflare API request failed',
        providerCode: providerError?.code,
      });
    }
    if (payload.result === undefined) {
      throw new BadGatewayException('Cloudflare returned no result');
    }
    return payload.result;
  }

  private normalizeMoney(value: string): string {
    if (!/^\d+(?:\.\d{1,4})?$/.test(value)) return '';
    const [whole, fraction = ''] = value.split('.');
    return `${BigInt(whole)}.${fraction.replace(/0+$/, '') || '0'}`;
  }
}
