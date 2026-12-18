import { Module } from '@nestjs/common';
import { ActionManagementModule } from '../action-management/action-management.module';
import { ProductActionsController } from './product-actions.controller';
import { ProductActionsService } from './product-actions.service';
import { QuarterProductsController } from './quarter-products.controller';
import { QuarterProductsService } from './quarter-products.service';
import { QuarterProjectsController } from './quarter-projects.controller';
import { QuarterProjectsService } from './quarter-projects.service';

@Module({
  imports: [ActionManagementModule],
  controllers: [QuarterProjectsController, QuarterProductsController, ProductActionsController],
  providers: [QuarterProjectsService, QuarterProductsService, ProductActionsService],
  exports: [QuarterProductsService],
})
export class QuarterlyPlanningModule {}
