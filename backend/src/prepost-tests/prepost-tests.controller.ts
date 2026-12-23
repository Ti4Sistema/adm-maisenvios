import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { PERMISSIONS } from '../access/permissions';
import { RequirePermission } from '../access/require-permission.decorator';
import { CurrentAdministrator } from '../auth/current-administrator.decorator';
import { SessionAdministrator } from '../auth/session-administrator';
import { CustomerSearchDto, ListRunsDto, ManualCheckDto, ReferencesDto, StartRunDto } from './dto/prepost-tests.dto';
import { PrepostTestsService } from './prepost-tests.service';

@Controller('prepost-tests')
export class PrepostTestsController {
  constructor(private readonly tests: PrepostTestsService) {}

  @Get('catalog')
  @RequirePermission(PERMISSIONS.PREPOST_TESTS_READ)
  catalog() {
    return this.tests.catalog();
  }

  @Get('runs')
  @RequirePermission(PERMISSIONS.PREPOST_TESTS_READ)
  listRuns(@Query() query: ListRunsDto) {
    return this.tests.listRuns(query);
  }

  @Post('runs')
  @RequirePermission(PERMISSIONS.PREPOST_TESTS_RUN)
  startRun(@Body() dto: StartRunDto, @CurrentAdministrator() actor: SessionAdministrator) {
    return this.tests.startRun(dto, actor);
  }

  @Get('runs/:id')
  @RequirePermission(PERMISSIONS.PREPOST_TESTS_READ)
  getRun(@Param('id', ParseUUIDPipe) id: string) {
    return this.tests.getRun(id);
  }

  @Get('runs/:id/references')
  @RequirePermission(PERMISSIONS.PREPOST_TESTS_READ)
  references(@Param('id', ParseUUIDPipe) id: string, @Query() query: ReferencesDto) {
    return this.tests.references(id, query.environment);
  }

  @Post('manual-checks')
  @RequirePermission(PERMISSIONS.PREPOST_TESTS_RUN)
  manualCheck(@Body() dto: ManualCheckDto, @CurrentAdministrator() actor: SessionAdministrator) {
    return this.tests.manualCheck(dto, actor);
  }

  @Get('customers')
  @RequirePermission(PERMISSIONS.PREPOST_TESTS_RUN)
  searchCustomers(@Query() query: CustomerSearchDto) {
    return this.tests.searchCustomers(query.environment, query.term);
  }
}
