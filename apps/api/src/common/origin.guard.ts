import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: { authMethod?: string } }>();
    if (request.user?.authMethod === 'agent-token') return true;
    const origin = request.get('origin');
    if (SAFE_METHODS.has(request.method) || !origin) return true;

    const trustedOrigin = this.config.get<string>('WEB_ORIGIN');
    if (origin !== trustedOrigin) {
      throw new ForbiddenException('Untrusted request origin');
    }
    return true;
  }
}
