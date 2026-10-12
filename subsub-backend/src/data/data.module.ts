import { Global, Module } from '@nestjs/common';
import { SlipStorageService } from './slip-storage.service';
import { StoreService } from './store.service';

@Global()
@Module({
  providers: [StoreService, SlipStorageService],
  exports: [StoreService, SlipStorageService],
})
export class DataModule {}
