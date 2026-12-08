/**
 * @file 行业采集配置控制器
 * @description 提供行业采集配置（关键词、Hashtag、版位、市场与语言）的列表、详情、新建与部分修改接口；名称重复返回 409，停用通过 enabled=false。只做参数接收与结果返回。
 */
import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiCreatedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { IntelTopic, PageResult } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  CreateIntelTopicRequestDto,
  IntelTopicDto,
  IntelTopicListQueryDto,
  IntelTopicPageDto,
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
    summary: '新建行业采集配置：至少一个关键词或 Hashtag；名称不区分大小写唯一，重复时返回 409',
  })
  @ApiCreatedResponse({ type: IntelTopicDto })
  @Post()
  create(@Body() body: CreateIntelTopicRequestDto): Promise<IntelTopic> {
    return this.topicService.create(body)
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
}
