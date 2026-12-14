/**
 * @file 视频工作室任务执行服务
 * @description worker 侧 video-studio 队列任务的执行入口：脚本任务交给脚本执行服务，镜头与合成任务交给渲染执行服务。供工作室处理器与镜头处理器调用，自身不读写生成任务。
 */
import { Injectable } from '@nestjs/common'
import type { StudioJobResult, StudioRenderJobData, StudioScriptJobData } from './video-studio.jobs'
import { VideoRenderJobService } from './video-render-job.service'
import { VideoScriptJobService } from './video-script-job.service'

@Injectable()
export class VideoStudioJobService {
  constructor(
    private readonly script: VideoScriptJobService,
    private readonly render: VideoRenderJobService,
  ) {}

  runScript(data: StudioScriptJobData, jobId: string): Promise<StudioJobResult> {
    return this.script.run(data, jobId)
  }

  runRender(data: StudioRenderJobData, jobId: string): Promise<StudioJobResult> {
    return this.render.run(data, jobId)
  }
}
