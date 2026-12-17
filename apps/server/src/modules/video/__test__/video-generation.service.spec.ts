/**
 * @file 视频生成任务服务测试
 * @description 验证创作模板与三视图门槛、新旧任务的分组方式、审核与编辑状态、素材提交和并发保护。只有当前版本已审核才可投递镜头（换模型需重新审核、换画质不需要，审核结论不是通过时需用户确认，素材拓展进行中不能送审，失效时给出具体原因），首帧起拍创建时必须上传首帧图，生成前预检列出首帧冲突，定向优化和独立剪辑不生成视频（带建议键时同一次提交把建议标为已处理）；创建时保存对话确认的创意要点。
 */
import { Logger } from '@nestjs/common'
import {
  ErrorCode,
  type ProductionReviewRequest,
  findVideoTradePreset,
  VideoCameraMotion,
  VideoContentDirection,
  VideoContentTemplate,
  VideoGenerationStatus,
  VideoInquiryCtaId,
  VideoPace,
  VideoTone,
  VideoTradePresetId,
} from '@knowframe/shared'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { JobName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { MockPublisherAdapter } from '@integrations/publisher/adapters/mock.adapter'
import { MockReviewerAdapter } from '@integrations/reviewer/adapters/mock.adapter'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { sha256 } from '@utils/hash.util'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { ScriptReviewJobData } from '../review/video-review.jobs'
import { MockClipComposer } from './clip-composer.fake'
import { VideoStudioActivityService } from '../studio/video-studio-activity.service'
import { suggestionKeysOf } from '../studio/video-review-suggestion.service'
import { VideoGenerationCreateService } from '../studio/video-generation-create.service'
import { VideoGenerationQueryService } from '../studio/video-generation-query.service'
import { VideoGenerationService } from '../studio/video-generation.service'
import { VideoProductionService } from '../studio/video-production.service'
import { VideoStudioPipelineService } from '../studio/video-studio-pipeline.service'
import { productionHash } from '../studio/production-review'
import { VideoScriptReviewService } from '../studio/video-script-review.service'
import {
  createDraftHistory,
  FakeQueue,
  fakeConfig,
  InMemoryRepository,
  PNG_BYTES,
} from './video-studio.fakes'
import { PROFILE_ID, tradeProfileSample } from './video-trade.fixtures'

const input = {
  inputText: '新品耳机',
  durationSec: 10,
  aspectRatio: '9:16' as const,
  placement: 'tiktok-feed' as const,
  market: 'global' as const,
  outputLanguage: 'en' as const,
  clipAudio: false,
  captionsEnabled: true,
}

const CONFIRMED_VIEWS = { sheet: '11111111-1111-4111-8111-111111111111' }

const scripted: Partial<VideoGenerationEntity> = {
  ...input,
  status: VideoGenerationStatus.SCRIPTED,
  failedStage: null,
  error: null,
  imageKey: null,
  imageContentType: null,
  title: '标题',
  imageDescription: '',
  script: '脚本',
  shots: [{ startSec: 0, endSec: 10, visual: 'v', caption: 'c' }],
  videoPrompt: 'prompt',
  negativePrompt: '',
  topicId: null,
  publishCopy: '旧文案',
  hashtags: ['#old'],
  creativeBasis: null,
  scriptEngine: 'mock',
  renderEngine: null,
  renderId: null,
  attempt: 1,
  citations: [],
  personaCitation: null,
  trendCitation: null,
  scriptReviewStatus: null,
  scriptReviewScorecard: null,
  scriptReviewError: null,
  scriptReviewAttempt: 0,
  scriptReviewUpdatedAt: null,
  productViewIds: CONFIRMED_VIEWS,
  productViewsConfirmedIds: CONFIRMED_VIEWS,
  productViewsConfirmedAt: new Date('2025-01-01T00:00:00Z'),
  productViewRound: 1,
}

/** 用同一组替身组装门面及其委托的流水线、查询、创建与生产服务 */
function createGenerationService(deps: {
  repository: InMemoryRepository<VideoGenerationEntity>
  activity: VideoStudioActivityService
  storage: MockStorageAdapter
  composer: MockClipComposer
  scriptReview: VideoScriptReviewService
  productViews: unknown
  clips: unknown
  referenceImages: unknown
  enterpriseProfiles: unknown
  assets?: unknown
  materials?: unknown
}): VideoGenerationService {
  const repository = deps.repository as never
  const pipeline = new VideoStudioPipelineService(
    repository,
    deps.activity,
    createDraftHistory(deps.repository),
  )
  const query = new VideoGenerationQueryService(
    repository,
    pipeline,
    deps.activity,
    deps.scriptReview,
    deps.referenceImages as never,
    deps.clips as never,
    deps.storage,
    new MockAgentAdapter(),
    deps.composer,
    new MockPublisherAdapter({ delayMs: 0, failureRate: 0 }),
  )
  const creator = new VideoGenerationCreateService(
    repository,
    deps.storage,
    deps.enterpriseProfiles as never,
    pipeline,
    (deps.assets ?? { pickCharacters: jest.fn(async () => []) }) as never,
    deps.referenceImages as never,
  )
  const production = new VideoProductionService(
    pipeline,
    deps.activity,
    deps.productViews as never,
    deps.clips as never,
    deps.referenceImages as never,
    deps.composer,
    deps.scriptReview,
    { pickAudio: jest.fn() } as never,
    (deps.materials ?? { isExpanding: jest.fn(async () => false) }) as never,
  )
  return new VideoGenerationService(repository, pipeline, query, creator, production, deps.activity)
}

describe('VideoGenerationService', () => {
  let repository: InMemoryRepository<VideoGenerationEntity>
  let queue: FakeQueue
  let reviewQueue: FakeQueue
  let clipQueue: FakeQueue
  let composeQueue: FakeQueue
  let storage: MockStorageAdapter
  let service: VideoGenerationService
  let scriptReview: VideoScriptReviewService
  let clips: { engine: null; validateRender: jest.Mock; editSources: jest.Mock; preview: jest.Mock }
  let referenceImages: {
    loadForRender: jest.Mock
    loadForRenderMany: jest.Mock
    loadNotes: jest.Mock
    upload: jest.Mock
  }
  let materials: { isExpanding: jest.Mock }
  let viewsRunning: jest.Mock
  let enterpriseProfiles: { resolveContentForPrompt: jest.Mock }
  let assets: { pickCharacters: jest.Mock }

  beforeEach(() => {
    assets = {
      pickCharacters: jest.fn(async (ids: string[]) =>
        ids.map((id, i) => ({ id, name: `角色${i + 1}` })),
      ),
    }
    clips = {
      engine: null,
      validateRender: jest.fn(),
      editSources: jest.fn(),
      preview: jest.fn(async () => ({
        items: [{ shotIndex: 0, action: 'create', durationSec: 10, clipId: null }],
      })),
    }
    viewsRunning = jest.fn(async () => false)
    referenceImages = {
      loadForRenderMany: jest.fn(
        async (ids: string[]) => new Map(ids.map(id => [id, { references: [] }])),
      ),
      loadForRender: jest.fn(async () => ({ references: [] })),
      loadNotes: jest.fn(async () => new Map()),
      upload: jest.fn(),
    }
    materials = { isExpanding: jest.fn(async () => false) }
    enterpriseProfiles = { resolveContentForPrompt: jest.fn(async () => tradeProfileSample()) }
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    repository = new InMemoryRepository<VideoGenerationEntity>()
    queue = new FakeQueue()
    reviewQueue = new FakeQueue()
    clipQueue = new FakeQueue()
    composeQueue = new FakeQueue()
    storage = new MockStorageAdapter()
    scriptReview = new VideoScriptReviewService(
      repository as never,
      reviewQueue as never,
      new MockReviewerAdapter(),
      fakeConfig({}),
      referenceImages as never,
      { describe: jest.fn(async () => '设定图可见耳机正面和背面') } as never,
      createDraftHistory(repository),
      { resolveContentOrNull: jest.fn(async () => null) } as never,
      { triggerIfDue: jest.fn(async () => undefined) } as never,
    )
    service = createGenerationService({
      repository,
      activity: new VideoStudioActivityService(
        queue as never,
        clipQueue as never,
        composeQueue as never,
      ),
      storage,
      composer: new MockClipComposer(),
      scriptReview,
      productViews: {
        isRunning: viewsRunning,
        confirmedSheet: jest.fn(async () => ({
          key: 'sheet.png',
          sha256: 'a'.repeat(64),
          extension: 'png',
        })),
      },
      clips,
      referenceImages,
      enterpriseProfiles,
      assets,
      materials,
    })
  })

  afterEach(() => jest.restoreAllMocks())

  async function finishReview(): Promise<void> {
    const job = reviewQueue.jobs.at(-1)!
    await scriptReview.run(job.data as ScriptReviewJobData, job.opts.jobId)
  }

  async function reviewDraft(
    row: VideoGenerationEntity,
    edits: Omit<ProductionReviewRequest, 'attempt'> = {},
  ): Promise<void> {
    await service.reviewProduction(row.id, { attempt: row.attempt, ...edits })
    await finishReview()
  }

  it('只有文案时创建任务，推进到 scripting 后投递 attempt=1 的脚本任务', async () => {
    const generation = await service.create(input)

    expect(generation).toMatchObject({
      status: VideoGenerationStatus.SCRIPTING,
      clipSplitMode: 'smart',
      attempt: 1,
      running: true,
      interrupted: false,
      imageUrl: null,
      inputText: '新品耳机',
      citations: [],
      scriptReview: { status: 'pending', scorecard: null, running: false, updatedAt: null },
    })
    expect(queue.add).toHaveBeenCalledWith(
      JobName.STUDIO_SCRIPT,
      { generationId: generation.id, attempt: 1 },
      expect.objectContaining({ jobId: `${generation.id}-script-1`, attempts: 1 }),
    )
  })

  it('创建时保存关联的行业，发布文案与创作依据初始为空', async () => {
    const topicId = '44444444-4444-4444-8444-444444444444'
    const generation = await service.create({ ...input, topicId })
    expect(generation).toMatchObject({
      topicId,
      publishCopy: null,
      hashtags: [],
      creativeBasis: null,
      personaCitation: null,
      trendCitation: null,
    })
    expect((await service.create(input)).topicId).toBeNull()
  })

  it('创建时校验选用的角色并保存名称快照，未选时不调用素材库', async () => {
    const ids = ['55555555-5555-4555-8555-555555555551', '55555555-5555-4555-8555-555555555552']
    const generation = await service.create({ ...input, characterIds: ids })
    expect(assets.pickCharacters).toHaveBeenCalledWith(ids)
    expect(generation.characters).toEqual([
      { id: ids[0], name: '角色1' },
      { id: ids[1], name: '角色2' },
    ])
    expect(repository.rows.get(generation.id)?.characters).toHaveLength(2)

    assets.pickCharacters.mockClear()
    expect((await service.create(input)).characters).toBeUndefined()
    expect(assets.pickCharacters).not.toHaveBeenCalled()

    assets.pickCharacters.mockRejectedValueOnce(
      BusinessException.invalidState('角色“小林”已归档，请先在角色库恢复'),
    )
    const before = repository.rows.size
    await expect(service.create({ ...input, characterIds: [ids[0]!] })).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
    expect(repository.rows.size).toBe(before)
  })

  it('创建时保存内容风格与画面风格，未填写时为 null', async () => {
    const styled = await service.create({
      ...input,
      contentStyle: '痛点解决',
      visualStyle: '电影感',
    })
    expect(styled).toMatchObject({ contentStyle: '痛点解决', visualStyle: '电影感' })
    expect(repository.rows.get(styled.id)).toMatchObject({
      contentStyle: '痛点解决',
      visualStyle: '电影感',
    })
    expect(await service.create(input)).toMatchObject({ contentStyle: null, visualStyle: null })
  })

  it('创建时保存对话确认的创意要点并在详情中返回，未提供时为 null', async () => {
    const briefed = await service.create({ ...input, creativeBrief: '创意方向：痛点开场' })
    expect(briefed.creativeBrief).toBe('创意方向：痛点开场')
    expect(repository.rows.get(briefed.id)?.creativeBrief).toBe('创意方向：痛点开场')
    expect((await service.create(input)).creativeBrief).toBeNull()
  })

  it('选了外贸预设时按预设默认值补全并保存外贸选项，用户填写的选项保留', async () => {
    const preset = findVideoTradePreset(VideoTradePresetId.PRODUCT_OVERVIEW)
    const generation = await service.create({
      ...input,
      presetId: VideoTradePresetId.PRODUCT_OVERVIEW,
      coreMessage: '  一眼看懂用途 ',
      ctaId: VideoInquiryCtaId.PROJECT_REQUIREMENTS,
    })
    expect(generation.trade).toEqual({
      contentDirection: VideoContentDirection.PRODUCT,
      presetId: VideoTradePresetId.PRODUCT_OVERVIEW,
      primaryFormat: preset?.defaultFormat,
      pace: VideoPace.MODERATE,
      tone: VideoTone.PROFESSIONAL,
      cameraMotion: VideoCameraMotion.MODERATE,
      targetBuyer: null,
      coreMessage: '一眼看懂用途',
      ctaId: VideoInquiryCtaId.PROJECT_REQUIREMENTS,
    })
    expect(repository.rows.get(generation.id)?.tradeOptions).toEqual(generation.trade)
    expect(generation.enterpriseProfileId).toBeNull()
    expect(enterpriseProfiles.resolveContentForPrompt).not.toHaveBeenCalled()
  })

  it('自由创作不保存外贸选项，也不校验企业画像', async () => {
    const generation = await service.create(input)
    expect(generation).toMatchObject({ trade: null, enterpriseProfileId: null })
    expect(repository.rows.get(generation.id)?.tradeOptions).toBeNull()
    expect(enterpriseProfiles.resolveContentForPrompt).not.toHaveBeenCalled()
  })

  it('未指定模板默认自由创作，创建时即跳过三视图，不需要确认设定图', async () => {
    const generation = await service.create(input)
    expect(generation).toMatchObject({
      contentTemplate: VideoContentTemplate.FREE,
      productViewsConfirmed: true,
    })
    expect(repository.rows.get(generation.id)).toMatchObject({
      contentTemplate: VideoContentTemplate.FREE,
      productViewIds: { skipped: true },
      productViewsConfirmedIds: { skipped: true },
    })
    expect(repository.rows.get(generation.id)?.productViewsConfirmedAt).toBeInstanceOf(Date)
  })

  it('只传外贸预设的旧请求按外贸产品处理，仍需确认三视图', async () => {
    const generation = await service.create({
      ...input,
      presetId: VideoTradePresetId.PRODUCT_OVERVIEW,
    })
    expect(generation).toMatchObject({
      contentTemplate: VideoContentTemplate.TRADE_PRODUCT,
      productViewsConfirmed: false,
    })
    expect(repository.rows.get(generation.id)).toMatchObject({
      productViewIds: {},
      productViewsConfirmedIds: null,
      productViewsConfirmedAt: null,
    })
  })

  it('显式选择外贸产品但不选预设时保存模板，不写外贸选项，仍需确认三视图', async () => {
    const generation = await service.create({
      ...input,
      contentTemplate: VideoContentTemplate.TRADE_PRODUCT,
    })
    expect(generation).toMatchObject({
      contentTemplate: VideoContentTemplate.TRADE_PRODUCT,
      trade: null,
      productViewsConfirmed: false,
    })
  })

  it('工作空间固定脚本归属，并在入队前拒绝其他企业或不可见的行业配置', async () => {
    const builder = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      getExists: jest.fn().mockResolvedValue(false),
    }
    Object.assign(repository, { manager: { createQueryBuilder: () => builder } })
    await runInWorkspace(PROFILE_ID, async () => {
      const task = await service.create(input)
      expect(task.enterpriseProfileId).toBe(PROFILE_ID)
      const foreign = '33333333-3333-4333-8333-333333333333'
      await expect(
        service.create({ ...input, enterpriseProfileId: foreign }),
      ).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
      await expect(service.create({ ...input, topicId: foreign })).rejects.toMatchObject({
        errorCode: ErrorCode.NOT_FOUND,
      })
      expect(builder.from).toHaveBeenCalledWith('intel_topics', 'target')
      expect(builder.andWhere).toHaveBeenCalledWith('target.deleted_at IS NULL')
      expect(repository.rows.size).toBe(1)
      expect(queue.jobs).toHaveLength(1)
    })
  })

  it('指定企业画像时先校验画像再保存；画像不可用时拒绝创建且不存参考图片', async () => {
    const generation = await service.create({ ...input, enterpriseProfileId: PROFILE_ID })
    expect(enterpriseProfiles.resolveContentForPrompt).toHaveBeenCalledWith(PROFILE_ID)
    expect(generation.enterpriseProfileId).toBe(PROFILE_ID)

    enterpriseProfiles.resolveContentForPrompt.mockRejectedValueOnce(
      BusinessException.invalidState('企业画像还没有生成成功'),
    )
    const put = jest.spyOn(storage, 'put')
    await expect(
      service.create(
        { ...input, enterpriseProfileId: PROFILE_ID },
        { buffer: PNG_BYTES, size: PNG_BYTES.length },
      ),
    ).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
    expect(put).not.toHaveBeenCalled()
    expect(repository.rows.size).toBe(1)
    expect(queue.add).toHaveBeenCalledTimes(1)
  })
  it('修改发布文案与 Hashtag：只改提交的字段，不改变 attempt 也不投递任务', async () => {
    const row = repository.seed(scripted)
    const updated = await service.updatePublishCopy(row.id, { publishCopy: '  新文案 ' })
    expect(updated).toMatchObject({ publishCopy: '新文案', hashtags: ['#old'], attempt: 1 })
    const cleared = await service.updatePublishCopy(row.id, { publishCopy: '', hashtags: ['#a'] })
    expect(cleared).toMatchObject({ publishCopy: null, hashtags: ['#a'] })
    expect(queue.add).not.toHaveBeenCalled()
    expect(reviewQueue.add).not.toHaveBeenCalled()
  })

  it('修改发布文案：没有脚本、正在写新脚本或被并发提交时返回 INVALID_STATE', async () => {
    const conflict = { errorCode: ErrorCode.INVALID_STATE }
    const empty = repository.seed({ ...scripted, script: null })
    await expect(service.updatePublishCopy(empty.id, { publishCopy: 'x' })).rejects.toMatchObject(
      conflict,
    )

    const writing = repository.seed({ ...scripted, status: VideoGenerationStatus.SCRIPTING })
    queue.states.set(`${writing.id}-script-1`, 'active')
    await expect(service.updatePublishCopy(writing.id, { publishCopy: 'x' })).rejects.toMatchObject(
      conflict,
    )

    const row = repository.seed(scripted)
    jest.spyOn(repository, 'update').mockResolvedValueOnce({ affected: 0 })
    await expect(service.updatePublishCopy(row.id, { publishCopy: 'x' })).rejects.toMatchObject(
      conflict,
    )
    expect(repository.rows.get(row.id)?.publishCopy).toBe('旧文案')
  })

  it('上传参考图片时按签名识别类型并存储到生成任务目录', async () => {
    const generation = await service.create(
      { ...input, inputText: undefined },
      { buffer: PNG_BYTES, size: PNG_BYTES.length },
    )
    const key = `video-studio/generations/${generation.id}/input.png`
    expect(await storage.get(key)).toEqual(PNG_BYTES)
    expect(generation.imageUrl).toBe(`/api/v1/video-generations/${generation.id}/image`)
    expect(await service.getImage(generation.id)).toEqual({
      key,
      contentType: 'image/png',
      size: PNG_BYTES.length,
    })
  })

  it('文案和图片都没有、图片格式不支持或超过上限时返回 VALIDATION_FAILED', async () => {
    const failed = { errorCode: ErrorCode.VALIDATION_FAILED }
    await expect(service.create({ ...input, inputText: undefined })).rejects.toMatchObject(failed)
    await expect(
      service.create(input, { buffer: Buffer.from('not an image'), size: 12 }),
    ).rejects.toMatchObject(failed)
    await expect(
      service.create(input, { buffer: PNG_BYTES, size: 5 * 1024 * 1024 }),
    ).rejects.toMatchObject(failed)
    expect(repository.rows.size).toBe(0)
    expect(queue.add).not.toHaveBeenCalled()
  })

  it('脚本任务仍在队列中时重新生成返回 INVALID_STATE', async () => {
    const generation = await service.create(input)
    await expect(service.regenerateScript(generation.id, {})).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
      status: 409,
    })
    expect(queue.add).toHaveBeenCalledTimes(1)
  })

  it('队列中已没有对应任务时视为中断，允许带修改意见重新提交', async () => {
    const generation = await service.create(input)
    queue.states.delete(`${generation.id}-script-1`)

    expect(await service.get(generation.id)).toMatchObject({ running: false, interrupted: true })
    const resubmitted = await service.regenerateScript(generation.id, { revisionNote: '更快' })

    expect(resubmitted).toMatchObject({ attempt: 2, running: true })
    expect(queue.add).toHaveBeenLastCalledWith(
      JobName.STUDIO_SCRIPT,
      { generationId: generation.id, attempt: 2, revisionNote: '更快' },
      expect.objectContaining({ jobId: `${generation.id}-script-2` }),
    )
  })

  it('读取后被其他请求抢先提交（attempt 已变化）时返回 INVALID_STATE 且不投递', async () => {
    const row = repository.seed(scripted)
    jest.spyOn(repository, 'update').mockResolvedValueOnce({ affected: 0 })
    await expect(service.regenerateScript(row.id, {})).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
    expect(queue.add).not.toHaveBeenCalled()
  })

  it('还没有脚本时提交渲染返回 INVALID_STATE', async () => {
    const row = repository.seed({ ...scripted, status: VideoGenerationStatus.FAILED, script: null })
    await expect(service.render(row.id, {})).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
  })

  it('三视图未确认或确认后又改动选用时提交渲染返回 PRODUCT_VIEWS_NOT_CONFIRMED', async () => {
    const unconfirmed = repository.seed({ ...scripted, productViewsConfirmedIds: null })
    await expect(service.render(unconfirmed.id, {})).rejects.toMatchObject({
      errorCode: ErrorCode.PRODUCT_VIEWS_NOT_CONFIRMED,
    })
    const changed = repository.seed({
      ...scripted,
      productViewIds: { sheet: '44444444-4444-4444-8444-444444444444' },
    })
    await expect(service.render(changed.id, {})).rejects.toMatchObject({
      errorCode: ErrorCode.PRODUCT_VIEWS_NOT_CONFIRMED,
    })
    expect(queue.add).not.toHaveBeenCalled()
  })

  it('定向优化只投递脚本任务，旧版本、旧审核与越界分镜不能覆盖当前草稿', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    const input = {
      target: 'camera' as const,
      attempt: row.attempt,
      reviewedAt: row.scriptReviewScorecard!.reviewedAt,
      revisionNote: '只做缓慢推近',
      shotNumbers: [1],
    }
    await expect(service.revise(row.id, { ...input, attempt: 1 })).rejects.toThrow('脚本已更新')
    await expect(
      service.revise(row.id, { ...input, reviewedAt: '2025-01-01T00:00:00Z' }),
    ).rejects.toThrow('审核意见')
    await expect(service.revise(row.id, { ...input, shotNumbers: [2] })).rejects.toThrow('分镜')
    expect(queue.jobs).toHaveLength(0)
    const task = await service.revise(row.id, input)
    expect(task).toMatchObject({
      attempt: 3,
      running: true,
      status: 'scripting',
      productionReviewCurrent: false,
    })
    expect(queue.add).toHaveBeenCalledWith(
      JobName.STUDIO_SCRIPT,
      {
        generationId: row.id,
        attempt: 3,
        revision: input,
      },
      expect.objectContaining({ jobId: `${row.id}-script-3`, attempts: 1 }),
    )
    await expect(service.revise(row.id, input)).rejects.toThrow('正在进行中')
    expect(queue.jobs).toHaveLength(1)
    expect(clipQueue.jobs).toHaveLength(0)
  })

  it('定向优化带建议键时与提交写在同一次更新中标为已处理，键不存在时不投递', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    const review = row.scriptReviewScorecard!
    const keys = [...suggestionKeysOf(review)]
    const input = {
      target: 'script' as const,
      attempt: row.attempt,
      reviewedAt: review.reviewedAt,
      revisionNote: '缩短结尾',
      shotNumbers: [1],
    }
    await expect(
      service.revise(row.id, { ...input, suggestionKeys: ['issue-99'] }),
    ).rejects.toMatchObject({ errorCode: ErrorCode.INVALID_STATE })
    expect(queue.jobs).toHaveLength(0)
    await service.revise(row.id, { ...input, suggestionKeys: keys.slice(0, 1) })
    expect(row.scriptReviewSuggestions).toEqual({
      reviewedAt: review.reviewedAt,
      statuses: { [keys[0]!]: 'done' },
    })
    expect(queue.jobs).toHaveLength(1)
  })
  it('可沿用上次审核意见继续优化其他项，只有复审后才恢复生成资格', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    const review = row.scriptReviewScorecard!
    row.scriptReviewScorecard = { ...review, revisedTarget: 'camera' }
    const updated = await service.get(row.id)
    expect(updated).toMatchObject({ productionReviewCurrent: false, revisedTarget: 'camera' })
    expect(updated.scriptReview.scorecard).not.toHaveProperty('revisedTarget')
    await expect(service.render(row.id, {})).rejects.toThrow('生成前审核已过期')
    await service.revise(row.id, {
      target: 'script',
      attempt: row.attempt,
      reviewedAt: review.reviewedAt,
      revisionNote: '缩短结尾',
      shotNumbers: [1],
    })
    expect(queue.jobs[0]?.data).toMatchObject({ revision: { target: 'script' } })
    expect(clipQueue.jobs).toHaveLength(0)
  })

  it('送审带过期草稿版本号时返回 409，草稿有改动时版本号加一，旧客户端不带版本号仍可送审', async () => {
    const row = repository.seed({ ...scripted, draftRevision: 2 })
    await expect(
      service.reviewProduction(row.id, { attempt: 1, draftRevision: 1, title: '覆盖' }),
    ).rejects.toMatchObject({ errorCode: ErrorCode.DRAFT_REVISION_CONFLICT })
    await expect(service.render(row.id, { attempt: 1, draftRevision: 1 })).rejects.toMatchObject({
      errorCode: ErrorCode.DRAFT_REVISION_CONFLICT,
    })
    expect(row.title).toBe('标题')

    await service.reviewProduction(row.id, { attempt: 1, draftRevision: 2, title: '新标题' })
    expect(row).toMatchObject({ title: '新标题', draftRevision: 3, attempt: 2 })
    await finishReview()
    await service.reviewProduction(row.id, { attempt: 2 })
    expect(row.draftRevision).toBe(3)
  })

  it('生成前审核原子保存规整后的草稿和状态，审核完成后才可另外投递镜头任务', async () => {
    const row = repository.seed(scripted)
    const update = jest.spyOn(repository, 'update')
    const pending = await service.reviewProduction(row.id, {
      attempt: 1,
      title: '  新标题 ',
      shots: [{ startSec: 0, endSec: 3, visual: '特写', caption: '你好' }],
    })
    expect(update).toHaveBeenCalledTimes(1)
    expect(update).toHaveBeenCalledWith(
      {
        id: row.id,
        status: VideoGenerationStatus.SCRIPTED,
        attempt: 1,
        scriptReviewAttempt: 0,
        productViewRound: 1,
      },
      expect.objectContaining({ title: '新标题', scriptReviewStatus: 'pending', attempt: 2 }),
    )
    expect(pending).toMatchObject({
      status: VideoGenerationStatus.SCRIPTED,
      scriptReview: { status: 'pending', running: true },
      productionReviewCurrent: false,
      attempt: 2,
      title: '新标题',
      shots: [{ startSec: 0, endSec: 10, visual: '特写', caption: '你好' }],
    })
    expect(reviewQueue.add).toHaveBeenCalledWith(
      JobName.STUDIO_SCRIPT_REVIEW,
      { generationId: row.id, reviewAttempt: 1, production: true },
      expect.objectContaining({ jobId: `${row.id}-script-review-1`, attempts: 2 }),
    )
    await expect(service.render(row.id, {}, true)).rejects.toThrow('尚未完成生成前审核')
    await expect(service.reviewProduction(row.id, { attempt: 2 })).rejects.toThrow('正在审核')
    expect(clipQueue.jobs).toHaveLength(0)
    await finishReview()
    const reviewed = await service.get(row.id)
    expect(reviewed.productionReviewCurrent).toBe(true)
    expect(reviewed.scriptReview.scorecard).not.toHaveProperty('productionHash')
    expect(clipQueue.jobs).toHaveLength(0)
    const generation = await service.render(row.id, {})
    expect(generation).toMatchObject({ status: VideoGenerationStatus.RENDERING, attempt: 3 })
    expect(queue.add).not.toHaveBeenCalled()
    expect(clipQueue.add).toHaveBeenCalledWith(
      JobName.STUDIO_RENDER,
      { generationId: row.id, attempt: 3 },
      expect.objectContaining({ jobId: `${row.id}-render-3` }),
    )
  })

  it('绑定仅允许本企业本任务的普通参考图，拒绝首帧、设定图和其他任务图片，禁止过期后生成', async () => {
    const row = repository.seed(scripted)
    const active = '7410bd87-36b3-4a2c-b030-78d68ac3417e'
    const frame = '95980bb6-f917-4c57-b6f3-e545d705451d'
    const other = 'c6be17e5-b121-4da0-b0d4-a023c978d765'
    const bound = (imageId: string) => [
      {
        startSec: 0,
        endSec: 10,
        visual: '耳机\n  金属细节',
        caption: '',
        resources: [{ name: '耳机', kind: 'prop' as const, imageId, fileName: '耳机.png' }],
      },
    ]
    const firstFrame = { key: frame, sha256: 'a'.repeat(64), extension: 'png' }
    const refs = {
      firstFrame,
      references: [{ key: active, sha256: 'b'.repeat(64), extension: 'png' }],
      referenceIds: [active],
    }
    referenceImages.loadForRender.mockResolvedValue(refs)
    for (const imageId of [frame, CONFIRMED_VIEWS.sheet, other]) {
      await expect(
        service.reviewProduction(row.id, { attempt: 1, shots: bound(imageId) }),
      ).rejects.toThrow('解除绑定')
    }
    expect(reviewQueue.jobs).toHaveLength(0)
    expect(row.attempt).toBe(1)
    await reviewDraft(row, { shots: bound(active) })
    expect(row.shots).toEqual(bound(active))
    expect((await service.get(row.id)).productionReviewCurrent).toBe(true)
    const renamed = bound(active)
    renamed[0]!.resources[0]!.fileName = '展示名.png'
    await expect(service.previewClips(row.id, { shots: renamed })).resolves.toHaveProperty('items')
    renamed[0]!.resources[0]!.name = '其他名字'
    await expect(service.render(row.id, { shots: renamed })).rejects.toThrow('生成前审核已过期')
    // 即使替换为同内容图片，已删除的绑定也不得继续使用。
    referenceImages.loadForRender.mockResolvedValue({ ...refs, referenceIds: [other] })
    expect((await service.get(row.id)).productionReviewCurrent).toBe(false)
    await expect(service.render(row.id, {}, true)).rejects.toThrow('解除绑定')
    expect(clipQueue.jobs).toHaveLength(0)
    await reviewDraft(row, { shots: row.shots.map(shot => ({ ...shot, resources: [] })) })
    expect(row.shots[0]?.resources).toBeUndefined()
    expect((await service.get(row.id)).productionReviewCurrent).toBe(true)
  })

  it('没有资源绑定时完全兼容历史审核摘要，空资源数组也不改变摘要', () => {
    const row = repository.seed(scripted)
    const expected = sha256(
      Buffer.from(
        JSON.stringify([
          '标题',
          '脚本',
          [[0, 10, 'v', 'c']],
          'prompt',
          '',
          10,
          '9:16',
          'per_shot',
          'reference',
          false,
          true,
          null,
          CONFIRMED_VIEWS.sheet,
          null,
          [],
        ]),
      ),
    )
    expect(productionHash(row, { references: [] })).toBe(expected)
    row.shots = row.shots.map(shot => ({ ...shot, resources: [] }))
    expect(productionHash(row, { references: [] })).toBe(expected)
    row.captionsEnabled = false
    expect(productionHash(row, { references: [] })).toBe(expected)
    row.clipResolution = '1080P'
    expect(productionHash(row, { references: [] })).toBe(expected)
    row.clipModel = 'happywan-prime'
    expect(productionHash(row, { references: [] })).not.toBe(expected)
  })

  it('切换字幕烧录开关不让已完成的生成前审核失效，切换原生声音同步更新同时间轴剪辑快照', async () => {
    const row = repository.seed({
      ...scripted,
      clipAudio: false,
      captionsEnabled: true,
      edit: {
        clipIds: ['11111111-1111-4111-8111-111111111111'],
        keepAudio: false,
        captionsEnabled: true,
        captions: [{ startSec: 0, endSec: 10, caption: 'c' }],
      },
    })
    await reviewDraft(row, {})
    expect((await service.get(row.id)).productionReviewCurrent).toBe(true)
    const rendered = await service.render(row.id, { captionsEnabled: false }, true)
    expect(rendered.captionsEnabled).toBe(false)
    expect(row.edit?.captionsEnabled).toBe(false)
    row.status = VideoGenerationStatus.SCRIPTED
    expect((await service.get(row.id)).productionReviewCurrent).toBe(true)

    await reviewDraft(row, { clipAudio: true })
    expect(row.edit?.keepAudio).toBe(true)
  })

  it('外贸脚本残留“[待补充：…]”或“【需实拍素材】”时允许送 Bot 审核，但硬性阻断付费镜头预估与生成', async () => {
    const row = repository.seed({
      ...scripted,
      shots: [{ startSec: 0, endSec: 10, visual: '展示车间 [待补充：数控机床台数]', caption: 'c' }],
    })
    await reviewDraft(row, {})
    await expect(service.previewClips(row.id, {})).rejects.toThrow('待补充')
    await expect(service.render(row.id, {}, true)).rejects.toThrow('待补充')

    await reviewDraft(row, {
      shots: [{ startSec: 0, endSec: 10, visual: '【需实拍素材】出厂耐压检验现场', caption: 'c' }],
    })
    await expect(service.previewClips(row.id, {})).rejects.toThrow('需实拍素材')
    await expect(service.render(row.id, {}, true)).rejects.toThrow('需实拍素材')
    expect(clipQueue.jobs).toHaveLength(0)
  })

  it('送审排队后删除图片，执行审核前重新验证资源归属', async () => {
    const row = repository.seed(scripted)
    const imageId = 'd781d783-2c5e-4295-b665-3782218d2ab7'
    referenceImages.loadForRender.mockResolvedValue({
      references: [{ key: 'ref.png', sha256: 'a'.repeat(64), extension: 'png' }],
      referenceIds: [imageId],
    })
    await service.reviewProduction(row.id, {
      attempt: 1,
      shots: [
        {
          startSec: 0,
          endSec: 10,
          visual: '镜头正文',
          caption: '',
          resources: [{ name: '闲置资源', kind: 'scene', imageId }],
        },
      ],
    })
    referenceImages.loadForRender.mockResolvedValue({ references: [] })
    await expect(finishReview()).rejects.toThrow('解除绑定')
    expect(row.scriptReviewScorecard).toBeNull()
  })

  it('整段提示词合并后超限，在保存审核草稿前拒绝', async () => {
    const row = repository.seed(scripted)
    const shots = [0, 5].map(startSec => ({
      startSec,
      endSec: startSec + 5,
      visual: '景'.repeat(8000),
      caption: '',
    }))
    await expect(
      service.reviewProduction(row.id, { attempt: 1, shots, clipSplitMode: 'single' }),
    ).rejects.toThrow('12000')
    expect(row.attempt).toBe(1)
    expect(reviewQueue.jobs).toHaveLength(0)
    await reviewDraft(row, { shots, clipSplitMode: 'per_shot' })
    expect(row.shots).toEqual(shots)
  })

  it('过期草稿与并发保存冲突不会覆盖当前脚本，也不投递审核任务', async () => {
    const row = repository.seed(scripted)
    await expect(service.reviewProduction(row.id, { attempt: 0, script: '过期' })).rejects.toThrow(
      '草稿已更新',
    )
    jest.spyOn(repository, 'update').mockResolvedValueOnce({ affected: 0 })
    await expect(service.reviewProduction(row.id, { attempt: 1, script: '并发' })).rejects.toThrow(
      '草稿已更新',
    )
    expect(repository.rows.get(row.id)).toMatchObject({ script: '脚本', attempt: 1 })
    expect(reviewQueue.jobs).toHaveLength(0)
  })

  it('未审核或生成前审核失败时都不能生成', async () => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    const row = repository.seed(scripted)
    expect((await service.get(row.id)).productionReviewCurrent).toBe(false)
    await expect(service.render(row.id, {})).rejects.toThrow('尚未完成生成前审核')
    await service.reviewProduction(row.id, { attempt: 1 })
    await scriptReview.markFailed(
      { generationId: row.id, reviewAttempt: 1, production: true },
      new Error('超时'),
    )
    await expect(service.render(row.id, {}, true)).rejects.toThrow('尚未完成生成前审核')
    expect(clipQueue.jobs).toHaveLength(0)
  })

  it('审核后修改剧本、运镜、引导图或设定图，旧接口与镜头接口都不能绕过复审', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    await expect(service.render(row.id, { script: '改稿' })).rejects.toThrow('生成前审核已过期')
    await expect(
      service.render(
        row.id,
        { shots: [{ startSec: 0, endSec: 10, visual: '环绕', caption: 'c' }] },
        true,
      ),
    ).rejects.toThrow('生成前审核已过期')
    await expect(service.render(row.id, { clipAudio: true })).rejects.toThrow('生成前审核已过期')
    referenceImages.loadForRender.mockResolvedValue({ references: [{ sha256: 'a'.repeat(64) }] })
    expect((await service.get(row.id)).productionReviewCurrent).toBe(false)
    await expect(service.render(row.id, {}, true)).rejects.toThrow('生成前审核已过期')
    referenceImages.loadForRender.mockResolvedValue({
      references: [],
      firstFrame: { sha256: 'b'.repeat(64) },
    })
    await expect(service.render(row.id, {})).rejects.toThrow('生成前审核已过期')
    referenceImages.loadForRender.mockResolvedValue({ references: [] })
    const newViews = { sheet: '44444444-4444-4444-8444-444444444444' }
    await repository.update(
      { id: row.id },
      { productViewIds: newViews, productViewsConfirmedIds: newViews },
    )
    await expect(service.render(row.id, {})).rejects.toThrow('生成前审核已过期')
    expect(clipQueue.jobs).toHaveLength(0)
    expect(reviewQueue.jobs).toHaveLength(1)
    expect(row.script).toBe('脚本')
  })

  it('投递审核任务失败时把生成前审核标记为 failed', async () => {
    const row = repository.seed(scripted)
    reviewQueue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(service.reviewProduction(row.id, { attempt: 1 })).rejects.toThrow('redis down')
    expect(repository.rows.get(row.id)).toMatchObject({
      scriptReviewStatus: 'failed',
      scriptReviewError: '下发校验任务失败：redis down',
      scriptReviewAttempt: 1,
    })
  })

  it('投递失败时把生成任务标记为 failed 并抛出错误', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    clipQueue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(service.render(row.id, {})).rejects.toThrow('redis down')
    expect(repository.rows.get(row.id)).toMatchObject({
      status: VideoGenerationStatus.FAILED,
      failedStage: 'video',
      error: '下发任务失败：redis down',
    })
  })

  it('不存在的生成任务返回 NOT_FOUND，列表按创建时间倒序', async () => {
    await expect(service.get('00000000-0000-4000-8000-000000000000')).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
    const first = repository.seed(scripted)
    const second = repository.seed(scripted)
    const page = await service.list({ page: 1, pageSize: 20 })
    expect(page.total).toBe(2)
    expect(page.items.map(item => item.id)).toEqual([second.id, first.id])
  })

  it('先组合检索标题与原始文案、状态及后续操作，再按时间倒序分页', async () => {
    const a = repository.seed({ ...scripted, title: 'E-ink 50%_A\\B', inputText: null })
    const b = repository.seed({ ...scripted, title: null, inputText: '验收 50%_a\\b' })
    repository.seed({ ...scripted, title: '50%_a\\b', status: VideoGenerationStatus.FAILED })
    repository.seed({ ...scripted, title: '50%_a\\b', videoPrompt: null })
    repository.seed({ ...scripted, title: '50%_a\\b', script: '' })
    repository.seed({ ...scripted, title: '50Xaa\\b' })
    const query = {
      page: 1,
      pageSize: 1,
      keyword: '50%_a\\b',
      status: VideoGenerationStatus.SCRIPTED,
      readyFor: 'clips' as const,
    }
    const first = await service.list(query)
    expect(first.total).toBe(2)
    expect(first.items.map(item => item.id)).toEqual([b.id])
    const second = await service.list({ ...query, page: 2 })
    expect(second.items.map(item => item.id)).toEqual([a.id])
  })

  it('剪辑选择器包含保留剪辑或成片的失败任务，标题和原文均可查找', async () => {
    const edit = { clipIds: ['old'], keepAudio: false, captionsEnabled: false, captions: [] }
    const first = repository.seed({
      ...scripted,
      title: '蓝牙耳机',
      status: VideoGenerationStatus.FAILED,
      edit,
    })
    const second = repository.seed({
      ...scripted,
      title: '预览',
      inputText: '蓝牙耳机',
      renderId: 'render',
    })
    repository.seed({ ...scripted, title: '蓝牙耳机' })
    repository.seed({ ...scripted, title: '别的产品', renderId: 'other' })
    const page = await service.list({ page: 1, pageSize: 20, keyword: '蓝牙', readyFor: 'edit' })
    expect(page.items.map(item => item.id)).toEqual([second.id, first.id])
    expect(page.total).toBe(2)
  })

  it('列表批量核对送审素材，与详情保持一致', async () => {
    const first = repository.seed(scripted)
    const second = repository.seed(scripted)
    await reviewDraft(first)
    await reviewDraft(second)
    referenceImages.loadForRender.mockClear()
    referenceImages.loadForRenderMany.mockResolvedValueOnce(
      new Map([
        [first.id, { references: [] }],
        [second.id, { references: [{ sha256: 'changed' }] }],
      ]),
    )
    const page = await service.list({ page: 1, pageSize: 20 })
    expect(page.items.map(item => item.productionReviewCurrent)).toEqual([false, true])
    expect(referenceImages.loadForRenderMany).toHaveBeenCalledWith([second.id, first.id])
    expect(referenceImages.loadForRender).not.toHaveBeenCalled()
  })

  it('首次提交前服务中断时允许重试，旧页面不能覆盖已有脚本或重发镜头', async () => {
    const pending = repository.seed({
      ...scripted,
      status: VideoGenerationStatus.PENDING,
      script: null,
      attempt: 0,
    })
    await expect(service.get(pending.id)).resolves.toMatchObject({
      running: false,
      interrupted: true,
    })
    await expect(service.regenerateScript(pending.id, { attempt: 0 })).resolves.toMatchObject({
      running: true,
    })
    const row = repository.seed(scripted)
    await reviewDraft(row)
    await expect(service.regenerateScript(row.id, { attempt: 1 })).rejects.toThrow('脚本已更新')
    await expect(service.render(row.id, { attempt: 1 }, true)).rejects.toThrow('草稿已更新')
    expect(clipQueue.jobs).toHaveLength(0)
    expect(queue.jobs).toHaveLength(1)
  })

  it('设定图更新中禁止沿用旧的确认状态送审或投递镜头', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    viewsRunning.mockResolvedValue(true)
    await expect(service.reviewProduction(row.id, { attempt: 2 })).rejects.toThrow('正在生成中')
    await expect(service.render(row.id, { attempt: 2 }, true)).rejects.toThrow('正在生成中')
    expect(reviewQueue.jobs).toHaveLength(1)
    expect(clipQueue.jobs).toHaveLength(0)
  })

  it('投递失败保留原成片和同时间轴的用户剪辑', async () => {
    const edit = { clipIds: ['old'], keepAudio: false, captionsEnabled: false, captions: [] }
    const row = repository.seed({ ...scripted, edit, renderId: 'old', renderEngine: 'ffmpeg' })
    await reviewDraft(row)
    clipQueue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(service.render(row.id, { attempt: 2 })).rejects.toThrow('redis down')
    await expect(service.get(row.id)).resolves.toMatchObject({
      edit,
      renderId: 'old',
      renderEngine: 'ffmpeg',
      failedStage: 'video',
    })
  })

  it('两次生成前审核核对同一版本时只投递一次', async () => {
    const row = repository.seed(scripted)
    const stale = { ...row }
    await service.reviewProduction(row.id, { attempt: 1 })
    await expect(scriptReview.submit(stale, {})).rejects.toThrow('草稿已更新')
    expect(reviewQueue.jobs).toHaveLength(1)
  })

  it('重写期间晚到的旧版校验不再调用审核器或回写状态', async () => {
    const row = repository.seed(scripted)
    await service.reviewProduction(row.id, { attempt: 1 })
    await service.regenerateScript(row.id, { attempt: row.attempt })
    const job = reviewQueue.jobs[0]!
    await expect(
      scriptReview.run(job.data as ScriptReviewJobData, job.opts.jobId),
    ).resolves.toMatchObject({ skipped: true })
    expect(row.scriptReviewStatus).toBeNull()
  })

  it('自动剪辑沿用生成队列的当前轮次锁，不能重复提交', async () => {
    const row = repository.seed({
      ...scripted,
      status: VideoGenerationStatus.COMPOSING,
      attempt: 4,
    })
    clipQueue.states.set(row.id + '-render-4', 'active')
    expect(await service.get(row.id)).toMatchObject({ running: true, interrupted: false })
    clipQueue.states.set(row.id + '-render-4', 'failed')
    expect(await service.get(row.id)).toMatchObject({ running: false, interrupted: true })
  })
  it('运行信息返回当前的脚本、镜头合成与发布引擎', () => {
    expect(service.meta()).toEqual({
      narrationAvailable: false,
      clipEngine: null,
      scriptEngine: { id: 'mock', label: expect.any(String) },
      renderEngine: { id: 'mock', label: expect.any(String) },
      publisherEngine: { id: 'mock', label: expect.any(String) },
    })
  })

  it('剪辑按任务版本提交，不校验付费生成配置或重新确认设定图', async () => {
    const row = repository.seed({ ...scripted, productViewsConfirmedIds: null })
    const edit = { clipIds: ['clip-1'], captionsEnabled: false, keepAudio: false, captions: [] }
    await expect(service.compose(row.id, { ...edit, attempt: 0 })).rejects.toThrow('任务已更新')
    expect(composeQueue.jobs).toHaveLength(0)
    expect(await service.compose(row.id, { ...edit, attempt: 1 })).toMatchObject({
      status: VideoGenerationStatus.COMPOSING,
      running: true,
    })
    expect(clips.editSources).toHaveBeenCalledWith(expect.objectContaining({ id: row.id }), edit)
    expect(clips.validateRender).not.toHaveBeenCalled()
    expect(clipQueue.jobs).toHaveLength(0)
    expect(composeQueue.jobs[0]?.data).toMatchObject({ operation: 'compose', attempt: 2 })
    expect(composeQueue.jobs[0]?.opts.jobId).toBe(`${row.id}-compose-2`)
    expect(await service.get(row.id)).toMatchObject({ running: true })
    composeQueue.states.clear()
    expect(await service.get(row.id)).toMatchObject({ running: false, interrupted: true })
    expect(repository.rows.get(row.id)?.edit).toEqual(edit)
  })
  it('预估不要求审核，但同样执行版本约束，正式提交前重新核验，失败素材未选重做时不投递', async () => {
    const row = repository.seed(scripted)
    await expect(service.previewClips(row.id, { attempt: 1 })).resolves.toHaveProperty('items')
    await reviewDraft(row)
    const before = structuredClone(row)
    await expect(service.previewClips(row.id, { attempt: 1 })).rejects.toThrow('草稿已更新')
    clips.preview.mockClear()
    const plan = await service.previewClips(row.id, { attempt: 2 })
    expect(plan.items[0]).toMatchObject({ action: 'create', clipId: null })
    clips.preview.mockResolvedValueOnce({
      items: [{ action: 'failed', shotIndex: 0, durationSec: 10, clipId: 'failed' }],
    })
    await expect(service.render(row.id, { attempt: 2 }, true)).rejects.toThrow(
      '镜头 1 上次生成失败',
    )
    expect(clips.preview).toHaveBeenCalledTimes(2)
    expect(row).toEqual(before)
    expect(clipQueue.jobs).toHaveLength(0)
  })

  it('正式提交按用户确认的新提交范围检查预估，拒绝时不改任务也不投递', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    const before = structuredClone(row)
    for (const approvedNewShotIndices of [[], [1]]) {
      await expect(
        service.render(row.id, { attempt: 2, approvedNewShotIndices }, true),
      ).rejects.toThrow('重新预览')
    }
    expect(clipQueue.jobs).toHaveLength(0)
    expect(row).toEqual(before)
    await service.render(row.id, { attempt: 2, approvedNewShotIndices: [0] }, true)
    expect(clipQueue.jobs[0]?.data).toMatchObject({
      operation: 'clips',
      attempt: 3,
      approvedNewShotIndices: [0],
    })
  })

  it('计划仅复用时，旧版合成任务也传递空的新提交范围', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    clips.preview.mockResolvedValueOnce({
      items: [{ action: 'reuse', shotIndex: 0, durationSec: 10, clipId: 'saved' }],
    })
    await service.render(row.id, { attempt: 2, approvedNewShotIndices: [] })
    expect(clipQueue.jobs[0]?.data).toMatchObject({ approvedNewShotIndices: [], attempt: 3 })
  })

  it('镜头请求只投递镜头任务', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    await service.render(row.id, {}, true)
    expect(clipQueue.jobs[0]?.data).toMatchObject({ operation: 'clips', attempt: 3 })
  })
  it('兼容旧接口生成镜头：先预检镜头再投递独立队列，进度查询使用同一队列', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    const result = await service.render(row.id, {})
    expect(clips.validateRender).toHaveBeenCalledWith(expect.objectContaining({ id: row.id }), [])
    expect(clipQueue.jobs).toHaveLength(1)
    expect(queue.jobs).toHaveLength(0)
    expect(clipQueue.jobs[0]?.opts.attempts).toBe(1)
    expect(result).toMatchObject({ running: true, clipAudio: false })
    clipQueue.states.clear()
    expect(await service.get(row.id)).toMatchObject({ running: false, interrupted: true })
  })

  it('镜头生成服务未配置或预检失败时不投递渲染', async () => {
    const row = repository.seed(scripted)
    clips.validateRender.mockRejectedValueOnce(new Error('尚未配置 ComfyUI 镜头生成服务'))
    await expect(service.render(row.id, {})).rejects.toThrow('尚未配置')
    expect(clipQueue.add).not.toHaveBeenCalled()
    expect(repository.rows.get(row.id)?.status).toBe(VideoGenerationStatus.SCRIPTED)
  })

  it('创建时保存原生声音开关；渲染可切换，未传时沿用任务设置', async () => {
    const created = await service.create({ ...input, clipAudio: true })
    expect(created.clipAudio).toBe(true)
    expect(repository.rows.get(created.id)?.clipAudio).toBe(true)
    expect((await service.create(input)).clipAudio).toBe(false)

    const row = repository.seed({ ...scripted, clipAudio: false })
    await reviewDraft(row, { clipAudio: true })
    row.scriptReviewScorecard = { ...row.scriptReviewScorecard!, verdict: 'pass' }
    expect(await service.render(row.id, { clipAudio: true })).toMatchObject({ clipAudio: true })
    expect(clips.validateRender).toHaveBeenLastCalledWith(
      expect.objectContaining({ clipAudio: true }),
      [],
    )
    clipQueue.states.clear()
    await service.render(row.id, {})
    expect(repository.rows.get(row.id)?.clipAudio).toBe(true)
  })

  it('创建时保存字幕烧录开关（默认开启）；渲染可切换，未传时沿用任务设置', async () => {
    const created = await service.create(input)
    expect(created.captionsEnabled).toBe(true)
    expect(repository.rows.get(created.id)?.captionsEnabled).toBe(true)
    const off = await service.create({ ...input, captionsEnabled: false })
    expect(off.captionsEnabled).toBe(false)
    expect(repository.rows.get(off.id)?.captionsEnabled).toBe(false)

    const row = repository.seed({ ...scripted, captionsEnabled: true })
    await reviewDraft(row, { captionsEnabled: false })
    expect(await service.render(row.id, { captionsEnabled: false })).toMatchObject({
      captionsEnabled: false,
    })
    expect(clips.validateRender).toHaveBeenLastCalledWith(
      expect.objectContaining({ captionsEnabled: false }),
      [],
    )
    clipQueue.states.clear()
    await service.render(row.id, {})
    expect(repository.rows.get(row.id)?.captionsEnabled).toBe(false)
    clipQueue.states.clear()
    await reviewDraft(row, { captionsEnabled: true })
    await service.render(row.id, { captionsEnabled: true })
    expect(repository.rows.get(row.id)?.captionsEnabled).toBe(true)
  })

  it('旧任务没有字幕开关时按开启展示与渲染', async () => {
    const row = repository.seed({ ...scripted, captionsEnabled: undefined })
    expect((await service.get(row.id)).captionsEnabled).toBe(true)
    await reviewDraft(row)
    await service.render(row.id, {})
    expect(repository.rows.get(row.id)?.captionsEnabled).toBe(true)
  })

  it('旧任务仍逐镜生成，智能分组边界变化需重审并重置剪辑，保留上次成片', async () => {
    const legacy = repository.seed(scripted)
    expect((await service.get(legacy.id)).clipSplitMode).toBe('per_shot')
    const shots = [
      { startSec: 0, endSec: 5, visual: '人物走上楼梯', caption: '' },
      { startSec: 5, endSec: 10, visual: '人物伸手推门', caption: '' },
    ]
    const edit = { clipIds: ['old'], keepAudio: false, captionsEnabled: true, captions: [] }
    const row = repository.seed({
      ...scripted,
      clipSplitMode: 'smart',
      shots,
      edit,
      renderId: 'old-render',
    })
    await reviewDraft(row)
    expect(row.edit).toEqual(edit)
    expect((await service.get(row.id)).productionReviewCurrent).toBe(true)
    const split = [shots[0]!, { ...shots[1]!, startNewGroup: true }]
    await expect(service.render(row.id, { shots: split })).rejects.toThrow('生成前审核已过期')
    await reviewDraft(row, { shots: split })
    expect(row.shots[1]?.startNewGroup).toBe(true)
    expect(row.edit).toBeNull()
    expect(row.renderId).toBe('old-render')
    expect((await service.get(row.id)).productionReviewCurrent).toBe(true)
  })
  it('场景变化导致智能分组边界移动时重置剪辑，已有分界标为手动时只需重审', async () => {
    const scenes = [
      { name: '楼梯', kind: 'scene' as const, imageId: 'f4c9069b-9f3d-4e2a-82ed-a749fee896e0' },
      { name: '室内', kind: 'scene' as const, imageId: 'c6be17e5-b121-4da0-b0d4-a023c978d765' },
    ]
    referenceImages.loadForRender.mockResolvedValue({
      referenceIds: scenes.map(scene => scene.imageId),
      references: scenes.map((scene, i) => ({
        key: scene.imageId,
        sha256: String(i).repeat(64),
        extension: 'png',
      })),
    })
    const shots = [
      { startSec: 0, endSec: 5, visual: '人物走上楼梯', caption: '', resources: [scenes[0]!] },
      { startSec: 5, endSec: 10, visual: '人物走入室内', caption: '', resources: [scenes[1]!] },
    ]
    const edit = { clipIds: ['old'], keepAudio: false, captionsEnabled: true, captions: [] }
    const row = repository.seed({
      ...scripted,
      clipSplitMode: 'smart',
      shots: shots.map(shot => ({ ...shot, resources: [] })),
      edit,
    })
    await reviewDraft(row, { shots })
    expect(row.edit).toBeNull()
    const split = [shots[0]!, { ...shots[1]!, startNewGroup: true }]
    await expect(service.render(row.id, { shots: split })).rejects.toThrow('生成前审核已过期')
    row.edit = { ...edit, clipIds: ['stairs', 'room'] }
    await reviewDraft(row, { shots: split })
    expect(row.edit?.clipIds).toEqual(['stairs', 'room'])
  })
  it('重新生成指定镜头无需额外开关，素材 id 随渲染保存', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    const clipId = '55555555-5555-4555-8555-555555555555'
    await service.render(row.id, { regenerateClipIds: [clipId] })
    expect(clips.validateRender).toHaveBeenCalledWith(expect.anything(), [clipId])
    expect(repository.rows.get(row.id)?.regenerateClipIds).toEqual([clipId])
  })
  it('镜头画质与模型随渲染保存，未传时沿用任务设置；换模型需重新审核，换画质不需要', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    await expect(service.render(row.id, { clipModel: 'happywan-prime' })).rejects.toThrow(
      '生成前审核已过期',
    )
    row.clipModel = 'happywan-prime'
    expect((await service.get(row.id)).productionReviewStaleReasons).toEqual(['模型已更改'])
    row.clipModel = null
    await reviewDraft(row, { clipModel: 'happywan-prime' })
    const result = await service.render(row.id, {
      clipResolution: '1080P',
      clipModel: 'happywan-prime',
    })
    expect(result).toMatchObject({ clipResolution: '1080P', clipModel: 'happywan-prime' })
    expect(clips.validateRender).toHaveBeenCalledWith(
      expect.objectContaining({ clipResolution: '1080P', clipModel: 'happywan-prime' }),
      [],
    )
    clipQueue.states.clear()
    await service.render(row.id, { clipResolution: '480P' })
    expect(repository.rows.get(row.id)).toMatchObject({
      clipResolution: '480P',
      clipModel: 'happywan-prime',
    })
  })
  it('首帧起拍创建时必须上传首帧图，首帧随任务保存并记录生成设置', async () => {
    const firstFrame = { buffer: PNG_BYTES, size: PNG_BYTES.length }
    const before = repository.rows.size
    await expect(service.create({ ...input, clipGuideMode: 'first_frame' })).rejects.toMatchObject({
      errorCode: ErrorCode.VALIDATION_FAILED,
      message: '首帧起拍模式需要上传首帧图',
    })
    await expect(
      service.create({ ...input, clipGuideMode: 'first_frame' }, undefined, {
        buffer: Buffer.from('not an image'),
        size: 12,
      }),
    ).rejects.toMatchObject({ errorCode: ErrorCode.VALIDATION_FAILED })
    expect(repository.rows.size).toBe(before)
    expect(referenceImages.upload).not.toHaveBeenCalled()

    const generation = await service.create(
      {
        ...input,
        clipSplitMode: 'single',
        clipGuideMode: 'first_frame',
        clipModel: 'happywan-prime',
      },
      undefined,
      firstFrame,
    )
    expect(referenceImages.upload).toHaveBeenCalledWith(generation.id, 'first_frame', firstFrame)
    expect(repository.rows.get(generation.id)).toMatchObject({
      clipSplitMode: 'single',
      clipGuideMode: 'first_frame',
      clipModel: 'happywan-prime',
      scriptSettings: null,
    })
  })

  it('审核结论不是通过时，渲染必须明确确认跳过审核；镜头预估不受影响', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    row.scriptReviewScorecard = { ...row.scriptReviewScorecard!, verdict: 'revise' }
    await expect(service.previewClips(row.id, {})).resolves.toBeDefined()
    await expect(service.render(row.id, {})).rejects.toMatchObject({
      errorCode: ErrorCode.PRODUCTION_REVIEW_NOT_PASSED,
      message: '生成前审核未通过，确认仍要生成后再提交',
    })
    expect(clipQueue.jobs).toHaveLength(0)
    await service.render(row.id, { skipReview: true })
    expect(repository.rows.get(row.id)?.status).toBe(VideoGenerationStatus.RENDERING)
    expect(clipQueue.jobs[0]?.data).toMatchObject({ skipReview: true })
  })

  it('从未审核或审核已过期时，确认跳过审核即可生成；分镜资源仍必须有效', async () => {
    const row = repository.seed(scripted)
    await expect(service.previewClips(row.id, {})).resolves.toBeDefined()
    await expect(service.render(row.id, {}, true)).rejects.toMatchObject({
      errorCode: ErrorCode.PRODUCTION_REVIEW_NOT_PASSED,
      message: '尚未完成生成前审核，确认跳过审核后再提交',
    })
    expect(clipQueue.jobs).toHaveLength(0)
    await service.render(row.id, { skipReview: true }, true)
    expect(repository.rows.get(row.id)?.status).toBe(VideoGenerationStatus.RENDERING)

    const stale = repository.seed(scripted)
    await reviewDraft(stale)
    await expect(service.render(stale.id, { script: '改稿' })).rejects.toMatchObject({
      errorCode: ErrorCode.PRODUCTION_REVIEW_NOT_PASSED,
      message: '生成前审核已过期，内容已变化，确认跳过审核后再提交',
    })
    await service.render(stale.id, { script: '改稿', skipReview: true })
    expect(repository.rows.get(stale.id)).toMatchObject({
      script: '改稿',
      status: VideoGenerationStatus.RENDERING,
    })
  })

  it('素材拓展进行中不能送审', async () => {
    const row = repository.seed(scripted)
    materials.isExpanding.mockResolvedValueOnce(true)
    await expect(service.reviewProduction(row.id, { attempt: row.attempt })).rejects.toThrow(
      '素材拓展正在进行，请完成后再送审',
    )
    expect(reviewQueue.jobs).toHaveLength(0)
    await reviewDraft(row)
    expect((await service.get(row.id)).productionReviewCurrent).toBe(true)
  })

  it('审核失效时逐项给出原因，旧审核没有摘要时给出笼统原因', async () => {
    const row = repository.seed(scripted)
    await reviewDraft(row)
    expect((await service.get(row.id)).productionReviewStaleReasons).toEqual([])
    row.shots = [{ startSec: 0, endSec: 10, visual: '新画面', caption: 'c' }]
    row.clipAudio = true
    referenceImages.loadForRender.mockResolvedValue({
      references: [],
      firstFrame: { sha256: 'b'.repeat(64) },
    })
    const detail = await service.get(row.id)
    expect(detail.productionReviewCurrent).toBe(false)
    expect(detail.productionReviewStaleReasons).toEqual([
      '脚本或分镜已修改',
      '首帧图已更换',
      '原生声音设置已更改',
    ])
    const { productionBasis: _basis, ...legacy } = row.scriptReviewScorecard!
    row.scriptReviewScorecard = legacy
    expect((await service.get(row.id)).productionReviewStaleReasons).toEqual(['审核内容已变化'])
  })

  it('预检按草稿列出首帧冲突与分段问题，不保存草稿', async () => {
    const row = repository.seed({
      ...scripted,
      shots: [
        {
          startSec: 0,
          endSec: 5,
          visual: '人物入场',
          caption: '',
          resources: [{ name: '人物', kind: 'person', imageId: 'c'.repeat(8) }],
        },
        { startSec: 5, endSec: 10, visual: '产品特写', caption: '' },
      ],
    })
    const missing = await service.checkProduction(row.id, {
      clipSplitMode: 'per_shot',
      clipGuideMode: 'first_frame',
    })
    expect(missing.issues).toContainEqual(
      expect.objectContaining({ severity: 'error', message: '首帧模式需要先上传首帧图' }),
    )
    referenceImages.loadForRender.mockResolvedValue({
      references: [],
      firstFrame: { sha256: 'a'.repeat(64) },
    })
    const result = await service.checkProduction(row.id, {
      clipSplitMode: 'per_shot',
      clipGuideMode: 'first_frame',
    })
    expect(result.issues).toContainEqual({
      severity: 'warning',
      message: '首帧起拍模式下第 1 段不会使用产品三视图',
      shotIndices: [0],
    })
    expect(repository.rows.get(row.id)?.clipGuideMode).toBeUndefined()
    row.script = null
    expect((await service.checkProduction(row.id, {})).issues).toEqual([
      { severity: 'error', message: '请先生成脚本和提示词' },
    ])
  })
  it('镜头生成方式与引导方式随渲染保存；首帧模式缺少首帧图时返回 INVALID_STATE', async () => {
    const row = repository.seed(scripted)
    referenceImages.loadForRender.mockResolvedValue({
      references: [],
      firstFrame: { sha256: 'a'.repeat(64) },
    })
    await reviewDraft(row, { clipSplitMode: 'single', clipGuideMode: 'first_frame' })
    const result = await service.render(row.id, {
      clipSplitMode: 'single',
      clipGuideMode: 'first_frame',
    })
    expect(result).toMatchObject({ clipSplitMode: 'single', clipGuideMode: 'first_frame' })
    expect(clips.validateRender).toHaveBeenCalledWith(
      expect.objectContaining({ clipSplitMode: 'single', clipGuideMode: 'first_frame' }),
      [],
    )

    clipQueue.states.clear()
    referenceImages.loadForRender.mockResolvedValue({ references: [] })
    await expect(service.render(row.id, { clipGuideMode: 'first_frame' })).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
    expect(clips.validateRender).toHaveBeenCalledTimes(1)
    expect(clipQueue.add).toHaveBeenCalledTimes(1)
  })
})
