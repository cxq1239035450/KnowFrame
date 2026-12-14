/**
 * @file 视频任务动态测试
 * @description 覆盖生成任务按状态归入脚本或渲染任务、脚本 Bot 校验中算运行中、视频分析与发布记录的状态与 key。
 */
import {
  BotReviewStatus,
  PUBLISH_PLACEMENTS,
  TaskActivityKind,
  TaskActivityState,
  VideoAnalysisStatus,
  VideoGenerationStage,
  VideoGenerationStatus,
  VideoPublicationStatus,
} from '@knowframe/shared'
import {
  type AnalysisTaskRow,
  analysisTask,
  type GenerationTaskRow,
  generationTask,
  type PublicationTaskRow,
  publicationTask,
} from '../overview/video-task-activities'

const generation = (overrides: Partial<GenerationTaskRow> = {}): GenerationTaskRow => ({
  id: 'g1',
  title: null,
  inputText: '三通控制阀   产品介绍',
  status: VideoGenerationStatus.SCRIPTING,
  failedStage: null,
  error: null,
  attempt: 1,
  scriptReviewStatus: null,
  createdAt: new Date('2026-12-08T01:00:00Z'),
  updatedAt: new Date('2026-12-08T01:10:00Z'),
  ...overrides,
})

const analysis = (overrides: Partial<AnalysisTaskRow> = {}): AnalysisTaskRow => ({
  id: 'a1',
  title: '竞品视频',
  status: VideoAnalysisStatus.ANALYZING,
  error: null,
  attempt: 2,
  reviewStatus: null,
  createdAt: new Date('2026-12-08T01:00:00Z'),
  updatedAt: new Date('2026-12-08T01:10:00Z'),
  ...overrides,
})

const [placement] = PUBLISH_PLACEMENTS

const publication = (overrides: Partial<PublicationTaskRow> = {}): PublicationTaskRow => ({
  id: 'pub1',
  renderId: 'r1',
  title: '三通阀成片',
  placement: placement!.id,
  status: VideoPublicationStatus.PUBLISHING,
  error: null,
  attempt: 1,
  publishedAt: null,
  createdAt: new Date('2026-12-08T01:00:00Z'),
  updatedAt: new Date('2026-12-08T01:10:00Z'),
  ...overrides,
})

describe('video task activities', () => {
  it('编写脚本中与脚本 Bot 校验中都是运行中的脚本任务，名称取输入文案', () => {
    expect(generationTask(generation())).toMatchObject({
      key: 'video-script-g1-1',
      kind: TaskActivityKind.VIDEO_SCRIPT,
      state: TaskActivityState.RUNNING,
      description: '三通控制阀 产品介绍 · 编写脚本中',
    })
    expect(
      generationTask(
        generation({
          status: VideoGenerationStatus.SCRIPTED,
          scriptReviewStatus: BotReviewStatus.RUNNING,
        }),
      ),
    ).toMatchObject({ state: TaskActivityState.RUNNING, kind: TaskActivityKind.VIDEO_SCRIPT })
  })

  it('校验结束的脚本算成功，渲染中与已出成片是渲染任务，key 带执行次数', () => {
    expect(
      generationTask(
        generation({
          title: '三通阀',
          status: VideoGenerationStatus.SCRIPTED,
          scriptReviewStatus: BotReviewStatus.COMPLETED,
        }),
      ),
    ).toMatchObject({
      state: TaskActivityState.SUCCEEDED,
      description: '三通阀 · 脚本已完成，可继续制作镜头',
    })
    expect(
      generationTask(generation({ status: VideoGenerationStatus.RENDERING, attempt: 3 })),
    ).toMatchObject({
      key: 'video-render-g1-3',
      kind: TaskActivityKind.VIDEO_RENDER,
      state: TaskActivityState.RUNNING,
    })
    expect(generationTask(generation({ status: VideoGenerationStatus.RENDERED }))).toMatchObject({
      kind: TaskActivityKind.VIDEO_RENDER,
      state: TaskActivityState.SUCCEEDED,
    })
  })

  it('失败按失败阶段归入脚本或渲染任务', () => {
    const failed = (stage: VideoGenerationStage) =>
      generationTask(
        generation({ status: VideoGenerationStatus.FAILED, failedStage: stage, error: '超时' }),
      )
    expect(failed(VideoGenerationStage.SCRIPT)).toMatchObject({
      kind: TaskActivityKind.VIDEO_SCRIPT,
      state: TaskActivityState.FAILED,
    })
    expect(failed(VideoGenerationStage.VIDEO).kind).toBe(TaskActivityKind.VIDEO_RENDER)
  })

  it('视频分析：分析中、Bot 校验中、完成与失败', () => {
    expect(analysisTask(analysis())).toMatchObject({
      key: 'video-analysis-a1-2',
      state: TaskActivityState.RUNNING,
      description: '竞品视频 · 分析中',
    })
    expect(
      analysisTask(
        analysis({ status: VideoAnalysisStatus.ANALYZED, reviewStatus: BotReviewStatus.PENDING }),
      ).description,
    ).toBe('竞品视频 · Bot 校验中')
    expect(
      analysisTask(
        analysis({ status: VideoAnalysisStatus.ANALYZED, reviewStatus: BotReviewStatus.FAILED }),
      ).state,
    ).toBe(TaskActivityState.SUCCEEDED)
    expect(analysisTask(analysis({ status: VideoAnalysisStatus.FAILED })).state).toBe(
      TaskActivityState.FAILED,
    )
  })

  it('发布任务指向成片，已发布时结束时间取发布时间', () => {
    expect(publicationTask(publication())).toMatchObject({
      key: 'video-publication-pub1-1',
      targetId: 'r1',
      state: TaskActivityState.RUNNING,
      title: `发布到 ${placement!.label}`,
    })
    expect(
      publicationTask(
        publication({
          status: VideoPublicationStatus.PUBLISHED,
          publishedAt: new Date('2026-12-08T01:05:00Z'),
          updatedAt: new Date('2026-12-08T05:00:00Z'),
        }),
      ).updatedAt,
    ).toBe('2026-12-08T01:05:00.000Z')
  })
})
