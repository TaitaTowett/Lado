import { IsUUID, Matches } from 'class-validator';

export class DomainQuoteDto {
  @IsUUID()
  organizationId!: string;

  @Matches(
    /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i,
  )
  domainName!: string;
}
