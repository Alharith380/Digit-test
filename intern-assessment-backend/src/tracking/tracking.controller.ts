import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { Actor, Identity } from '../auth/identity';
import { EntryInput, EntryPatch, ReviewInput } from './tracking.dto';
import { TrackingService } from './tracking.service';

@Controller()
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Post('tasks/:id/time-entries')
  add(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number, @Body() dto: EntryInput) {
    return this.tracking.add(user.sub, id, dto);
  }

  @Get('tasks/:id/time-entries')
  list(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.list(user.sub, id);
  }

  @Patch('time-entries/:id')
  edit(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number, @Body() dto: EntryPatch) {
    return this.tracking.edit(user.sub, id, dto);
  }

  @Delete('time-entries/:id') @HttpCode(204)
  remove(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.remove(user.sub, id);
  }

  @Post('time-entries/:id/approve') @HttpCode(200)
  approve(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number, @Body() dto: ReviewInput) {
    return this.tracking.review(user.sub, id, 'approved', dto.reviewNote);
  }

  @Post('time-entries/:id/reject') @HttpCode(200)
  reject(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number, @Body() dto: ReviewInput) {
    return this.tracking.review(user.sub, id, 'rejected', dto.reviewNote);
  }

  @Get('tasks/:id/time-summary')
  taskSummary(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.taskSummary(user.sub, id);
  }

  @Get('projects/:id/time-summary')
  projectSummary(@Actor() user: Identity, @Param('id', ParseIntPipe) id: number) {
    return this.tracking.projectSummary(user.sub, id);
  }
}
