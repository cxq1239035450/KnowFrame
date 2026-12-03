/**
 * @file 任务控制器
 * @description 提供任务创建、查询与审核接口；只做参数接收与结果返回。
 */
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common'
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { PageResult, Review, Task } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  CreateReviewDto,
  CreateTaskDto,
  ReviewDto,
  TaskDto,
  TaskListQueryDto,
  TaskPageDto,
} from './dto/orchestration.dto'
import { OrchestrationService } from './orchestration.service'

@ApiTags('任务编排')
@Controller('tasks')
export class OrchestrationController {
  constructor(private readonly orchestrationService: OrchestrationService) {}

  @ApiOperation({ summary: '提交需求，拆解任务并启动采集' })
  @ApiCreatedResponse({ type: TaskDto })
  @Post()
  create(@Body() body: CreateTaskDto): Promise<Task> {
    return this.orchestrationService.create(body)
  }

  @ApiOperation({ summary: '任务列表' })
  @ApiOkResponse({ type: TaskPageDto })
  @Get()
  list(@Query() query: TaskListQueryDto): Promise<PageResult<Task>> {
    return this.orchestrationService.list(query)
  }

  @ApiOperation({ summary: '任务详情（含成片与质检结果）' })
  @ApiOkResponse({ type: TaskDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<Task> {
    return this.orchestrationService.get(params.id)
  }

  @ApiOperation({ summary: '任务的审核记录' })
  @ApiOkResponse({ type: [ReviewDto] })
  @Get(':id/reviews')
  listReviews(@Param() params: IdParamDto): Promise<Review[]> {
    return this.orchestrationService.listReviews(params.id)
  }

  @ApiOperation({ summary: '提交审核结论：通过则归档，打回则返工' })
  @ApiCreatedResponse({ type: ReviewDto })
  @Post(':id/reviews')
  submitReview(@Param() params: IdParamDto, @Body() body: CreateReviewDto): Promise<Review> {
    return this.orchestrationService.submitReview(params.id, body)
  }
}
