/**
 * @file 爆款内容自动拆解派发服务
 * @description 订阅情报模块的 intel.social.collected 事件：为爆款内容批次首次采集到的每条内容按链接发起视频分析（剧本、运镜、产品与批次记录的补充维度），请求由 shared 的 buildSocialBreakdownRequest 构造（附上内容的平台数据作为“爆款因素”等维度的依据）；分析完成后由视频模块照常提交 bot 校验与入库审批。按内容 id 幂等：同一条内容已有分析任务时视频模块直接返回已有任务。逐条派发，一条失败只记日志、不影响其他内容和采集流程；只在 worker 进程注册（事件在执行采集的进程内发布）。
 */
import { Injectable, Logger } from '@nestjs/common'
import { OnEvent } from '@nestjs/event-emitter'
import { buildSocialBreakdownRequest } from '@knowframe/shared'
import { IntelEvent, type IntelSocialCollectedEvent } from '@modules/intel/intel.events'
import { SocialVideoService } from '@modules/intel/social/social-video.service'
import { VideoAnalysisService } from '@modules/video/analysis/video-analysis.service'
import { toErrorMessage } from '@utils/queue-job.util'

export interface SocialBreakdownResult {
  dispatched: number
  failed: number
}

@Injectable()
export class SocialBreakdownDispatchService {
  private readonly logger = new Logger(SocialBreakdownDispatchService.name)

  constructor(
    private readonly socialVideos: SocialVideoService,
    private readonly analyses: VideoAnalysisService,
  ) {}

  @OnEvent(IntelEvent.SOCIAL_COLLECTED)
  async onSocialCollected(event: IntelSocialCollectedEvent): Promise<void> {
    try {
      await this.dispatch(event)
    } catch (error) {
      this.logger.error({
        msg: '派发爆款内容自动拆解失败',
        collectionId: event.collectionId,
        reason: toErrorMessage(error),
      })
    }
  }

  async dispatch(event: IntelSocialCollectedEvent): Promise<SocialBreakdownResult> {
    let dispatched = 0
    let failed = 0
    for (const videoId of event.newVideoIds) {
      try {
        const video = await this.socialVideos.get(videoId)
        const built = buildSocialBreakdownRequest(video, event.analysisAspects)
        if ('error' in built) throw new Error(`内容不能按链接分析：${built.error}`)
        const analysis = await this.analyses.createFromLink(built.request)
        this.logger.log({
          msg: '已发起爆款内容自动拆解',
          collectionId: event.collectionId,
          socialVideoId: videoId,
          analysisId: analysis.id,
        })
        dispatched += 1
      } catch (error) {
        failed += 1
        this.logger.warn({
          msg: '爆款内容自动拆解发起失败',
          collectionId: event.collectionId,
          socialVideoId: videoId,
          reason: toErrorMessage(error),
        })
      }
    }
    return { dispatched, failed }
  }
}
