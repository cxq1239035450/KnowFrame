/**
 * @file 生成前审核建议控制器
 * @description 接收用户对当前一轮生成前审核建议的处理标记（已处理 / 忽略），整体替换后返回保存的状态；任务详情中的 scriptReviewSuggestions 只在与当前评分表一致时返回。
 */
import { Body, Controller, Param, Put } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { VideoReviewSuggestionStates } from '@knowframe/shared'
import { IdParamDto } from '@dtos/id-param.dto'
import {
  UpdateVideoReviewSuggestionsRequestDto,
  VideoReviewSuggestionStatesDto,
} from '../dto/video-review-lesson.dto'
import { VideoReviewSuggestionService } from './video-review-suggestion.service'

@ApiTags('视频工作室')
@Controller('video-generations')
export class VideoReviewSuggestionsController {
  constructor(private readonly suggestions: VideoReviewSuggestionService) {}

  @ApiOperation({
    summary:
      '整体替换当前一轮生成前审核建议的处理标记；reviewedAt 与当前评分表不一致或建议不存在时返回 409',
  })
  @ApiOkResponse({ type: VideoReviewSuggestionStatesDto })
  @Put(':id/review-suggestions')
  update(
    @Param() params: IdParamDto,
    @Body() body: UpdateVideoReviewSuggestionsRequestDto,
  ): Promise<VideoReviewSuggestionStates> {
    return this.suggestions.update(params.id, body)
  }
}
