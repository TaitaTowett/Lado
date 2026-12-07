import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsOptional,
  Matches,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { AGENT_TOKEN_SCOPES } from '../agent-token-scopes';

export class CreateAgentTokenDto {
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  @Matches(/\S/)
  name!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(AGENT_TOKEN_SCOPES.length)
  @IsIn(AGENT_TOKEN_SCOPES, { each: true })
  scopes!: (typeof AGENT_TOKEN_SCOPES)[number][];

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;
}
