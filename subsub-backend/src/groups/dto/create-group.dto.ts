import { BillingCycleType, Category } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';

const MONEY = /^\d{1,8}(\.\d{1,2})?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** = CreateGroupInput ของ frontend (src/shared/types.ts) — ใช้ทั้งสร้างและแก้กลุ่ม [H8] */
export class CreateGroupDto {
  @IsString() @Length(1, 100) service_name!: string;
  @IsString() @Matches(MONEY) total_price!: string;
  @IsInt() @Min(2) @Max(20) max_slots!: number; // รวมโฮสต์
  @IsInt() @Min(1) @Max(31) billing_day!: number;
  @IsOptional() @IsString() @Matches(ISO_DATE) billing_date_full?: string; // รายปี: วันที่เลือกจากปฏิทิน
  @IsEnum(Category) category!: Category;
  @IsString() @Length(1, 50) bank_name!: string;
  @IsString() @Length(1, 20) bank_account!: string;
  @IsString() @Length(1, 100) account_holder!: string;
  @IsEnum(BillingCycleType) billing_cycle!: BillingCycleType;
}
