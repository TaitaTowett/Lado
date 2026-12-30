import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { AuthModule } from './auth/auth.module';
import { AuthGuard } from './common/auth.guard';
import { OriginGuard } from './common/origin.guard';
import { PrismaModule } from './common/prisma.module';
import { OrganizationsModule } from './organizations/organizations.module';
import { ProjectsModule } from './projects/projects.module';
import { AppController } from './app.controller';
import { ProvidersModule } from './providers/providers.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['../../.env', '.env'],
      validate: (environment: Record<string, unknown>) => {
        const secret = environment.AUTH_JWT_SECRET;
        if (typeof secret !== 'string' || secret.length < 32) {
          throw new Error(
            'AUTH_JWT_SECRET must contain at least 32 characters',
          );
        }
        const webOrigin = environment.WEB_ORIGIN;
        if (
          typeof webOrigin !== 'string' ||
          new URL(webOrigin).origin !== webOrigin
        ) {
          throw new Error('WEB_ORIGIN must be a valid origin without a path');
        }
        const sameSite = environment.COOKIE_SAME_SITE;
        if (
          sameSite !== undefined &&
          sameSite !== 'lax' &&
          sameSite !== 'none' &&
          sameSite !== 'strict'
        ) {
          throw new Error('COOKIE_SAME_SITE must be lax, none, or strict');
        }
        const providerKey = environment.PROVIDER_ENCRYPTION_KEY;
        if (
          typeof providerKey === 'string' &&
          providerKey !== '' &&
          !/^[a-f0-9]{64}$/i.test(providerKey)
        ) {
          throw new Error(
            'PROVIDER_ENCRYPTION_KEY must be 64 hexadecimal characters',
          );
        }
        const commerceKey = environment.COMMERCE_ENCRYPTION_KEY;
        if (
          typeof commerceKey === 'string' &&
          commerceKey !== '' &&
          !/^[a-f0-9]{64}$/i.test(commerceKey)
        ) {
          throw new Error(
            'COMMERCE_ENCRYPTION_KEY must be 64 hexadecimal characters',
          );
        }
        const fxAdminKey = environment.FX_ADMIN_API_KEY;
        if (
          typeof fxAdminKey === 'string' &&
          fxAdminKey !== '' &&
          fxAdminKey.length < 32
        ) {
          throw new Error(
            'FX_ADMIN_API_KEY must contain at least 32 characters',
          );
        }
        return environment;
      },
    }),
    PrismaModule,
    AuthModule,
    OrganizationsModule,
    ProjectsModule,
    ProvidersModule,
  ],
  controllers: [AppController],
  providers: [
    { provide: APP_GUARD, useExisting: AuthGuard },
    { provide: APP_GUARD, useClass: OriginGuard },
  ],
})
export class AppModule {}
