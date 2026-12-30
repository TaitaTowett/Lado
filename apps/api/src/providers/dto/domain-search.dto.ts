import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

export class DomainSearchDto {
  @IsUUID()
  organizationId!: string;

  @IsString()
  query!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10)
  limit?: number;
}
