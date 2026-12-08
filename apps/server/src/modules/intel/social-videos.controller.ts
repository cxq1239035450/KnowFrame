/**
 * @file 爆款内容控制器
 * @description 提供爆款内容的列表（按版位、平台、行业采集配置、标签、市场、语言、采集批次、时间过滤，按最近发布或播放量排序）与详情接口；只读，只做参数接收与结果返回。
 */
import { Controller, Get, Param, Query } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { PageResult, SocialVideo } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import { SocialVideoDto, SocialVideoListQueryDto, SocialVideoPageDto } from './dto/intel.dto'
import { SocialVideoService } from './social/social-video.service'

@ApiTags('情报中心')
@Controller('social-videos')
export class SocialVideosController {
  constructor(private readonly videoService: SocialVideoService) {}

  @ApiOperation({
    summary:
      '爆款内容列表（placement、platform、topicId、tag、market、language、collectionId、since、sort=recent|views、分页）；互动数据拿不到时为 null',
  })
  @ApiOkResponse({ type: SocialVideoPageDto })
  @Get()
  list(@Query() query: SocialVideoListQueryDto): Promise<PageResult<SocialVideo>> {
    return this.videoService.list(query)
  }

  @ApiOperation({ summary: '爆款内容详情（含开场钩子、内容标签、评论样本与爆款原因）' })
  @ApiOkResponse({ type: SocialVideoDto })
  @Get(':id')
  get(@Param() params: IdParamDto): Promise<SocialVideo> {
    return this.videoService.get(params.id)
  }
}
