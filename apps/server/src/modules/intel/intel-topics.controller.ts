/**
 * @file 行业采集配置控制器
 * @description 提供行业采集配置的列表、详情、新建、部分修改、关联数据数量与（软）删除，以及由企业画像生成配置建议和创建配置的接口；只做参数接收与结果返回。
 */
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common'
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type {
  CreateIntelTopicRequest,
  IntelTopic,
  IntelTopicUsage,
  PageResult,
} from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  CreateIntelTopicRequestDto,
  IntelTopicDto,
  IntelTopicListQueryDto,
  IntelTopicPageDto,
  IntelTopicProfileParamDto,
  IntelTopicUsageDto,
  UpdateIntelTopicRequestDto,
} from './dto/intel.dto'
import { IntelTopicService } from './topics/intel-topic.service'

@ApiTags('情报中心')
@Controller('intel-topics')
export class IntelTopicsController {
  constructor(private readonly topicService: IntelTopicService) {}

  @ApiOperation({ summary: '行业采集配置列表（enabled、分页），按创建时间正序' })
  @ApiOkResponse({ type: IntelTopicPageDto })
  @Get()
  list(@Query() query: IntelTopicListQueryDto): Promise<PageResult<IntelTopic>> {
    return this.topicService.list(query)
  }

  @ApiOperation({
    summary: '新建行业采集配置：至少一个关键词或 Hashtag；名称在企业内不区分大小写，重复时返回 409',
  })
  @ApiCreatedResponse({ type: IntelTopicDto })
  @Post()
  create(@Body() body: CreateIntelTopicRequestDto): Promise<IntelTopic> {
    return this.topicService.create(body)
  }

  @ApiOperation({ summary: '由企业画像生成行业采集配置建议（关键词与 Hashtag），确认后再创建' })
  @ApiOkResponse({ type: CreateIntelTopicRequestDto })
  @Get('from-profile/:profileId')
  topicSuggestionFromProfile(
    @Param() params: IntelTopicProfileParamDto,
  ): Promise<CreateIntelTopicRequest> {
    return this.topicService.topicSuggestionFromProfile(params.profileId)
  }

  @ApiOperation({
    summary: '按确认的建议创建行业采集配置并关联画像；画像已有关联且配置仍存在时返回 409',
  })
  @ApiOkResponse({ type: IntelTopicDto })
  @HttpCode(HttpStatus.OK)
  @Post('from-profile/:profileId')
  createFromProfile(
    @Param() params: IntelTopicProfileParamDto,
    @Body() body: CreateIntelTopicRequestDto,
  ): Promise<IntelTopic> {
    return this.topicService.createFromProfile(params.profileId, body)
  }

  @ApiOperation({ summary: '行业采集配置详情' })
  @ApiOkResponse({ type: IntelTopicDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<IntelTopic> {
    return this.topicService.get(params.id)
  }

  @ApiOperation({
    summary:
      '修改行业采集配置：只更新传入的字段，停用传 enabled=false；改名重复或清空全部关键词与 Hashtag 时返回 409',
  })
  @ApiOkResponse({ type: IntelTopicDto })
  @Patch(':id')
  update(
    @Param() params: IdParamDto,
    @Body() body: UpdateIntelTopicRequestDto,
  ): Promise<IntelTopic> {
    return this.topicService.update(params.id, body)
  }

  @ApiOperation({ summary: '关联该行业采集配置的采集批次、热点资讯、爆款内容与用户画像数量，删除前提示' })
  @ApiOkResponse({ type: IntelTopicUsageDto })
  @Get(':id/usage')
  usage(@Param() params: IdParamDto): Promise<IntelTopicUsage> {
    return this.topicService.usage(params.id)
  }

  @ApiOperation({
    summary:
      '删除行业采集配置（软删除）：不再出现在列表与定时采集中，历史批次、内容与画像保留并显示原名称；删除后可以同名重建',
  })
  @ApiOkResponse({ schema: { type: 'null' } })
  @Delete(':id')
  remove(@Param() params: IdParamDto): Promise<void> {
    return this.topicService.remove(params.id)
  }
}
