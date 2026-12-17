import { ThrottlerModule } from '@nestjs/throttler';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { HealthController } from './health.controller';
import { MealImageController } from './workspace/meal-image.controller';
import { PlanWorkflowsController } from './workspace/plan-workflows.controller';
import { MealImageService } from './workspace/meal-image.service';
import { WorkspaceController } from './workspace/workspace.controller';
import { AuthModule } from './auth/auth.module';
import { DashboardController } from './dashboard/dashboard.controller';
import { createMealImageStore, GRIDFS_MEAL_IMAGE_STORE, GridFsMealImageStore, MEAL_IMAGE_STORE, MealImageStore } from './workspace/meal-image.store';
import { Connection } from 'mongoose';
import { getConnectionToken } from '@nestjs/mongoose';
import { PersistenceModule } from './persistence/persistence.module';
import { MealTemplateController, RecognitionNutritionController } from './planning/meal-template.controller';
import { MealTemplateService } from './planning/meal-template.service';
import { AiJobController, AiWorkerController } from './ai/ai-job.controller';
import { AiJobService } from './ai/ai-job.service';
import { WorkerAuthGuard } from './ai/worker-auth.guard';
import { PlanGeneratorController } from './planning/plan-generator.controller';
import { PlanGeneratorService } from './planning/plan-generator.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 60 }]),
    AuthModule,
    PersistenceModule,
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const uri = config.get<string>('MONGODB_URI');
        if (!uri || !(uri.startsWith('mongodb+srv://') || uri.startsWith('mongodb://'))) {
          throw new Error('MONGODB_URI must be configured with a MongoDB connection URI');
        }
        if (!/\/Ayu(?:\?|$)/.test(uri)) {
          throw new Error('MONGODB_URI must explicitly select the Ayu database');
        }
        return { uri, serverSelectionTimeoutMS: 5000 };
      },
    }),
  ],
  controllers: [HealthController, DashboardController, WorkspaceController, MealImageController, PlanWorkflowsController, MealTemplateController, RecognitionNutritionController, PlanGeneratorController, AiJobController, AiWorkerController],
  providers: [
    {
      provide: GRIDFS_MEAL_IMAGE_STORE,
      inject: [getConnectionToken()],
      useFactory: (connection: Connection) => new GridFsMealImageStore(connection),
    },
    {
      provide: MEAL_IMAGE_STORE,
      inject: [ConfigService, GRIDFS_MEAL_IMAGE_STORE],
      useFactory: (config: ConfigService, gridfs: MealImageStore) => createMealImageStore(config, gridfs),
    },
    MealImageService,
    MealTemplateService,
    WorkerAuthGuard,
    AiJobService,
    PlanGeneratorService,
  ],
})
export class AppModule {}
