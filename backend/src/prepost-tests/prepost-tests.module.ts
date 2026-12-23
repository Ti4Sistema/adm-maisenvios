import { Module } from '@nestjs/common';
import { MaisEnviosApi } from './maisenvios-api';
import { PrepostTestsController } from './prepost-tests.controller';
import { PrepostTestsService } from './prepost-tests.service';

@Module({
  controllers: [PrepostTestsController],
  providers: [PrepostTestsService, MaisEnviosApi],
})
export class PrepostTestsModule {}
