import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Request } from 'express';
import { CsrfGuard } from '../auth/csrf.guard';
import { MfaStepUpGuard } from '../auth/mfa.guard';
import { RecentAuthGuard } from '../auth/recent-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { User } from '../auth/user.schema';
import { ApplyMealTemplateDto, CreateMealTemplateDto, RecognitionNutritionDto } from './meal-template.dto';
import { MealTemplateService } from './meal-template.service';

@ApiTags('Meal templates')
@ApiCookieAuth()
@Controller('workspace')
@Roles('admin','dietitian')
@UseGuards(RolesGuard)
export class MealTemplateController {
  constructor(
    private readonly service: MealTemplateService,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  private async actor(req: Request) {
    const user = await this.users.findById(req.session.userId).select('role').lean();
    return { id: String(user!._id), role: user!.role };
  }

  @Get('meal-templates')
  async list(@Req() req: Request) { return this.service.list(req.session.userId!); }

  @ApiSecurity('csrf')
  @Post('meal-templates')
  @UseGuards(CsrfGuard)
  async create(@Req() req: Request, @Body() dto: CreateMealTemplateDto) {
    return this.service.create(req.session.userId!, dto);
  }

  @ApiSecurity('csrf')
  @Patch('meal-templates/:id/approve')
  @UseGuards(CsrfGuard, RecentAuthGuard, MfaStepUpGuard)
  async approve(@Req() req: Request, @Param('id') id: string, @Query('version') version: string) {
    return this.service.approve(id, req.session.userId!, Number(version));
  }

  @ApiSecurity('csrf')
  @Post('plans/apply-meal-template')
  @UseGuards(CsrfGuard)
  async apply(@Req() req: Request, @Body() dto: ApplyMealTemplateDto) {
    return this.service.apply(await this.actor(req), dto);
  }

  @ApiSecurity('csrf')
  @Post('plans/:id/publish-v2')
  @UseGuards(CsrfGuard, RecentAuthGuard, MfaStepUpGuard)
  async publish(@Req() req: Request, @Param('id') id: string, @Query('version') version: string) {
    return this.service.publish(id, await this.actor(req), Number(version));
  }
}

@ApiTags('Recognition nutrition')
@ApiCookieAuth()
@Controller('workspace')
@Roles('patient')
@UseGuards(RolesGuard)
export class RecognitionNutritionController {
  constructor(private readonly service: MealTemplateService) {}

  @ApiSecurity('csrf')
  @Post('recognition/nutrition')
  @UseGuards(CsrfGuard)
  calculate(@Body() dto: RecognitionNutritionDto) {
    // The service reloads every ID from Foods/Recipes and ignores all
    // client-supplied nutrient values.
    return this.service.calculate(dto.components);
  }
}
