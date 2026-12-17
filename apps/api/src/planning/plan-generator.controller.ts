import { Body, Controller, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Request } from 'express';
import { CsrfGuard } from '../auth/csrf.guard';
import { RecentAuthGuard } from '../auth/recent-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { User } from '../auth/user.schema';
import { GeneratePlanDto, NutritionTargetsDto, TargetSuggestionDto } from './plan-generator.dto';
import { PlanGeneratorService } from './plan-generator.service';

@ApiTags('Deterministic planning')
@ApiCookieAuth()
@Controller('workspace')
@Roles('admin','dietitian')
@UseGuards(RolesGuard)
export class PlanGeneratorController {
  constructor(private readonly generator: PlanGeneratorService,
    @InjectModel(User.name) private readonly users: Model<User>) {}
  private async actor(req: Request) {
    const user = await this.users.findById(req.session.userId).select('role').lean();
    return { id: String(user!._id), role: user!.role };
  }

  @ApiSecurity('csrf')
  @Post('nutrition-targets/suggest')
  @UseGuards(CsrfGuard)
  suggest(@Body() dto: TargetSuggestionDto) { return this.generator.suggest(dto); }

  @ApiSecurity('csrf')
  @Put('patients/:id/nutrition-targets')
  @UseGuards(CsrfGuard, RecentAuthGuard)
  async confirm(@Req() req: Request, @Param('id') id: string, @Body() dto: NutritionTargetsDto) {
    return this.generator.confirmTargets(await this.actor(req), id, dto);
  }

  @ApiSecurity('csrf')
  @Post('plans/generate')
  @UseGuards(CsrfGuard)
  async generate(@Req() req: Request, @Body() dto: GeneratePlanDto) {
    return this.generator.generate(await this.actor(req), dto);
  }
}
