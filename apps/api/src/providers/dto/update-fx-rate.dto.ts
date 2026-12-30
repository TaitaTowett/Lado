import { Matches } from 'class-validator';

export class UpdateFxRateDto {
  @Matches(/^\d+(?:\.\d{1,6})?$/)
  rate!: string;
}
