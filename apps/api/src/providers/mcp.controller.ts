import {
  All,
  Controller,
  UnauthorizedException,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import type { Request, Response } from 'express';
import type { AuthenticatedUser } from '../common/auth.guard';
import { requireAgentScope } from '../auth/agent-token-scopes';
import { CloudflareService } from './cloudflare.service';

type McpRequest = Request & { user?: AuthenticatedUser };
const DOMAIN_PATTERN =
  /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

@Controller()
@ApiTags('MCP')
@ApiBearerAuth('agentToken')
export class McpController {
  constructor(private readonly cloudflare: CloudflareService) {}

  @All('mcp')
  async handle(
    @Req() request: McpRequest,
    @Res() response: Response,
  ): Promise<void> {
    const user = request.user;
    if (user?.authMethod !== 'agent-token') {
      throw new UnauthorizedException(
        'The remote MCP endpoint requires an agent bearer token',
      );
    }

    const server = this.createServer(user);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });
    await server.connect(transport);
    try {
      await transport.handleRequest(request, response, request.body);
    } finally {
      await server.close();
    }
  }

  private createServer(user: AuthenticatedUser): McpServer {
    const server = new McpServer(
      { name: 'lado-infrastructure', version: '1.0.0' },
      {
        instructions:
          'Lado provides infrastructure tools for domains and Cloudflare Pages. Before registering a domain, show the user the current price from a real-time check and obtain explicit approval. Registration is non-refundable; pass the exact confirmed price and currency. Deployments require an existing Cloudflare Pages project connected to an authorized Git repository.',
      },
    );
    const scopes = new Set(user.scopes ?? []);

    if (scopes.has('domains:read')) {
      server.registerTool(
        'domains_search',
        {
          description:
            'Search Cloudflare Registrar for candidate domains. Search results are indicative; check availability and price before purchase.',
          inputSchema: {
            organizationId: z.string().uuid(),
            query: z.string().min(1).max(100),
            limit: z.number().int().min(1).max(10).optional(),
          },
        },
        async ({ organizationId, query, limit }) => {
          requireAgentScope(user, 'domains:read');
          return this.result(
            await this.cloudflare.searchDomains(
              user.sub,
              organizationId,
              query,
              limit,
            ),
          );
        },
      );

      server.registerTool(
        'domains_check',
        {
          description:
            'Check current domain availability and registration price. Use immediately before registration.',
          inputSchema: {
            organizationId: z.string().uuid(),
            domains: z.array(z.string().regex(DOMAIN_PATTERN)).min(1).max(20),
          },
        },
        async ({ organizationId, domains }) => {
          requireAgentScope(user, 'domains:read');
          return this.result(
            await this.cloudflare.checkDomains(
              user.sub,
              organizationId,
              domains.map((domain) => domain.toLowerCase()),
            ),
          );
        },
      );
    }

    if (scopes.has('domains:purchase')) {
      server.registerTool(
        'domains_register',
        {
          description:
            'Register and charge for a domain only after the user explicitly approves its exact current price. Successful registrations are non-refundable and auto-renew is disabled.',
          inputSchema: {
            organizationId: z.string().uuid(),
            domainName: z.string().regex(DOMAIN_PATTERN),
            expectedRegistrationCost: z.string().regex(/^\d+(?:\.\d{1,4})?$/),
            expectedCurrency: z.string().regex(/^[A-Za-z]{3}$/),
            userConfirmedPurchase: z.boolean(),
          },
        },
        async ({
          organizationId,
          domainName,
          expectedRegistrationCost,
          expectedCurrency,
          userConfirmedPurchase,
        }) => {
          requireAgentScope(user, 'domains:purchase');
          if (!userConfirmedPurchase) {
            throw new Error(
              'Registration requires explicit user approval after showing the exact current price.',
            );
          }
          return this.result(
            await this.cloudflare.registerDomain(
              user.sub,
              organizationId,
              domainName.toLowerCase(),
              expectedRegistrationCost,
              expectedCurrency.toUpperCase(),
            ),
          );
        },
      );
    }

    if (scopes.has('hosting:read')) {
      server.registerTool(
        'hosting_pages_list_projects',
        {
          description: 'List Cloudflare Pages projects in an organization.',
          inputSchema: { organizationId: z.string().uuid() },
        },
        async ({ organizationId }) => {
          requireAgentScope(user, 'hosting:read');
          return this.result(
            await this.cloudflare.listPagesProjects(user.sub, organizationId),
          );
        },
      );

      server.registerTool(
        'hosting_pages_list_deployments',
        {
          description:
            'List recent production or preview deployments for a Pages project.',
          inputSchema: {
            organizationId: z.string().uuid(),
            projectName: z
              .string()
              .regex(/^[a-z0-9][a-z0-9-]*$/)
              .max(58),
            environment: z.enum(['production', 'preview']).optional(),
          },
        },
        async ({ organizationId, projectName, environment }) => {
          requireAgentScope(user, 'hosting:read');
          return this.result(
            await this.cloudflare.listPagesDeployments(
              user.sub,
              organizationId,
              projectName,
              environment,
            ),
          );
        },
      );
    }

    if (scopes.has('hosting:deploy')) {
      server.registerTool(
        'hosting_pages_deploy_branch',
        {
          description:
            'Deploy a Git branch to an existing Cloudflare Pages project. The project must already be connected to an authorized Git repository.',
          inputSchema: {
            organizationId: z.string().uuid(),
            projectName: z
              .string()
              .regex(/^[a-z0-9][a-z0-9-]*$/)
              .max(58),
            branch: z
              .string()
              .min(1)
              .max(255)
              .regex(/^(?![.-])(?!.*\.\.)[A-Za-z0-9._/@-]+$/),
          },
        },
        async ({ organizationId, projectName, branch }) => {
          requireAgentScope(user, 'hosting:deploy');
          return this.result(
            await this.cloudflare.deployPagesBranch(
              user.sub,
              organizationId,
              projectName,
              branch,
            ),
          );
        },
      );
    }

    return server;
  }

  private result(value: unknown) {
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(value) }],
    };
  }
}
