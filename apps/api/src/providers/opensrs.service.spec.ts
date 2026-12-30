import { ConfigService } from '@nestjs/config';
import { OpenSrsService } from './opensrs.service';

describe('OpenSrsService', () => {
  let fetchMock: jest.SpyInstance;
  let service: OpenSrsService;
  const requests: Array<{ input: RequestInfo | URL; init?: RequestInit }> = [];
  let responses: Response[];

  beforeEach(() => {
    requests.length = 0;
    responses = [];
    const config = {
      get: (name: string, defaultValue?: string) =>
        ({
          OPENSRS_RESELLER_USERNAME: 'reseller',
          OPENSRS_API_KEY: 'test-key',
          OPENSRS_API_URL: 'https://horizon.opensrs.net:55443',
          OPENSRS_CURRENCY: 'USD',
        })[name] ?? defaultValue,
    };
    service = new OpenSrsService(config as unknown as ConfigService);
    fetchMock = jest.spyOn(globalThis, 'fetch');
    fetchMock.mockImplementation(
      (input: RequestInfo | URL, init?: RequestInit) => {
        requests.push({ input, init });
        const response = responses.shift();
        if (!response) throw new Error('Unexpected OpenSRS request');
        return Promise.resolve(response);
      },
    );
  });

  afterEach(() => fetchMock.mockRestore());

  it('checks registry availability before returning provider pricing', async () => {
    responses.push(
      new Response(
        '<item key="response_code">210</item><item key="response_text">Available</item><item key="status">available</item>',
      ),
      new Response(
        '<item key="response_code">200</item><item key="response_text">OK</item><item key="price">20.2000</item>',
      ),
    );

    await expect(service.quoteDomain('example.com')).resolves.toEqual({
      domainName: 'example.com',
      available: true,
      providerCost: '20.2',
      currency: 'USD',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(new Headers(requests[0].init?.headers).get('X-Username')).toBe(
      'reseller',
    );
    expect(requests[1].init?.body).toEqual(
      expect.stringContaining('<item key="action">get_price</item>'),
    );
  });

  it('treats OpenSRS response code 211 as taken even when the lookup succeeded', async () => {
    responses.push(
      new Response(
        '<item key="response_code">211</item><item key="response_text">Domain taken</item><item key="status">taken</item>',
      ),
    );

    await expect(service.quoteDomain('taken.example')).resolves.toEqual({
      domainName: 'taken.example',
      available: false,
      reason: 'Domain taken',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('surfaces registrar errors instead of reporting them as unavailable domains', async () => {
    responses.push(
      new Response(
        '<item key="response_code">720</item><item key="response_text">Supplier unavailable</item>',
      ),
    );

    await expect(service.quoteDomain('example.com')).rejects.toThrow(
      'OpenSRS could not determine domain availability',
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns only available domain candidates from configured TLDs', async () => {
    responses.push(
      new Response(
        '<item key="response_code">210</item><item key="response_text">Available</item><item key="status">available</item>',
      ),
      new Response(
        '<item key="response_code">211</item><item key="response_text">Taken</item><item key="status">taken</item>',
      ),
      new Response(
        '<item key="response_code">211</item><item key="response_text">Taken</item><item key="status">taken</item>',
      ),
      new Response(
        '<item key="response_code">200</item><item key="response_text">OK</item><item key="price">12.00</item>',
      ),
    );

    await expect(service.searchDomains('lado', 1)).resolves.toEqual([
      {
        domainName: 'lado.com',
        available: true,
        providerCost: '12.0',
        currency: 'USD',
      },
    ]);
  });
});
