import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class RegistrantContactDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName!: string;

  @IsEmail()
  @MaxLength(320)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(24)
  phone!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  address1!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  address2?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(100)
  city!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  state?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  postalCode!: string;

  @Matches(/^[A-Za-z]{2}$/)
  country!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  organization?: string;
}

export class DomainOrderDto {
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

  @ValidateNested()
  @Type(() => RegistrantContactDto)
  contact!: RegistrantContactDto;
}
