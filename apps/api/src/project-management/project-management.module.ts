import { Module } from '@nestjs/common';
import { MilestonesController } from './milestones.controller';
import { MilestonesService } from './milestones.service';
import { DeliverablesController } from './deliverables.controller';
import { ProjectItemsService } from './project-items.service';
import { ProjectTasksController } from './project-tasks.controller';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';

@Module({
  controllers: [ProjectsController, MilestonesController, ProjectTasksController, DeliverablesController],
  providers: [ProjectsService, MilestonesService, ProjectItemsService],
  exports: [ProjectsService, MilestonesService, ProjectItemsService],
})
export class ProjectManagementModule {}
