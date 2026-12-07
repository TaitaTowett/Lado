import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class ConnectCloudflareDto {
  @IsString()
  @Matches(/^[a-f0-9]{32}$/i)
  accountId!: string;

  @IsString()
  @MinLength(20)
  @MaxLength(512)
  apiToken!: string;
}
