import { ForbiddenException } from '@nestjs/common';
import type { AuthenticatedUser } from '../common/auth.guard';

export const AGENT_TOKEN_SCOPES = [
  'domains:read',
  'domains:purchase',
  'hosting:read',
  'hosting:deploy',
  'hosting:purchase',
] as const;

export type AgentTokenScope = (typeof AGENT_TOKEN_SCOPES)[number];

export function requireAgentScope(
  user: AuthenticatedUser,
  scope: AgentTokenScope,
): void {
  if (user.authMethod === 'agent-token' && !user.scopes?.includes(scope)) {
    throw new ForbiddenException(`Agent token requires the ${scope} scope`);
  }
}
