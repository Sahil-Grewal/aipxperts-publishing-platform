import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Tenant, TenantSchema } from './schemas/tenant.schema.js';
import { CurrentTenantController, PlatformTenantsController } from './tenants.controller.js';
import { TenantsService } from './tenants.service.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: Tenant.name, schema: TenantSchema }])],
  controllers: [PlatformTenantsController, CurrentTenantController],
  providers: [TenantsService],
  exports: [TenantsService],
})
export class TenantsModule {}
