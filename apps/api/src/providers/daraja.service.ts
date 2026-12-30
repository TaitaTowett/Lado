import {
  BadGatewayException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface DarajaTokenResponse {
  access_token?: string;
}

interface StkPushResponse {
  ResponseCode?: string;
  ResponseDescription?: string;
  MerchantRequestID?: string;
  CheckoutRequestID?: string;
  CustomerMessage?: string;
}

interface StkQueryResponse {
  ResultCode?: string;
  ResultDesc?: string;
}

@Injectable()
export class DarajaService {
  constructor(private readonly config: ConfigService) {}

  assertConfigured(): void {
    this.settings();
    if (
      !this.config.get<string>('MPESA_CONSUMER_KEY') ||
      !this.config.get<string>('MPESA_CONSUMER_SECRET')
    ) {
      throw new ServiceUnavailableException(
        'M-Pesa integration is not configured',
      );
    }
  }

  async initiateStkPush(
    phoneNumber: string,
    amountKes: number,
    orderId: string,
  ) {
    const { baseUrl, shortCode, passkey, callbackUrl } = this.settings();
    const timestamp = this.timestamp();
    const password = Buffer.from(`${shortCode}${passkey}${timestamp}`).toString(
      'base64',
    );
    const response = await this.post<StkPushResponse>(
      `${baseUrl}/mpesa/stkpush/v1/processrequest`,
      {
        BusinessShortCode: shortCode,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: amountKes,
        PartyA: phoneNumber,
        PartyB: shortCode,
        PhoneNumber: phoneNumber,
        CallBackURL: callbackUrl,
        AccountReference: orderId.replace(/-/g, '').slice(0, 12),
        TransactionDesc: 'Lado infrastructure purchase',
      },
    );
    if (response.ResponseCode !== '0' || !response.CheckoutRequestID) {
      throw new BadGatewayException(
        response.ResponseDescription ??
          'Safaricom did not accept the payment request',
      );
    }
    return {
      checkoutRequestId: response.CheckoutRequestID,
      merchantRequestId: response.MerchantRequestID ?? '',
      customerMessage:
        response.CustomerMessage ?? 'Check your phone to complete payment',
    };
  }

  async verifyStkPayment(checkoutRequestId: string): Promise<boolean> {
    const { baseUrl, shortCode, passkey } = this.settings();
    const timestamp = this.timestamp();
    const password = Buffer.from(`${shortCode}${passkey}${timestamp}`).toString(
      'base64',
    );
    const response = await this.post<StkQueryResponse>(
      `${baseUrl}/mpesa/stkpushquery/v1/query`,
      {
        BusinessShortCode: shortCode,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      },
    );
    return response.ResultCode === '0';
  }

  private async post<T>(url: string, body: object): Promise<T> {
    const token = await this.accessToken();
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new BadGatewayException('Could not reach the M-Pesa API');
    }
    let payload: T;
    try {
      payload = (await response.json()) as T;
    } catch {
      throw new BadGatewayException('M-Pesa returned an invalid response');
    }
    if (!response.ok) {
      throw new BadGatewayException(`M-Pesa returned HTTP ${response.status}`);
    }
    return payload;
  }

  private async accessToken(): Promise<string> {
    const { baseUrl } = this.settings();
    const consumerKey = this.config.get<string>('MPESA_CONSUMER_KEY');
    const consumerSecret = this.config.get<string>('MPESA_CONSUMER_SECRET');
    if (!consumerKey || !consumerSecret) {
      throw new ServiceUnavailableException(
        'M-Pesa integration is not configured',
      );
    }
    const credentials = Buffer.from(
      `${consumerKey}:${consumerSecret}`,
    ).toString('base64');
    let response: Response;
    try {
      response = await fetch(
        `${baseUrl}/oauth/v1/generate?grant_type=client_credentials`,
        {
          headers: { Authorization: `Basic ${credentials}` },
          signal: AbortSignal.timeout(15_000),
        },
      );
    } catch {
      throw new BadGatewayException('Could not reach the M-Pesa API');
    }
    if (!response.ok) {
      throw new BadGatewayException(`M-Pesa returned HTTP ${response.status}`);
    }
    const payload = (await response.json()) as DarajaTokenResponse;
    if (!payload.access_token) {
      throw new BadGatewayException('M-Pesa did not return an access token');
    }
    return payload.access_token;
  }

  private settings() {
    const environment = this.config.get<string>(
      'DARAJA_ENV',
      this.config.get<string>('MPESA_ENV', 'sandbox'),
    );
    if (environment !== 'sandbox' && environment !== 'production') {
      throw new ServiceUnavailableException(
        'MPESA_ENV must be sandbox or production',
      );
    }
    const defaultBaseUrl =
      environment === 'production'
        ? 'https://api.safaricom.co.ke'
        : 'https://sandbox.safaricom.co.ke';
    const baseUrl = this.config
      .get<string>('DARAJA_BASE_URL', defaultBaseUrl)
      .replace(/\/$/, '');
    const shortCode = this.config.get<string>('MPESA_SHORTCODE');
    const passkey = this.config.get<string>('MPESA_PASSKEY');
    const callbackUrl = this.config.get<string>('MPESA_CALLBACK_URL');
    if (!shortCode || !passkey || !callbackUrl) {
      throw new ServiceUnavailableException(
        'M-Pesa integration is not configured',
      );
    }
    let base: URL;
    try {
      base = new URL(baseUrl);
    } catch {
      throw new ServiceUnavailableException('DARAJA_BASE_URL is invalid');
    }
    if (base.protocol !== 'https:') {
      throw new ServiceUnavailableException('Daraja API must use HTTPS');
    }
    let callback: URL;
    try {
      callback = new URL(callbackUrl);
    } catch {
      throw new ServiceUnavailableException('MPESA_CALLBACK_URL is invalid');
    }
    if (callback.protocol !== 'https:' && environment === 'production') {
      throw new ServiceUnavailableException(
        'Production M-Pesa callback URL must use HTTPS',
      );
    }
    return { baseUrl, shortCode, passkey, callbackUrl };
  }

  private timestamp(): string {
    return new Date()
      .toISOString()
      .replace(/[-:TZ.]/g, '')
      .slice(0, 14);
  }
}
