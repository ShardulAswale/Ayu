import { Body, Controller, Get, HttpCode, Param, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { CsrfGuard } from '../auth/csrf.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { AiJobService } from './ai-job.service';
import { WorkerResultDto } from './ai-job.dto';
import { WorkerAuthGuard, type WorkerRequest } from './worker-auth.guard';

@ApiTags('AI jobs')
@ApiCookieAuth()
@Controller('workspace')
@Roles('admin','dietitian','patient')
@UseGuards(RolesGuard)
export class AiJobController {
  constructor(private readonly jobs: AiJobService) {}

  @ApiSecurity('csrf')
  @Post('entries/:id/recognition-jobs')
  @Roles('patient')
  @UseGuards(CsrfGuard)
  async create(@Req() req: Request, @Param('id') id: string) {
    return this.jobs.createRecognition(id, req.session.userId!);
  }

  @Get('ai-jobs/:id')
  status(@Req() req: Request, @Param('id') id: string) {
    return this.jobs.publicStatus(id, req.session.userId!);
  }
}

@ApiTags('AI worker')
@Controller('internal/ai-jobs')
@UseGuards(WorkerAuthGuard)
export class AiWorkerController {
  constructor(private readonly jobs: AiJobService) {}

  @Post('claim')
  @HttpCode(200)
  claim(@Req() req: WorkerRequest) { return this.jobs.claim(req.aiWorkerId!); }

  @Get(':id/input')
  async input(@Req() req: WorkerRequest, @Param('id') id: string, @Res() res: Response) {
    const bytes = await this.jobs.input(id, req.aiWorkerId!);
    res.set('Content-Type', 'image/webp');
    res.set('Cache-Control', 'private, no-store, max-age=0');
    res.set('X-Content-Type-Options', 'nosniff');
    res.send(bytes);
  }

  @Post(':id/result')
  @HttpCode(200)
  complete(@Req() req: WorkerRequest, @Param('id') id: string, @Body() dto: WorkerResultDto) {
    return this.jobs.complete(id, req.aiWorkerId!, dto);
  }
}
