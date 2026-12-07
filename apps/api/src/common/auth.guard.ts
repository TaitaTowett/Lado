import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { AgentTokensService } from '../auth/agent-tokens.service';

export const IS_PUBLIC_KEY = 'isPublic';

export interface AuthenticatedUser {
  sub: string;
  email: string;
  authMethod?: 'session' | 'agent-token';
  agentTokenId?: string;
  scopes?: string[];
}

type AuthRequest = Omit<Request, 'cookies'> & {
  cookies?: Record<string, unknown>;
  user?: AuthenticatedUser;
};

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    private readonly agentTokens: AgentTokensService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthRequest>();
    const authorization = request.get('authorization');
    if (authorization !== undefined) {
      const match = /^Bearer\s+(\S+)$/i.exec(authorization);
      if (!match) throw new UnauthorizedException('Invalid bearer token');
      request.user = await this.agentTokens.authenticate(match[1]);
      return true;
    }

    const token = request.cookies?.lado_access;
    if (typeof token !== 'string') {
      throw new UnauthorizedException('Authentication required');
    }

    try {
      request.user = {
        ...(await this.jwt.verifyAsync<AuthenticatedUser>(token)),
        authMethod: 'session',
      };
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired session');
    }
  }
}
