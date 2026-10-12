import { Global, Module } from '@nestjs/common';
import { LineAuthGuard } from '../common/guards/line-auth.guard';
import { AuthController } from './auth.controller';
import { LineTokenService } from './line-token.service';

@Global()
@Module({
  controllers: [AuthController],
  providers: [LineTokenService, LineAuthGuard],
  exports: [LineTokenService, LineAuthGuard],
})
export class AuthModule {}
