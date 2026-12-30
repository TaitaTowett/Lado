import { IsOptional, IsUUID, Matches, MaxLength } from 'class-validator';

export class HostingQuoteDto {
  @IsUUID()
  organizationId!: string;

  @Matches(/^[a-z0-9][a-z0-9-]{0,57}$/)
  projectName!: string;

  @Matches(/^[A-Za-z0-9_.-]{1,100}$/)
  repositoryOwner!: string;

  @Matches(/^[A-Za-z0-9_.-]{1,100}$/)
  repositoryName!: string;

  @Matches(/^(?![.-])(?!.*\.\.)[A-Za-z0-9._/@-]{1,255}$/)
  productionBranch!: string;

  @IsOptional()
  @MaxLength(200)
  buildCommand?: string;

  @IsOptional()
  @Matches(/^[A-Za-z0-9_./-]{1,100}$/)
  buildDirectory?: string;

  @IsOptional()
  @Matches(/^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i)
  customDomain?: string;
}
