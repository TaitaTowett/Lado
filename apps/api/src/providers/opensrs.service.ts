import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';

export interface RegistrantContact {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  address1: string;
  address2?: string;
  city: string;
  state?: string;
  postalCode: string;
  country: string;
  organization?: string;
}

interface OpenSrsReply {
  responseCode: string;
  responseText: string;
  attributes: Record<string, string>;
}

@Injectable()
export class OpenSrsService {
  constructor(private readonly config: ConfigService) {}

  async searchDomains(query: string, limit = 5) {
    const label = query
      .trim()
      .toLowerCase()
      .split('.')[0]
      .replace(/[^a-z0-9-]/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) {
      throw new BadRequestException('Search must contain a valid domain name');
    }

    const tlds = this.config
      .get<string>('OPENSRS_SEARCH_TLDS', 'com,net,org')
      .split(',')
      .map((tld) => tld.trim().toLowerCase().replace(/^\./, ''))
      .filter(Boolean);
    if (
      tlds.length === 0 ||
      tlds.length > 10 ||
      tlds.some((tld) => !/^[a-z]{2,63}$/.test(tld))
    ) {
      throw new ServiceUnavailableException(
        'OPENSRS_SEARCH_TLDS must be a comma-separated list of valid TLDs',
      );
    }

    const candidates = await Promise.all(
      tlds.slice(0, 10).map((tld) => this.quoteDomain(`${label}.${tld}`)),
    );
    return candidates
      .filter((candidate) => candidate.available)
      .slice(0, Math.min(Math.max(limit, 1), 10));
  }

  async quoteDomain(domainName: string) {
    const lookup = await this.request('lookup', {
      domain: domainName,
      no_cache: '1',
    });
    if (lookup.responseCode === '211') {
      return {
        domainName,
        available: false,
        reason: lookup.responseText,
      };
    }
    if (
      lookup.responseCode !== '210' ||
      lookup.attributes.status !== 'available'
    ) {
      throw new BadGatewayException({
        message: 'OpenSRS could not determine domain availability',
        providerCode: lookup.responseCode,
        providerMessage: lookup.responseText,
      });
    }

    const price = await this.request('get_price', {
      domain: domainName,
      period: '1',
      reg_type: 'new',
    });
    const cost = price.attributes.price;
    if (
      price.responseCode !== '200' ||
      !cost ||
      !/^\d+(?:\.\d{1,4})?$/.test(cost)
    ) {
      throw new BadGatewayException({
        message: 'OpenSRS did not return a valid one-year registration price',
        providerCode: price.responseCode,
      });
    }

    return {
      domainName,
      available: true,
      providerCost: this.normalizeMoney(cost),
      currency: this.config
        .get<string>('OPENSRS_CURRENCY', 'USD')
        .toUpperCase(),
    };
  }

  async registerDomain(
    domainName: string,
    expectedCost: string,
    contact: RegistrantContact,
  ): Promise<{ providerOrderId: string }> {
    const latest = await this.quoteDomain(domainName);
    if (
      !latest.available ||
      latest.currency !== 'USD' ||
      latest.providerCost !== this.normalizeMoney(expectedCost)
    ) {
      throw new BadRequestException(
        'The domain is no longer available at the quoted provider price',
      );
    }

    const registrarContact = {
      country: contact.country.toUpperCase(),
      first_name: contact.firstName,
      last_name: contact.lastName,
      org_name: contact.organization ?? '',
      phone: contact.phone,
      email: contact.email,
      address1: contact.address1,
      address2: contact.address2 ?? '',
      city: contact.city,
      state: contact.state ?? '',
      postal_code: contact.postalCode,
    };
    const contactItems = Object.entries(registrarContact).map(([key, value]) =>
      this.item(key, this.escapeXml(value)),
    );
    const contactSet = this.assoc([
      this.item('owner', this.assoc(contactItems)),
      this.item('admin', this.assoc(contactItems)),
      this.item('billing', this.assoc(contactItems)),
    ]);

    const reply = await this.request('sw_register', {
      domain: domainName,
      reg_type: 'new',
      period: '1',
      handle: 'process',
      auto_renew: '0',
      f_whois_privacy: '0',
      custom_nameservers: '0',
      custom_tech_contact: '0',
      contact_set: contactSet,
    });

    if (reply.responseCode !== '200') {
      throw new BadGatewayException({
        message: 'OpenSRS did not complete domain registration',
        providerCode: reply.responseCode,
        providerMessage: reply.responseText,
      });
    }
    return { providerOrderId: reply.attributes.id ?? '' };
  }

  private async request(
    action: string,
    attributes: Record<string, string>,
  ): Promise<OpenSrsReply> {
    const username = this.config.get<string>('OPENSRS_RESELLER_USERNAME');
    const apiKey = this.config.get<string>('OPENSRS_API_KEY');
    const apiUrl = this.config.get<string>(
      'OPENSRS_API_URL',
      'https://horizon.opensrs.net:55443',
    );
    if (!username || !apiKey) {
      throw new ServiceUnavailableException(
        'Domain reseller integration is not configured',
      );
    }
    let url: URL;
    try {
      url = new URL(apiUrl);
    } catch {
      throw new ServiceUnavailableException('OPENSRS_API_URL is invalid');
    }
    if (url.protocol !== 'https:') {
      throw new ServiceUnavailableException('OpenSRS API must use HTTPS');
    }

    const xml = this.envelope(action, attributes);
    const firstSignature = this.md5(`${xml}${apiKey}`);
    const signature = this.md5(`${firstSignature}${apiKey}`);
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/xml',
          'X-Username': username,
          'X-Signature': signature,
        },
        body: xml,
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new BadGatewayException('Could not reach the OpenSRS API');
    }
    if (!response.ok) {
      throw new BadGatewayException(`OpenSRS returned HTTP ${response.status}`);
    }

    const body = await response.text();
    const responseCode = this.extractItem(body, 'response_code');
    if (!responseCode) {
      throw new BadGatewayException('OpenSRS returned an invalid response');
    }
    return {
      responseCode,
      responseText:
        this.extractItem(body, 'response_text') ?? 'OpenSRS request failed',
      attributes: {
        status: this.extractItem(body, 'status') ?? '',
        price: this.extractItem(body, 'price') ?? '',
        id: this.extractItem(body, 'id') ?? '',
      },
    };
  }

  private envelope(action: string, attributes: Record<string, string>): string {
    const items = Object.entries(attributes).map(([key, value]) => {
      if (value.startsWith('<dt_assoc>')) {
        return this.item(key, value);
      }
      return this.item(key, this.escapeXml(value));
    });
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<OPS_envelope><header><version>0.9</version></header><body>',
      '<data_block><dt_assoc>',
      this.item('protocol', 'XCP'),
      this.item('action', action),
      this.item('object', 'domain'),
      this.item('attributes', this.assoc(items)),
      '</dt_assoc></data_block></body></OPS_envelope>',
    ].join('');
  }

  private assoc(items: string[]): string {
    return `<dt_assoc>${items.join('')}</dt_assoc>`;
  }

  private item(key: string, value: string): string {
    return `<item key="${this.escapeXml(key)}">${value}</item>`;
  }

  private extractItem(xml: string, key: string): string | undefined {
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const expression = new RegExp(
      `<item\\s+key=["']${escapedKey}["'][^>]*>([\\s\\S]*?)<\\/item>`,
      'i',
    );
    const match = expression.exec(xml);
    if (!match) return undefined;
    return this.decodeXml(match[1].replace(/<[^>]*>/g, '').trim());
  }

  private escapeXml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  private decodeXml(value: string): string {
    return value
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  private normalizeMoney(value: string): string {
    const [whole, fraction = ''] = value.split('.');
    return `${BigInt(whole)}.${fraction.replace(/0+$/, '') || '0'}`;
  }

  private md5(value: string): string {
    return createHash('md5').update(value, 'utf8').digest('hex');
  }
}
