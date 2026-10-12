import { BillingCycleType, Category } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';

/** = SubscriptionInput ของ frontend (src/shared/types.ts) — ใช้ทั้งเพิ่มและแก้ */
export class SubscriptionDto {
  @IsString() @Length(1, 100) service_name!: string;
  @IsString() @Matches(/^\d{1,8}(\.\d{1,2})?$/) price!: string;
  @IsEnum(Category) category!: Category;
  @IsEnum(BillingCycleType) _billing_cycle!: BillingCycleType;
  @IsInt() @Min(1) @Max(31) _billing_day!: number;
  @IsOptional() @IsString() @Matches(/^\d{4}-\d{2}-\d{2}$/) billing_date?: string; // รายปีเท่านั้น
}
