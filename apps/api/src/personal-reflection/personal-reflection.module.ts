import { Module } from '@nestjs/common';
import { UserPreferencesModule } from '../user-preferences/user-preferences.module';
import { PersonalReflectionController } from './personal-reflection.controller';
import { PersonalReflectionService } from './personal-reflection.service';

@Module({
  imports: [UserPreferencesModule],
  controllers: [PersonalReflectionController],
  providers: [PersonalReflectionService],
})
export class PersonalReflectionModule {}
