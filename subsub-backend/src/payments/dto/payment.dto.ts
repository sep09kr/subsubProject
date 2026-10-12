import { IsString, Length } from 'class-validator';

export class RejectSlipDto {
  @IsString()
  @Length(1, 200)
  reason!: string;
}
