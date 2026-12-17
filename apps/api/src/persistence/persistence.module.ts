import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { MODEL_DEFINITIONS } from './schemas';

@Module({
  imports: [MongooseModule.forFeature(MODEL_DEFINITIONS.map(([name, schema]) => ({ name, schema })))],
  exports: [MongooseModule],
})
export class PersistenceModule {}
