/**
 * @file 视频限界上下文子模块元数据测试
 * @description 校验 VideoAnalysisModule 与 VideoPublishModule 的子域边界隔离（不引入无关外部接入模块或工作室服务），并确认 VideoModule 与 VideoWorkerModule 正确聚合及重导出各子模块契约。
 */
import { MODULE_METADATA } from '@nestjs/common/constants'

jest.mock('ali-oss', () => ({ __esModule: true, default: class {} }))

import { AgentModule } from '@integrations/agent/agent.module'
import { PublisherModule } from '@integrations/publisher/publisher.module'
import { VideoGenModule } from '@integrations/video-gen/video-gen.module'
import { AssetModule } from '@modules/asset/asset.module'
import { KnowledgeModule } from '@modules/knowledge/knowledge.module'
import { VideoAnalysesController } from '../analysis/video-analyses.controller'
import { VideoAnalysisModule } from '../analysis/video-analysis.module'
import { VideoAnalysisReviewService } from '../analysis/video-analysis-review.service'
import { VideoAnalysisService } from '../analysis/video-analysis.service'
import { VideoAnalysisWorkerModule } from '../analysis/video-analysis-worker.module'
import { VideoAnalysisProcessor } from '../analysis/video-analysis.processor'
import { ClipComposeModule } from '../compose/clip-compose.module'
import { VideoPublishModule } from '../publish/video-publish.module'
import { VideoPublishWorkerModule } from '../publish/video-publish-worker.module'
import { VideoPublicationMetricsService } from '../publish/video-publication-metrics.service'
import { VideoPublicationProcessor } from '../publish/video-publication.processor'
import { VideoPublicationService } from '../publish/video-publication.service'
import { VideoPublicationsController } from '../publish/video-publications.controller'
import { VideoWorkerModule } from '../video-worker.module'
import { VideoModule } from '../video.module'

function metaOf<T>(target: object, key: string): T[] {
  return (Reflect.getMetadata(key, target) as T[] | undefined) ?? []
}

describe('video bounded-context submodules', () => {
  it('VideoAnalysisModule 只依赖分析所需能力，不引入镜头生成、素材库、成片合成或发布模块', () => {
    const imports = metaOf<unknown>(VideoAnalysisModule, MODULE_METADATA.IMPORTS)
    const controllers = metaOf<unknown>(VideoAnalysisModule, MODULE_METADATA.CONTROLLERS)
    const exportsList = metaOf<unknown>(VideoAnalysisModule, MODULE_METADATA.EXPORTS)

    expect(controllers).toEqual([VideoAnalysesController])
    expect(exportsList).toEqual([VideoAnalysisService, VideoAnalysisReviewService])
    expect(imports).not.toContain(VideoGenModule)
    expect(imports).not.toContain(AssetModule)
    expect(imports).not.toContain(ClipComposeModule)
    expect(imports).not.toContain(PublisherModule)
  })

  it('VideoPublishModule 只依赖发布所需能力，不引入镜头生成、Agent 或知识库模块', () => {
    const imports = metaOf<unknown>(VideoPublishModule, MODULE_METADATA.IMPORTS)
    const controllers = metaOf<unknown>(VideoPublishModule, MODULE_METADATA.CONTROLLERS)
    const exportsList = metaOf<unknown>(VideoPublishModule, MODULE_METADATA.EXPORTS)

    expect(controllers).toEqual([VideoPublicationsController])
    expect(exportsList).toEqual([VideoPublicationService, VideoPublicationMetricsService])
    expect(imports).toContain(PublisherModule)
    expect(imports).not.toContain(VideoGenModule)
    expect(imports).not.toContain(AgentModule)
    expect(imports).not.toContain(KnowledgeModule)
  })

  it('VideoModule 与 VideoWorkerModule 聚合子模块且不重复注册子域控制器或队列处理器', () => {
    const apiImports = metaOf<unknown>(VideoModule, MODULE_METADATA.IMPORTS)
    const apiExports = metaOf<unknown>(VideoModule, MODULE_METADATA.EXPORTS)
    const apiControllers = metaOf<unknown>(VideoModule, MODULE_METADATA.CONTROLLERS)

    expect(apiImports).toEqual(expect.arrayContaining([VideoAnalysisModule, VideoPublishModule]))
    expect(apiExports).toEqual(expect.arrayContaining([VideoAnalysisModule, VideoPublishModule]))
    expect(apiControllers).not.toContain(VideoAnalysesController)
    expect(apiControllers).not.toContain(VideoPublicationsController)

    const workerImports = metaOf<unknown>(VideoWorkerModule, MODULE_METADATA.IMPORTS)
    const workerProviders = metaOf<unknown>(VideoWorkerModule, MODULE_METADATA.PROVIDERS)
    const analysisWorkerProviders = metaOf<unknown>(
      VideoAnalysisWorkerModule,
      MODULE_METADATA.PROVIDERS,
    )
    const publishWorkerProviders = metaOf<unknown>(
      VideoPublishWorkerModule,
      MODULE_METADATA.PROVIDERS,
    )

    expect(workerImports).toEqual(
      expect.arrayContaining([VideoModule, VideoAnalysisWorkerModule, VideoPublishWorkerModule]),
    )
    expect(analysisWorkerProviders).toContain(VideoAnalysisProcessor)
    expect(publishWorkerProviders).toContain(VideoPublicationProcessor)
    expect(workerProviders).not.toContain(VideoAnalysisProcessor)
    expect(workerProviders).not.toContain(VideoPublicationProcessor)
  })
})
