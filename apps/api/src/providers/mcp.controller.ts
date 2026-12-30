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
import { CommerceService } from './commerce.service';

type McpRequest = Request & { user?: AuthenticatedUser };
const DOMAIN_PATTERN =
  /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const contactSchema = z.object({
  firstName: z.string().min(1).max(100),
  lastName: z.string().min(1).max(100),
  email: z.email(),
  phone: z.string().min(8).max(24),
  address1: z.string().min(1).max(100),
  address2: z.string().max(100).optional(),
  city: z.string().min(1).max(100),
  state: z.string().max(100).optional(),
  postalCode: z.string().min(1).max(20),
  country: z.string().regex(/^[A-Za-z]{2}$/),
  organization: z.string().max(120).optional(),
});

@Controller()
@ApiTags('MCP')
@ApiBearerAuth('agentToken')
export class McpController {
  constructor(
    private readonly cloudflare: CloudflareService,
    private readonly commerce: CommerceService,
  ) {}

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
          'Lado provides domain and free-tier Cloudflare Pages purchases. Always show the itemized current quote in KES, including any provider charge and the separate USD $2 Lado fee, then obtain explicit user approval for the exact KES total before starting M-Pesa payment. Quotes expire after 15 minutes. Domain registration is non-refundable. Hosting uses the organization’s connected Cloudflare account and requires its GitHub integration to be authorized; only Cloudflare Pages free-tier hosting is supported.',
      },
    );
    const scopes = new Set(user.scopes ?? []);

    if (scopes.has('domains:read')) {
      server.registerTool(
        'domains_search',
        {
          description:
            'Check a short list of configured TLDs against the Lado OpenSRS reseller account and return currently available candidates with provider prices. Call domains_quote for the exact itemized KES quote before asking the user to buy.',
          inputSchema: {
            organizationId: z.string().uuid(),
            query: z.string().min(1).max(100),
            limit: z.number().int().min(1).max(10).optional(),
          },
        },
        async ({ organizationId, query, limit }) => {
          requireAgentScope(user, 'domains:read');
          return this.result(
            await this.commerce.searchDomains(
              user.sub,
              organizationId,
              query,
              limit,
            ),
          );
        },
      );
      server.registerTool(
        'domains_quote',
        {
          description:
            'Check current availability and create a 15-minute itemized domain quote. The quote shows provider cost, the separate $2 Lado fee, the CBK USD/KES rate, and the exact M-Pesa total. Show this quote to the user before purchase.',
          inputSchema: {
            organizationId: z.string().uuid(),
            domainName: z.string().regex(DOMAIN_PATTERN),
          },
        },
        async ({ organizationId, domainName }) => {
          requireAgentScope(user, 'domains:read');
          return this.result(
            await this.commerce.quoteDomain(
              user.sub,
              organizationId,
              domainName.toLowerCase(),
            ),
          );
        },
      );
    }

    if (scopes.has('domains:purchase')) {
      server.registerTool(
        'domains_purchase',
        {
          description:
            'Start an M-Pesa STK Push for a valid domain quote after obtaining explicit user approval of that exact KES total. The registrant contact is submitted to the registrar. Do not retry if the response is uncertain; check order status.',
          inputSchema: {
            organizationId: z.string().uuid(),
            quoteId: z.string().uuid(),
            confirmedAmountKes: z.number().int().positive(),
            userConfirmedPurchase: z.boolean(),
            phoneNumber: z.string().min(10).max(16),
            contact: contactSchema,
          },
        },
        async ({
          organizationId,
          quoteId,
          confirmedAmountKes,
          userConfirmedPurchase,
          phoneNumber,
          contact,
        }) => {
          requireAgentScope(user, 'domains:purchase');
          return this.result(
            await this.commerce.startDomainPurchase(
              user.sub,
              organizationId,
              quoteId,
              confirmedAmountKes,
              userConfirmedPurchase,
              phoneNumber,
              contact,
            ),
          );
        },
      );
      server.registerTool(
        'domains_order_status',
        {
          description:
            'Check payment verification and domain registration status for a previously created order. Use this rather than starting another payment if an earlier response was uncertain.',
          inputSchema: { orderId: z.string().uuid() },
        },
        async ({ orderId }) => {
          requireAgentScope(user, 'domains:purchase');
          return this.result(
            await this.commerce.getOrder(user.sub, orderId, 'DOMAIN'),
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

    if (scopes.has('hosting:purchase')) {
      server.registerTool(
        'hosting_pages_quote',
        {
          description:
            'Create a 15-minute quote for a Cloudflare Pages free-tier project. The provider price is $0 and Lado adds a separate $2 service fee. If attaching a domain, it must already have been purchased through Lado for this organization.',
          inputSchema: {
            organizationId: z.string().uuid(),
            projectName: z.string().regex(/^[a-z0-9][a-z0-9-]{0,57}$/),
            repositoryOwner: z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/),
            repositoryName: z.string().regex(/^[A-Za-z0-9_.-]{1,100}$/),
            productionBranch: z
              .string()
              .min(1)
              .max(255)
              .regex(/^(?![.-])(?!.*\.\.)[A-Za-z0-9._/@-]+$/),
            buildCommand: z.string().max(200).optional(),
            buildDirectory: z
              .string()
              .regex(/^[A-Za-z0-9_./-]{1,100}$/)
              .optional(),
            customDomain: z.string().regex(DOMAIN_PATTERN).optional(),
          },
        },
        async (input) => {
          requireAgentScope(user, 'hosting:purchase');
          return this.result(
            await this.commerce.quoteHosting(
              user.sub,
              input.organizationId,
              input,
            ),
          );
        },
      );
      server.registerTool(
        'hosting_pages_purchase',
        {
          description:
            'Start M-Pesa payment for a quoted Cloudflare Pages free-tier project after the user approves the exact KES total. The organization must have Cloudflare Pages access and GitHub authorization already configured.',
          inputSchema: {
            organizationId: z.string().uuid(),
            quoteId: z.string().uuid(),
            confirmedAmountKes: z.number().int().positive(),
            userConfirmedPurchase: z.boolean(),
            phoneNumber: z.string().min(10).max(16),
          },
        },
        async ({
          organizationId,
          quoteId,
          confirmedAmountKes,
          userConfirmedPurchase,
          phoneNumber,
        }) => {
          requireAgentScope(user, 'hosting:purchase');
          return this.result(
            await this.commerce.startHostingPurchase(
              user.sub,
              organizationId,
              quoteId,
              confirmedAmountKes,
              userConfirmedPurchase,
              phoneNumber,
            ),
          );
        },
      );
      server.registerTool(
        'hosting_pages_order_status',
        {
          description:
            'Check M-Pesa payment verification and Cloudflare Pages project creation status for a previously created hosting order.',
          inputSchema: { orderId: z.string().uuid() },
        },
        async ({ orderId }) => {
          requireAgentScope(user, 'hosting:purchase');
          return this.result(
            await this.commerce.getOrder(user.sub, orderId, 'HOSTING'),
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
