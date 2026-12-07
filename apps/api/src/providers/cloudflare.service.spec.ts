import { ConflictException } from '@nestjs/common';
import { ProviderConnectionsService } from './provider-connections.service';
import { CloudflareService } from './cloudflare.service';

describe('CloudflareService domain registration', () => {
  const connections = {
    credentials: jest.fn().mockResolvedValue({
      accountId: '0123456789abcdef0123456789abcdef',
      apiToken: 'cloudflare-api-token',
    }),
  };
  let service: CloudflareService;
  let fetchMock: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CloudflareService(
      connections as unknown as ProviderConnectionsService,
    );
    fetchMock = jest.spyOn(globalThis, 'fetch');
  });

  afterEach(() => {
    fetchMock.mockRestore();
  });

  it('does not register when the current price differs from the confirmed price', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          result: {
            domains: [
              {
                name: 'example.dev',
                registrable: true,
                tier: 'standard',
                pricing: { currency: 'USD', registration_cost: '12.00' },
              },
            ],
          },
        }),
        { status: 200 },
      ),
    );

    await expect(
      service.registerDomain('user-1', 'org-1', 'example.dev', '10.00', 'USD'),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('disables auto-renew when registering at the confirmed price', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            result: {
              domains: [
                {
                  name: 'example.dev',
                  registrable: true,
                  tier: 'standard',
                  pricing: { currency: 'USD', registration_cost: '10.00' },
                },
              ],
            },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ success: true, result: { state: 'succeeded' } }),
          { status: 201 },
        ),
      );

    await service.registerDomain(
      'user-1',
      'org-1',
      'example.dev',
      '10.00',
      'USD',
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('/registrar/registrations'),
      expect.objectContaining({
        body: JSON.stringify({
          domain_name: 'example.dev',
          auto_renew: false,
        }),
      }),
    );
  });
});
