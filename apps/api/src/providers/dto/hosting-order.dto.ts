import {
  IsBoolean,
  IsInt,
  IsUUID,
  Max,
  Min,
  MinLength,
  IsString,
  MaxLength,
} from 'class-validator';

export class HostingOrderDto {
  @IsUUID()
  organizationId!: string;

  @IsUUID()
  quoteId!: string;

  @IsInt()
  @Min(1)
  @Max(100000000)
  confirmedAmountKes!: number;

  @IsBoolean()
  userConfirmedPurchase!: boolean;

  @IsString()
  @MinLength(10)
  @MaxLength(16)
  phoneNumber!: string;
}
