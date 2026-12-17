/**
 * @file 视频工作室队列处理器测试
 * @description 验证脚本写好后发布落定事件且不自动审核、按任务当前的镜头生成设置写脚本并记录写脚本采用的设置、定向改稿隔离、生成前版本复核、分组选材、独立字幕、合成去重与重试，以及素材库配乐的取用与不可用时改用自动生成的配乐。按落库版本断言脚本和合成反馈。
 */
import { Logger } from '@nestjs/common'
import { EventEmitter2 } from '@nestjs/event-emitter'
import { UnrecoverableError } from 'bullmq'
import {
  AgentFeedbackKind,
  BotReviewStatus,
  VideoClipSplitMode,
  VideoGenerationStatus,
  VideoRenderSource,
  type VideoRevisionRequest,
  type VideoFinish,
  VideoTradePresetId,
} from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { BusinessException } from '@exceptions/business.exception'
import { MockAgentAdapter } from '@integrations/agent/adapters/mock.adapter'
import { IntegrationError } from '@integrations/integration.error'
import { HAPPYWAN_CAPABILITIES } from '@integrations/video-gen/video-gen.port'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { sha256 } from '@utils/hash.util'
import type { VideoGenerationEntity } from '../entities/video-generation.entity'
import type { VideoRenderEntity } from '../entities/video-render.entity'
import { CLIP_COMPOSER } from '../compose/clip-composer'
import { MockClipComposer } from './clip-composer.fake'
import { VIDEO_RENDERER } from '../media/video-renderer'
import { VideoGenerationQueryService } from '../studio/video-generation-query.service'
import { VideoGenerationService } from '../studio/video-generation.service'
import { VideoProductionService } from '../studio/video-production.service'
import { VideoRenderJobService } from '../studio/video-render-job.service'
import { VideoScriptJobService } from '../studio/video-script-job.service'
import { VideoScriptReferencesService } from '../studio/video-script-references.service'
import { VideoStudioJobStateService } from '../studio/video-studio-job-state.service'
import { productionHash } from '../studio/production-review'
import { SCRIPT_JSON_SCHEMA } from '../studio/script-prompt'
import { VideoStudioJobService } from '../studio/video-studio-job.service'
import { VideoStudioProcessor } from '../studio/video-studio.processor'
import { VideoEvent, type VideoScriptSettledEvent } from '../video.events'
import { createDraftHistory, fakeConfig, InMemoryRepository, PNG_BYTES } from './video-studio.fakes'
import { PROFILE_ID, tradeOptions, tradeProfileSample } from './video-trade.fixtures'

const ENTRY_ID = '11111111-1111-4111-8111-111111111111'

const knowledgeHit = {
  entryId: ENTRY_ID,
  version: 2,
  title: '降噪耳机卖点',
  excerpt: '主动降噪\n续航 30 小时',
  score: 0.9,
  citation: {
    entryId: ENTRY_ID,
    version: 2,
    title: '降噪耳机卖点',
    sourceUrl: 'https://example.com/a',
  },
}

const PERSONA_ID = '22222222-2222-4222-8222-222222222222'
const TREND_ID = '33333333-3333-4333-8333-333333333333'
const TOPIC_ID = '44444444-4444-4444-8444-444444444444'

const intelHit = (entryId: string, title: string, content: string) => ({
  entryId,
  version: 1,
  title,
  content,
  placement: 'tiktok-feed',
  market: 'global',
  language: 'en',
  matchLevel: 'exact',
  topicId: TOPIC_ID,
  topicName: '耳机',
  citation: { entryId, version: 1, title, sourceUrl: null },
})
const personaHit = intelHit(PERSONA_ID, '耳机 · TikTok 画像', '通勤上班族')
const trendHit = intelHit(TREND_ID, '耳机 · 爆款规律', '前 2 秒展示降噪前后对比')

const generationRow = (
  overrides: Partial<VideoGenerationEntity>,
): Partial<VideoGenerationEntity> => ({
  status: VideoGenerationStatus.SCRIPTING,
  failedStage: null,
  error: null,
  inputText: '新品  耳机\n降噪',
  imageKey: null,
  imageContentType: null,
  durationSec: 10,
  aspectRatio: '9:16',
  placement: 'tiktok-feed',
  market: 'global',
  outputLanguage: 'en',
  topicId: null,
  title: null,
  imageDescription: null,
  script: null,
  shots: [],
  videoPrompt: null,
  negativePrompt: null,
  publishCopy: null,
  hashtags: [],
  creativeBasis: null,
  scriptEngine: null,
  renderEngine: null,
  renderId: 'old-render',
  attempt: 1,
  draftRevision: 0,
  citations: [],
  personaCitation: null,
  trendCitation: null,
  scriptReviewStatus: null,
  scriptReviewScorecard: null,
  scriptReviewError: null,
  scriptReviewAttempt: 0,
  scriptReviewUpdatedAt: null,
  ...overrides,
})

const rendering = (overrides: Partial<VideoGenerationEntity> = {}) => {
  const row = generationRow({
    status: VideoGenerationStatus.RENDERING,
    attempt: 2,
    title: '新品',
    script: '脚本',
    shots: [{ startSec: 0, endSec: 10, visual: 'v', caption: 'c' }],
    videoPrompt: 'prompt',
    renderId: null,
    productViewIds: { sheet: ENTRY_ID },
    productViewsConfirmedIds: { sheet: ENTRY_ID },
    ...overrides,
  })
  if (row.status === VideoGenerationStatus.RENDERING) {
    row.scriptReviewStatus = BotReviewStatus.COMPLETED
    row.scriptReviewScorecard = {
      productionHash: productionHash(row as VideoGenerationEntity, { references: [] }),
    } as VideoGenerationEntity['scriptReviewScorecard']
  }
  return row
}

const job = (
  name: string,
  data: {
    generationId: string
    attempt: number
    revisionNote?: string
    revision?: VideoRevisionRequest
    operation?: 'clips' | 'compose'
    approvedNewShotIndices?: number[]
    parallelism?: number
    autoEdit?: VideoFinish
    skipReview?: boolean
  },
) =>
  ({
    name,
    id: `${data.generationId}-${name}-${data.attempt}`,
    data: { ...data, workspaceId: PROFILE_ID },
  }) as never

describe('VideoStudioProcessor', () => {
  let feedback: jest.Mock
  let generations: InMemoryRepository<VideoGenerationEntity>
  let renders: InMemoryRepository<VideoRenderEntity>
  let agent: MockAgentAdapter
  let composer: MockClipComposer
  let clipJobs: { generate: jest.Mock; loadForEdit: jest.Mock }
  let storage: MockStorageAdapter
  let knowledgeSearch: {
    search: jest.Mock
    findPlacementPersona: jest.Mock
    findTrendSummary: jest.Mock
  }
  let processor: VideoStudioProcessor
  let events: EventEmitter2
  let settled: VideoScriptSettledEvent[]
  let productViews: {
    startInitialQuietly: jest.Mock
    confirmedSheet: jest.Mock
  }
  let referenceImages: { loadForRender: jest.Mock }
  let enterpriseProfiles: { resolveContentOrNull: jest.Mock }
  let assets: { pickAudio: jest.Mock; recordUse: jest.Mock }
  const characters = {
    loadBriefs: jest.fn(async () => []),
    bindQuietly: jest.fn(async () => undefined),
  }
  const scriptReferenceImages = {
    getSet: jest.fn(async () => ({ firstFrame: null, references: [] as { name?: string }[] })),
  }

  const createProcessor = (topK: number): VideoStudioProcessor => {
    const state = new VideoStudioJobStateService(generations as never, events)
    const jobService = new VideoStudioJobService(
      new VideoScriptJobService(
        generations as never,
        agent,
        storage,
        fakeConfig({}),
        new VideoScriptReferencesService(
          fakeConfig({ VIDEO_SCRIPT_KNOWLEDGE_TOP_K: topK }),
          knowledgeSearch as never,
          enterpriseProfiles as never,
        ),
        events,
        productViews as never,
        state,
        characters as never,
        createDraftHistory(generations),
        scriptReferenceImages as never,
        { capabilities: HAPPYWAN_CAPABILITIES } as never,
        { feedback } as never,
      ),
      new VideoRenderJobService(
        generations as never,
        renders as never,
        composer,
        storage,
        clipJobs as never,
        productViews as never,
        referenceImages as never,
        state,
        assets as never,
        { feedback } as never,
      ),
    )
    return new VideoStudioProcessor(jobService)
  }

  beforeEach(async () => {
    feedback = jest.fn()
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    generations = new InMemoryRepository<VideoGenerationEntity>()
    renders = new InMemoryRepository<VideoRenderEntity>()
    agent = new MockAgentAdapter()
    composer = new MockClipComposer()
    clipJobs = {
      loadForEdit: jest.fn(),
      generate: jest.fn(async () => [
        { shotIndex: 0, clipId: 'clip-0', video: Buffer.from('clip-0'), hasAudio: false },
      ]),
    }
    storage = new MockStorageAdapter()
    assets = { pickAudio: jest.fn(), recordUse: jest.fn(async () => undefined) }
    settled = []
    productViews = {
      startInitialQuietly: jest.fn(async () => undefined),
      confirmedSheet: jest.fn(async () => ({
        key: 'sheet.png',
        sha256: sha256(PNG_BYTES),
        extension: 'png',
      })),
    }
    referenceImages = {
      loadForRender: jest.fn(async () => ({ firstFrame: undefined, references: [] })),
    }
    enterpriseProfiles = { resolveContentOrNull: jest.fn(async () => tradeProfileSample()) }
    await storage.put({ key: 'sheet.png', body: PNG_BYTES, contentType: 'image/png' })
    events = new EventEmitter2()
    events.on(VideoEvent.SCRIPT_SETTLED, (event: VideoScriptSettledEvent) => settled.push(event))
    knowledgeSearch = {
      search: jest.fn(async () => [knowledgeHit]),
      findPlacementPersona: jest.fn(async () => null),
      findTrendSummary: jest.fn(async () => null),
    }
    processor = createProcessor(3)
  })

  afterEach(() => jest.restoreAllMocks())

  describe('脚本', () => {
    it('120 秒先规划再展开六章，全部按绝对秒数保存', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({ durationSec: 120 }))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))
      const saved = generations.rows.get(row.id)!
      expect(draft).toHaveBeenCalledTimes(7)
      const key = `${row.id}-${JobName.STUDIO_SCRIPT}-1`
      expect(draft.mock.calls[1]![0].trace).toMatchObject({ subjectId: row.id, parentKey: key })
      expect(feedback).toHaveBeenCalledTimes(1)
      expect(feedback).toHaveBeenCalledWith(
        { operation: 'draftVideoScript', key },
        expect.objectContaining({
          kind: AgentFeedbackKind.OUTPUT,
          revision: 1,
          metrics: expect.objectContaining({ shots: 24 }),
        }),
      )
      expect(saved.shots).toHaveLength(24)
      expect(saved.shots.filter(s => s.startNewGroup).map(s => s.startSec)).toEqual([
        20, 40, 60, 80, 100,
      ])
      expect(saved.shots.at(-1)?.endSec).toBe(120)
    })
    it('长片章节缺镜时阻止不完整脚本入库', async () => {
      const row = generations.seed(generationRow({ durationSec: 120 }))
      const original = agent.draftVideoScript.bind(agent)
      jest
        .spyOn(agent, 'draftVideoScript')
        .mockImplementationOnce(original)
        .mockResolvedValueOnce({
          draft: { shots: [{ startSec: 1, endSec: 20, caption: '', visual: 'v' }] },
          durationMs: 0,
          engine: 'mock',
        })
      await expect(
        processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 })),
      ).rejects.toThrow('第1章')
      expect(row.status).toBe(VideoGenerationStatus.FAILED)
      expect(row.shots).toHaveLength(0)
      expect(feedback).not.toHaveBeenCalled()
    })

    it('脚本实际写入后按数据库返回版本归因，引用只附条目编号和版本，自动绑定不改写归因', async () => {
      const row = generations.seed(generationRow({ draftRevision: 4 }))
      knowledgeSearch.findPlacementPersona.mockResolvedValueOnce(personaHit)
      knowledgeSearch.findTrendSummary.mockResolvedValueOnce(trendHit)
      const draft = jest.spyOn(agent, 'draftVideoScript')
      characters.bindQuietly.mockImplementationOnce(async () => {
        row.draftRevision += 1
      })
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))
      expect(row.draftRevision).toBe(6)
      const call = draft.mock.calls[0]![0]
      expect(call.trace).toEqual({
        subjectId: row.id,
        revision: 4,
        references: [
          { entryId: ENTRY_ID, version: 2 },
          { entryId: PERSONA_ID, version: 1 },
          { entryId: TREND_ID, version: 1 },
        ],
      })
      expect(feedback).toHaveBeenCalledWith(
        { operation: 'draftVideoScript', key: call.idempotencyKey },
        expect.objectContaining({
          kind: AgentFeedbackKind.OUTPUT,
          revision: 5,
          metrics: expect.objectContaining({ citations: 3 }),
        }),
      )
    })

    it('调用成功但旧轮次未能回写时不记录产出', async () => {
      const row = generations.seed(generationRow({}))
      const original = agent.draftVideoScript.bind(agent)
      jest.spyOn(agent, 'draftVideoScript').mockImplementationOnce(async input => {
        row.attempt += 1
        return original(input)
      })
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))
      expect(feedback).not.toHaveBeenCalled()
    })

    it('调用 Agent 写脚本，规整后写回并清空旧成片', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({}))
      const data = { generationId: row.id, attempt: 1 }

      await expect(processor.process(job(JobName.STUDIO_SCRIPT, data))).resolves.toEqual({
        generationId: row.id,
        skipped: false,
      })

      expect(draft).toHaveBeenCalledWith(
        expect.objectContaining({
          idempotencyKey: `${row.id}-${JobName.STUDIO_SCRIPT}-1`,
          outputSchema: SCRIPT_JSON_SCHEMA,
          timeoutMs: 1234,
          image: undefined,
        }),
      )
      const saved = generations.rows.get(row.id)
      expect(saved).toMatchObject({
        status: VideoGenerationStatus.SCRIPTED,
        scriptEngine: 'mock',
        renderId: null,
        error: null,
        draftRevision: 1,
      })
      expect(saved?.title).toMatch(/^模拟脚本 /)
      expect(saved?.script).toContain('第 3 镜')
      expect(saved?.script).not.toContain('2–3 秒')
      expect(saved?.shots.at(0)?.startSec).toBe(0)
      expect(saved?.shots.at(-1)?.endSec).toBe(10)
    })

    it('按任务当前的生成方式与首帧设置写脚本，并记录写脚本采用的设置', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      scriptReferenceImages.getSet.mockResolvedValueOnce({
        firstFrame: { id: 'frame' },
        references: [{ name: ' 工厂 ' }, {}],
      } as never)
      const row = generations.seed(
        generationRow({
          clipSplitMode: 'per_shot',
          clipGuideMode: 'first_frame',
          clipModel: 'happywan-prime',
          clipAudio: true,
        }),
      )
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))
      const prompt = draft.mock.calls[0]?.[0].prompt
      expect(prompt).toContain('每个分镜单独生成一个片段')
      expect(prompt).toContain('首帧起拍，第 1 段')
      expect(prompt).toContain('首帧图已上传')
      expect(prompt).toContain('本任务已有参考图：工厂。')
      expect(generations.rows.get(row.id)?.scriptSettings).toEqual({
        clipAudio: true,
        captionsEnabled: true,
        clipSplitMode: 'per_shot',
        clipGuideMode: 'first_frame',
        clipModel: 'happywan-prime',
        hasFirstFrame: true,
      })
    })
    it('关闭字幕的任务在脚本提示词中要求画面自明、字幕只作参考', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({ captionsEnabled: false }))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))
      expect(draft.mock.calls[0]?.[0].prompt).toContain('成片不烧录字幕')
      const other = generations.seed(generationRow({}))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: other.id, attempt: 1 }))
      expect(draft.mock.calls[1]?.[0].prompt).not.toContain('成片不烧录字幕')
    })

    it('写脚本前分类型检索知识库并去重，把命中资料编号注入提示词，写回引用并发布脚本落定事件', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({}))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))

      expect(knowledgeSearch.search).toHaveBeenCalledWith({
        query: expect.stringContaining('新品  耳机'),
        profileId: PROFILE_ID,
        topK: 3,
        kinds: ['source', 'work'],
      })
      expect(knowledgeSearch.search).toHaveBeenCalledWith({
        query: expect.stringContaining('新品  耳机'),
        profileId: PROFILE_ID,
        topK: 2,
        kinds: ['analysis'],
      })
      const prompt = draft.mock.calls[0]?.[0].prompt ?? ''
      expect(prompt).toContain('<知识库资料>')
      expect(prompt).toContain('[K1] 降噪耳机卖点（https://example.com/a）：主动降噪 续航 30 小时')
      expect(prompt).toContain('与素材冲突时以素材为准')
      expect(generations.rows.get(row.id)).toMatchObject({
        citations: [knowledgeHit.citation],
        personaCitation: null,
        trendCitation: null,
        creativeBasis: expect.objectContaining({ refs: ['K1'] }),
        scriptReviewStatus: null,
      })
      expect(settled).toEqual([{ generationId: row.id, error: null }])
    })

    it('选用角色卡时注入角色设定，脚本回写后再绑定角色参考图', async () => {
      const lin = {
        id: '66666666-6666-4666-8666-666666666666',
        name: '小林',
        appearance: '短发',
        wardrobe: '',
        personality: '',
        speakingTone: '',
        image: null,
      }
      characters.loadBriefs.mockClear().mockResolvedValueOnce([lin] as never)
      characters.bindQuietly.mockClear()
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({}))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))
      expect(draft.mock.calls[0]?.[0].prompt).toContain('- 名称：小林\n  外观：短发')
      expect(characters.bindQuietly).toHaveBeenCalledWith(row.id, 1, [lin])
      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.SCRIPTED)
    })

    it('指定企业画像时只检索该企业的知识', async () => {
      const profileId = PROFILE_ID
      const row = generations.seed(generationRow({ enterpriseProfileId: profileId }))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))
      expect(knowledgeSearch.search).toHaveBeenCalledWith(
        expect.objectContaining({ kinds: ['source', 'work'], profileId }),
      )
      expect(knowledgeSearch.search).toHaveBeenCalledWith(
        expect.objectContaining({ kinds: ['analysis'], profileId }),
      )
      expect(knowledgeSearch.findPlacementPersona).toHaveBeenCalledWith(
        expect.objectContaining({ profileId }),
      )
      expect(knowledgeSearch.findTrendSummary).toHaveBeenCalledWith(
        expect.objectContaining({ profileId }),
      )
    })

    it('按投放版位、市场、输出语言与行业取画像和爆款规律，注入 [P1]/[T1] 并写回引用、发布文案与 Hashtag', async () => {
      knowledgeSearch.findPlacementPersona.mockResolvedValue(personaHit)
      knowledgeSearch.findTrendSummary.mockResolvedValue(trendHit)
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(
        generationRow({ topicId: TOPIC_ID, placement: 'instagram-reels' }),
      )
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))

      const query = {
        placements: ['instagram-reels', 'instagram-post'],
        market: 'global',
        language: 'en',
        topicId: TOPIC_ID,
        profileId: PROFILE_ID,
      }
      expect(knowledgeSearch.findPlacementPersona).toHaveBeenCalledWith(query)
      expect(knowledgeSearch.findTrendSummary).toHaveBeenCalledWith(query)
      const prompt = draft.mock.calls[0]?.[0].prompt ?? ''
      expect(prompt).toContain('[P1] 耳机 · TikTok 画像（行业：耳机；')
      expect(prompt).toContain('[T1] 耳机 · 爆款规律（行业：耳机；')
      const saved = generations.rows.get(row.id)
      expect(saved).toMatchObject({
        personaCitation: personaHit.citation,
        trendCitation: trendHit.citation,
        creativeBasis: { hookPattern: '痛点提问', refs: ['P1', 'T1', 'K1'] },
      })
      expect(saved?.publishCopy).toMatch(/^模拟发布文案/)
      expect(saved?.hashtags[0]).toBe('#mock')
    })

    it('画像或爆款规律读取失败时照常写脚本，对应引用为空', async () => {
      knowledgeSearch.findPlacementPersona.mockRejectedValue(new Error('db down'))
      knowledgeSearch.findTrendSummary.mockResolvedValue(trendHit)
      const row = generations.seed(generationRow({ personaCitation: personaHit.citation }))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.SCRIPTED,
        personaCitation: null,
        trendCitation: trendHit.citation,
      })
    })

    it('知识库检索失败时照常写脚本，引用为空', async () => {
      jest.spyOn(Logger.prototype, 'warn').mockImplementation()
      knowledgeSearch.search.mockRejectedValue(new Error('embedding down'))
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({ citations: [knowledgeHit.citation] }))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))

      expect(draft.mock.calls[0]?.[0].prompt).not.toContain('<知识库资料>\n')
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.SCRIPTED,
        citations: [],
      })
    })

    it('TOP_K 为 0 或只有参考图片没有文案时不检索知识库', async () => {
      const disabled = createProcessor(0)
      const first = generations.seed(generationRow({}))
      await disabled.process(job(JobName.STUDIO_SCRIPT, { generationId: first.id, attempt: 1 }))

      await storage.put({ key: 'img.png', body: PNG_BYTES, contentType: 'image/png' })
      const imageOnly = generations.seed(generationRow({ inputText: null, imageKey: 'img.png' }))
      await processor.process(
        job(JobName.STUDIO_SCRIPT, { generationId: imageOnly.id, attempt: 1 }),
      )
      expect(knowledgeSearch.search).not.toHaveBeenCalled()
    })

    it('外贸预设任务未指定画像时取工作空间画像，与外贸预设一起注入提示词', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const trade = tradeOptions({ presetId: VideoTradePresetId.QUALITY_INSPECTION })
      const row = generations.seed(
        generationRow({ tradeOptions: trade, enterpriseProfileId: null }),
      )
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))

      expect(enterpriseProfiles.resolveContentOrNull).toHaveBeenCalledWith(PROFILE_ID)
      const prompt = draft.mock.calls[0]?.[0].prompt ?? ''
      expect(prompt).toContain('<企业画像>')
      expect(prompt).toContain('企业：DQSV（工业阀门制造）')
      expect(prompt).toContain('<外贸预设>')
      expect(prompt).toContain('【需实拍素材】')
      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.SCRIPTED)
    })

    it('外贸预设任务指定了画像时按指定 id 解析；画像读取出错时照常写脚本', async () => {
      const trade = tradeOptions({ presetId: VideoTradePresetId.PRODUCT_OVERVIEW })
      const row = generations.seed(
        generationRow({ tradeOptions: trade, enterpriseProfileId: PROFILE_ID }),
      )
      enterpriseProfiles.resolveContentOrNull.mockRejectedValueOnce(new Error('db down'))
      const draft = jest.spyOn(agent, 'draftVideoScript')
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 }))
      expect(enterpriseProfiles.resolveContentOrNull).toHaveBeenCalledWith(PROFILE_ID)
      expect(draft.mock.calls[0]?.[0].prompt).not.toContain('<企业画像>\n')
      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.SCRIPTED)
    })

    it('自由创作未指定画像时继承工作空间，指定画像时沿用当前企业', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const free = generations.seed(generationRow({}))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: free.id, attempt: 1 }))
      expect(enterpriseProfiles.resolveContentOrNull).toHaveBeenCalledWith(PROFILE_ID)
      expect(draft.mock.calls[0]?.[0].prompt).toContain('<企业画像>\n')
      expect(draft.mock.calls[0]?.[0].prompt).not.toContain('<外贸预设>')

      const linked = generations.seed(generationRow({ enterpriseProfileId: PROFILE_ID }))
      await processor.process(job(JobName.STUDIO_SCRIPT, { generationId: linked.id, attempt: 1 }))
      expect(enterpriseProfiles.resolveContentOrNull).toHaveBeenCalledWith(PROFILE_ID)
      expect(draft.mock.calls[1]?.[0].prompt).toContain('<企业画像>\n')
    })
    it('有参考图片时把图片交给 Agent，带修改意见时附上一版脚本', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      await storage.put({ key: 'img.png', body: PNG_BYTES, contentType: 'image/png' })
      const row = generations.seed(generationRow({ imageKey: 'img.png', script: '旧脚本' }))

      await processor.process(
        job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1, revisionNote: '更快' }),
      )

      const call = draft.mock.calls[0]?.[0]
      expect(call?.image).toEqual({ bytes: PNG_BYTES, extension: 'png' })
      expect(call?.prompt).toContain('已附上一张产品原图')
      expect(call?.prompt).toContain('旧脚本')
      expect(call?.prompt).toContain('更快')
    })

    it('attempt 或状态与任务数据不一致时跳过过期任务', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const row = generations.seed(generationRow({ attempt: 2 }))
      await expect(
        processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 })),
      ).resolves.toEqual({ generationId: row.id, skipped: true })
      expect(draft).not.toHaveBeenCalled()
      expect(settled).toEqual([])
      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.SCRIPTING)
    })

    it('Agent 失败时标记 failed/script 并抛出错误', async () => {
      jest.spyOn(agent, 'draftVideoScript').mockRejectedValue(new Error('agent timeout'))
      const row = generations.seed(generationRow({}))
      await expect(
        processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 })),
      ).rejects.toThrow('agent timeout')
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.FAILED,
        failedStage: 'script',
        error: 'agent timeout',
      })
      expect(settled).toEqual([{ generationId: row.id, error: 'agent timeout' }])
    })

    it('Agent 返回不可用的草稿时同样标记失败；不可重试的外部错误转为 UnrecoverableError', async () => {
      const draft = jest.spyOn(agent, 'draftVideoScript')
      draft.mockResolvedValueOnce({ draft: { title: 't' }, engine: 'mock', durationMs: 0 })
      const row = generations.seed(generationRow({}))
      await expect(
        processor.process(job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 1 })),
      ).rejects.toThrow('脚本结果缺少 script')
      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.FAILED)

      draft.mockRejectedValueOnce(new IntegrationError('agent', 'bad request', false))
      const other = generations.seed(generationRow({}))
      await expect(
        processor.process(job(JobName.STUDIO_SCRIPT, { generationId: other.id, attempt: 1 })),
      ).rejects.toBeInstanceOf(UnrecoverableError)
    })
  })

  describe('按审核建议定向优化', () => {
    const original = [
      { startSec: 0, endSec: 4, visual: '产品全貌', caption: '开场' },
      { startSec: 4, endSec: 10, visual: '快速环绕', caption: '现有字幕' },
    ]
    const reviewedAt = '2026-12-12T17:02:11.023Z'
    const selected = (target: VideoRevisionRequest['target']): VideoRevisionRequest => ({
      target,
      shotNumbers: [2],
      revisionNote: '只改第二镜',
      reviewedAt,
      attempt: 1,
    })
    function setup(): VideoGenerationEntity {
      return generations.seed(
        generationRow({
          attempt: 2,
          title: '测试',
          script: '保留剧本',
          shots: original,
          videoPrompt: 'Original prompt',
          publishCopy: '原文案',
          edit: {
            clipIds: [ENTRY_ID],
            captionsEnabled: true,
            keepAudio: true,
            captions: [{ startSec: 2, endSec: 8, caption: '人工校正字幕' }],
          },
          scriptReviewStatus: BotReviewStatus.COMPLETED,
          scriptReviewScorecard: {
            subject: 'video-script',
            score: 68,
            verdict: 'revise',
            summary: '补充细节',
            dimensions: [{ key: 'camera', label: '运镜', score: 6, comment: '速度太快' }],
            issues: [{ type: '运镜', severity: 'medium', description: '减速', ref: 'S2' }],
            reviewer: { id: 'bot', label: 'bot' },
            reviewedAt,
            productionHash: 'old',
          },
        }),
      )
    }

    it('批量改稿保留原始编号和范围外内容，全部完成后一次提交', async () => {
      const row = setup()
      row.durationSec = 120
      row.shots = Array.from({ length: 24 }, (_, i) => ({
        startSec: i * 5,
        endSec: i * 5 + 5,
        visual: '画面',
        caption: '旧字幕',
      }))
      const draft = jest.spyOn(agent, 'draftVideoScript')
      const revision = {
        ...selected('script'),
        shotNumbers: Array.from({ length: 12 }, (_, i) => i + 3),
      }
      await processor.process(
        job(JobName.STUDIO_SCRIPT, { generationId: row.id, attempt: 2, revision }),
      )
      expect(draft).toHaveBeenCalledTimes(2)
      expect(feedback).toHaveBeenCalledTimes(2)
      for (const [call] of draft.mock.calls) {
        expect(feedback).toHaveBeenCalledWith(
          { operation: 'draftVideoScript', key: call.idempotencyKey },
          expect.objectContaining({
            kind: AgentFeedbackKind.OUTPUT,
            revision: row.draftRevision,
            metrics: expect.objectContaining({ batchCount: 2 }),
          }),
        )
      }
      expect(row.shots[0]?.caption).toBe('旧字幕')
      expect(row.shots[2]?.caption).toContain('S3')
      expect(row.shots[13]?.caption).toContain('S14')
      expect(row.shots[14]?.caption).toBe('旧字幕')
    })

    it.each(['script', 'camera'] as const)(
      '只执行一次 %s 优化，保留成片、剪辑和建议，不触发其他任务',
      async target => {
        const row = setup()
        const draft = jest.spyOn(agent, 'draftVideoScript')
        const data = { generationId: row.id, attempt: 2, revision: selected(target) }
        await processor.process(job(JobName.STUDIO_SCRIPT, data))
        await expect(processor.process(job(JobName.STUDIO_SCRIPT, data))).resolves.toMatchObject({
          skipped: true,
        })
        expect(draft).toHaveBeenCalledTimes(1)
        expect(row.shots[0]).toEqual(original[0])
        const shot = row.shots[1]!
        const changed = target === 'script' ? 'caption' : 'visual'
        expect(shot[changed]).not.toBe(original[1]![changed])
        expect(shot).toEqual({ ...original[1], [changed]: shot[changed] })
        expect(row).toMatchObject({
          status: 'scripted',
          renderId: 'old-render',
          edit: { captions: [{ caption: '人工校正字幕' }] },
          scriptReviewScorecard: { revisedTarget: target, reviewedAt, issues: [{ ref: 'S2' }] },
        })
        expect(row.scriptReviewScorecard).not.toHaveProperty('productionHash')
        expect(productViews.startInitialQuietly).not.toHaveBeenCalled()
        expect(clipJobs.generate).not.toHaveBeenCalled()
        expect(knowledgeSearch.search).not.toHaveBeenCalled()
        expect(settled).toEqual([])
        expect(renders.rows.size).toBe(0)
      },
    )

    it('优化结果跨范围时保留原稿和原建议，不自动降级为整稿重写', async () => {
      const row = setup()
      jest.spyOn(agent, 'draftVideoScript').mockResolvedValueOnce({
        draft: { script: '不应覆盖', visuals: { S1: '未选镜头' } },
        engine: 'mock',
        durationMs: 0,
      })
      const data = { generationId: row.id, attempt: 2, revision: selected('camera') }
      await expect(processor.process(job(JobName.STUDIO_SCRIPT, data))).rejects.toThrow('保留原稿')
      expect(row).toMatchObject({
        status: 'failed',
        script: '保留剧本',
        shots: original,
        renderId: 'old-render',
        scriptReviewScorecard: { productionHash: 'old', reviewedAt },
      })
      expect(clipJobs.generate).not.toHaveBeenCalled()
      expect(settled).toEqual([])
    })

    it('剧本定向优化同步更新剪辑轨中未手改的分镜字幕，同时保留手改过的独立字幕', async () => {
      const row = setup()
      row.edit = {
        clipIds: [ENTRY_ID],
        captionsEnabled: true,
        keepAudio: true,
        captions: [
          { startSec: 0, endSec: 4, caption: '手工调整第一句' },
          { startSec: 4, endSec: 10, caption: '现有字幕' },
        ],
      }
      await processor.process(
        job(JobName.STUDIO_SCRIPT, {
          generationId: row.id,
          attempt: 2,
          revision: selected('script'),
        }),
      )
      expect(row.edit.captions[0]?.caption).toBe('手工调整第一句')
      expect(row.edit.captions[1]?.caption).toBe(row.shots[1]?.caption)
      expect(row.edit.captions[1]?.caption).not.toBe('现有字幕')
    })
  })

  describe('渲染', () => {
    it('审核后在排队期间更换参考图，worker 在付费执行之前再次拦截', async () => {
      const row = generations.seed(rendering())
      referenceImages.loadForRender.mockResolvedValueOnce({
        references: [{ key: 'replacement.png', extension: 'png', sha256: sha256(PNG_BYTES) }],
      })
      await expect(
        processor.process(
          job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2, operation: 'clips' }),
        ),
      ).rejects.toThrow('生成前审核已过期')
      expect(clipJobs.generate).not.toHaveBeenCalled()
      expect(row).toMatchObject({ status: VideoGenerationStatus.FAILED, failedStage: 'video' })
      expect(renders.rows.size).toBe(0)
    })

    it('用户确认跳过审核的任务，worker 不再复核审核版本', async () => {
      const row = generations.seed(rendering())
      referenceImages.loadForRender.mockResolvedValueOnce({
        references: [{ key: 'replacement.png', extension: 'png', sha256: sha256(PNG_BYTES) }],
      })
      clipJobs.generate.mockResolvedValueOnce([
        { shotIndex: 0, clipId: 'clip-1', video: Buffer.from('clip'), hasAudio: false },
      ])
      await processor.process(
        job(JobName.STUDIO_RENDER, {
          generationId: row.id,
          attempt: 2,
          operation: 'clips',
          skipReview: true,
        }),
      )
      expect(clipJobs.generate).toHaveBeenCalled()
    })

    it('自动包装失败保留合成快照，重试只读本地素材', async () => {
      const row = generations.seed(rendering({ clipAudio: true, captionsEnabled: true }))
      const clips = [{ shotIndex: 0, clipId: 'clip-1', video: Buffer.from('clip'), hasAudio: true }]
      clipJobs.generate.mockResolvedValueOnce(clips)
      const compose = jest.spyOn(composer, 'compose').mockRejectedValueOnce(new Error('配音失败'))
      const autoEdit = { music: true, titleCard: true }
      await expect(
        processor.process(
          job(JobName.STUDIO_RENDER, {
            generationId: row.id,
            attempt: 2,
            operation: 'clips',
            parallelism: 2,
            approvedNewShotIndices: [0],
            autoEdit,
          }),
        ),
      ).rejects.toThrow('配音失败')
      expect(feedback).not.toHaveBeenCalled()
      expect(clipJobs.generate).toHaveBeenCalledWith(expect.anything(), expect.anything(), [0], 2)
      expect(row).toMatchObject({
        failedStage: 'compose',
        status: VideoGenerationStatus.FAILED,
        edit: { clipIds: ['clip-1'], captionPosition: 'bottom', finish: autoEdit },
      })
      clipJobs.loadForEdit.mockResolvedValueOnce(clips)
      row.status = VideoGenerationStatus.COMPOSING
      row.attempt++
      await processor.process(
        job(JobName.STUDIO_RENDER, {
          generationId: row.id,
          attempt: row.attempt,
          operation: 'compose',
        }),
      )
      expect(compose).toHaveBeenLastCalledWith(
        expect.objectContaining({ finish: autoEdit, captionPosition: 'bottom' }),
      )
      expect(row.status).toBe(VideoGenerationStatus.RENDERED)
      expect(clipJobs.generate).toHaveBeenCalledTimes(1)
      expect(feedback).toHaveBeenCalledTimes(1)
    })
    it('自动合成取用素材库配乐并记一次使用，配乐不可用时改用自动生成的配乐', async () => {
      const musicAssetId = '33333333-3333-4333-8333-333333333333'
      await storage.put({
        key: 'assets/ws/song.mp3',
        body: Buffer.from('ID3'),
        contentType: 'audio/mpeg',
      })
      assets.pickAudio.mockResolvedValueOnce({
        id: musicAssetId,
        name: '轻快钢琴',
        storageKey: 'assets/ws/song.mp3',
        contentType: 'audio/mpeg',
        extension: 'mp3',
        durationSec: 30,
        licenseNote: '自有版权',
      })
      const clips = [{ shotIndex: 0, clipId: 'clip-1', video: Buffer.from('clip'), hasAudio: true }]
      const autoEdit = { music: true, musicAssetId }
      const compose = jest.spyOn(composer, 'compose')
      const first = generations.seed(rendering({ clipAudio: true, captionsEnabled: true }))
      clipJobs.generate.mockResolvedValueOnce(clips)
      await processor.process(
        job(JobName.STUDIO_RENDER, {
          generationId: first.id,
          attempt: 2,
          operation: 'clips',
          approvedNewShotIndices: [0],
          autoEdit,
        }),
      )
      expect(assets.pickAudio).toHaveBeenCalledWith(musicAssetId)
      expect(assets.recordUse).toHaveBeenCalledWith(musicAssetId)
      const input = compose.mock.lastCall?.[0]
      expect(input?.musicTrack).toMatchObject({ assetId: musicAssetId, extension: 'mp3' })
      expect((await input?.musicTrack?.open())?.read()).toEqual(Buffer.from('ID3'))

      assets.pickAudio.mockRejectedValueOnce(BusinessException.invalidState('素材已归档'))
      const second = generations.seed({
        ...rendering({ clipAudio: true, captionsEnabled: true }),
        id: '44444444-4444-4444-8444-444444444444',
      })
      clipJobs.generate.mockResolvedValueOnce(clips)
      await processor.process(
        job(JobName.STUDIO_RENDER, {
          generationId: second.id,
          attempt: 2,
          operation: 'clips',
          approvedNewShotIndices: [0],
          autoEdit,
        }),
      )
      expect(compose.mock.lastCall?.[0]).toMatchObject({ finish: autoEdit })
      expect(compose.mock.lastCall?.[0].musicTrack).toBeUndefined()
      expect(second.status).toBe(VideoGenerationStatus.RENDERED)
      expect(Logger.prototype.warn).toHaveBeenCalledWith(
        expect.objectContaining({ generationId: second.id, assetId: musicAssetId }),
      )
    })
    it('镜头生成完成后保存待剪辑快照，不执行合成', async () => {
      const row = generations.seed(rendering({ clipAudio: true, captionsEnabled: true }))
      const compose = jest.spyOn(composer, 'compose')
      clipJobs.generate.mockResolvedValueOnce([
        { shotIndex: 0, clipId: 'clip-1', video: Buffer.from('clip'), hasAudio: true },
      ])
      await processor.process(
        job(JobName.STUDIO_RENDER, {
          generationId: row.id,
          attempt: 2,
          operation: 'clips',
          approvedNewShotIndices: [0],
        }),
      )
      expect(clipJobs.generate).toHaveBeenCalledWith(expect.anything(), expect.anything(), [0])
      expect(compose).not.toHaveBeenCalled()
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.CLIPS_READY,
        edit: {
          clipIds: ['clip-1'],
          keepAudio: true,
          captions: [{ startSec: 0, endSec: 10, caption: 'c' }],
        },
      })
      expect(renders.rows.size).toBe(0)
    })
    it('合并组只选一个版本，合成失败后按原分镜字幕和原声重试，不重新生成', async () => {
      const shots = [
        { startSec: 0, endSec: 4, visual: '开箱', caption: '第一句' },
        { startSec: 4, endSec: 10, visual: '上手', caption: '第二句' },
      ]
      const row = generations.seed(
        rendering({ shots, clipSplitMode: VideoClipSplitMode.SMART, clipAudio: true }),
      )
      const clips = [
        {
          shotIndex: 0,
          shotEndIndex: 1,
          clipId: 'combined',
          video: Buffer.from('both'),
          hasAudio: true,
        },
      ]
      clipJobs.generate.mockResolvedValueOnce(clips)
      const run = (operation: 'clips' | 'compose') =>
        processor.process(
          job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: row.attempt, operation }),
        )
      await run('clips')
      const captions = shots.map(({ startSec, endSec, caption }) => ({ startSec, endSec, caption }))
      expect(row.edit).toEqual({
        clipIds: ['combined'],
        keepAudio: true,
        captionsEnabled: true,
        captions,
      })
      const compose = jest.spyOn(composer, 'compose').mockRejectedValueOnce(new Error('临时失败'))
      clipJobs.loadForEdit.mockResolvedValue(clips)
      row.attempt++
      row.status = VideoGenerationStatus.COMPOSING
      await expect(run('compose')).rejects.toThrow('临时失败')
      expect(row.edit?.clipIds).toEqual(['combined'])
      row.attempt++
      row.status = VideoGenerationStatus.COMPOSING
      await run('compose')
      expect(compose).toHaveBeenLastCalledWith(
        expect.objectContaining({ clips, shots, captions, audio: true }),
      )
      expect(clipJobs.loadForEdit).toHaveBeenCalledTimes(2)
      expect(clipJobs.generate).toHaveBeenCalledTimes(1)
      expect(row.status).toBe(VideoGenerationStatus.RENDERED)
    })
    it('旧版渲染返回相同起点的单镜素材时拒绝将它当作合并镜头', async () => {
      const row = generations.seed(
        rendering({
          clipSplitMode: VideoClipSplitMode.SMART,
          shots: [
            { startSec: 0, endSec: 5, visual: '第一镜', caption: '' },
            { startSec: 5, endSec: 10, visual: '第二镜', caption: '' },
          ],
        }),
      )
      const compose = jest.spyOn(composer, 'compose')
      await expect(
        processor.process(
          job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: row.attempt }),
        ),
      ).rejects.toThrow('分镜范围不符')
      expect(compose).not.toHaveBeenCalled()
      expect(row.status).toBe(VideoGenerationStatus.FAILED)
    })
    it('重做同一时间轴的镜头时保留已编辑的字幕', async () => {
      const edit = {
        clipIds: ['old'],
        keepAudio: false,
        captionsEnabled: false,
        captions: [{ startSec: 1, endSec: 5, caption: '已编辑' }],
      }
      const row = generations.seed(rendering({ edit }))
      clipJobs.generate.mockResolvedValueOnce([
        { shotIndex: 0, clipId: 'new', video: Buffer.from('clip'), hasAudio: true },
      ])
      await processor.process(
        job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2, operation: 'clips' }),
      )
      expect(generations.rows.get(row.id)?.edit).toEqual({ ...edit, clipIds: ['new'] })
    })
    it('合成只加载指定版本，使用独立字幕，不调用镜头生成', async () => {
      const edit = {
        clipIds: ['clip-1'],
        keepAudio: false,
        captionsEnabled: true,
        captions: [{ startSec: 1, endSec: 2, caption: '独立字幕' }],
      }
      const row = generations.seed(
        rendering({ status: VideoGenerationStatus.COMPOSING, edit, clipAudio: true }),
      )
      const compose = jest.spyOn(composer, 'compose')
      clipJobs.loadForEdit.mockResolvedValueOnce([
        { shotIndex: 0, video: Buffer.from('clip'), hasAudio: true },
      ])
      await processor.process(
        job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2, operation: 'compose' }),
      )
      expect(clipJobs.generate).not.toHaveBeenCalled()
      expect(productViews.confirmedSheet).not.toHaveBeenCalled()
      expect(compose).toHaveBeenCalledWith(
        expect.objectContaining({ captions: edit.captions, audio: false, burnCaptions: true }),
      )
      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.RENDERED)
    })
    it('合成读取失败时保留剪辑记录且不触发生成', async () => {
      const edit = { clipIds: ['clip-1'], keepAudio: false, captionsEnabled: false, captions: [] }
      const row = generations.seed(rendering({ status: VideoGenerationStatus.COMPOSING, edit }))
      clipJobs.loadForEdit.mockRejectedValueOnce(new Error('缺少素材'))
      await expect(
        processor.process(
          job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2, operation: 'compose' }),
        ),
      ).rejects.toThrow('缺少素材')
      expect(clipJobs.generate).not.toHaveBeenCalled()
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.FAILED,
        edit,
      })
    })
    it('兼容旧任务先生成镜头再合成：按设定图与参考图生成素材，交给合成器，登记成片并写回', async () => {
      const compose = jest.spyOn(composer, 'compose')
      const row = generations.seed(
        rendering({
          renderId: 'old-render',
          edit: {
            clipIds: ['old-clip'],
            keepAudio: true,
            captionsEnabled: false,
            captions: [{ startSec: 1, endSec: 2, caption: '上次剪辑' }],
          },
        }),
      )

      const result = await processor.process(
        job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 }),
      )

      expect(clipJobs.generate).toHaveBeenCalledWith(
        expect.objectContaining({ id: row.id }),
        {
          sheet: expect.objectContaining({ key: 'sheet.png' }),
          references: [],
          firstFrame: undefined,
        },
        undefined,
      )
      expect(compose).toHaveBeenCalledWith({
        clips: [{ shotIndex: 0, clipId: 'clip-0', video: Buffer.from('clip-0'), hasAudio: false }],
        jobKey: `${row.id}-${JobName.STUDIO_RENDER}-2`,
        title: '新品',
        durationSec: 10,
        aspectRatio: '9:16',
        shots: [{ startSec: 0, endSec: 10, visual: 'v', caption: 'c' }],
        audio: false,
        burnCaptions: true,
      })
      const [saved] = [...renders.rows.values()]
      const key = `video-studio/renders/${row.id}/attempt-2.mp4`
      expect(saved).toMatchObject({
        source: VideoRenderSource.GENERATED,
        generationId: row.id,
        title: '新品',
        topic: '新品 耳机 降噪',
        storageKey: key,
        contentType: 'video/mp4',
        width: 720,
        height: 1280,
        renderEngine: 'mock',
      })
      const stored = await storage.get(key)
      expect(stored).not.toBeNull()
      expect(saved?.sha256).toBe(sha256(stored ?? Buffer.alloc(0)))
      expect(saved?.bytes).toBe(stored?.length)
      expect(result).toEqual({ generationId: row.id, skipped: false, renderId: saved?.id })
      expect(feedback).toHaveBeenCalledWith(
        { operation: 'draftVideoScript', subjectId: row.id, revision: row.draftRevision },
        expect.objectContaining({ kind: AgentFeedbackKind.COMPOSE, artifactId: saved?.id }),
      )
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.RENDERED,
        renderId: saved?.id,
        renderEngine: 'mock',
        edit: {
          clipIds: ['clip-0'],
          keepAudio: false,
          captionsEnabled: true,
          captions: [{ startSec: 0, endSec: 10, caption: 'c' }],
        },
      })
    })

    it('旧版合成失败保留上次成片与用户编辑记录', async () => {
      const edit = { clipIds: ['old'], keepAudio: true, captionsEnabled: false, captions: [] }
      const row = generations.seed(rendering({ renderId: 'old-render', edit }))
      jest.spyOn(composer, 'compose').mockRejectedValueOnce(new Error('合成失败'))
      await expect(
        processor.process(
          job(JobName.STUDIO_RENDER, {
            generationId: row.id,
            attempt: 2,
            approvedNewShotIndices: [],
          }),
        ),
      ).rejects.toThrow('合成失败')
      expect(clipJobs.generate).toHaveBeenCalledWith(expect.anything(), expect.anything(), [])
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.FAILED,
        renderId: 'old-render',
        edit,
      })
    })

    it('开启原生声音时合成保留素材原声', async () => {
      clipJobs.generate.mockResolvedValueOnce([
        { shotIndex: 0, clipId: 'clip-a', video: Buffer.from('clip-a'), hasAudio: true },
      ])
      const compose = jest.spyOn(composer, 'compose')
      const row = generations.seed(rendering({ clipAudio: true }))
      await processor.process(job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 }))
      expect(compose).toHaveBeenCalledWith(
        expect.objectContaining({
          audio: true,
          clips: [{ shotIndex: 0, clipId: 'clip-a', video: Buffer.from('clip-a'), hasAudio: true }],
        }),
      )
      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.RENDERED)
    })

    it('关闭字幕时合成不烧录字幕', async () => {
      const compose = jest.spyOn(composer, 'compose')
      const row = generations.seed(rendering({ captionsEnabled: false }))
      await processor.process(job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 }))
      expect(compose).toHaveBeenCalledWith(expect.objectContaining({ burnCaptions: false }))
      expect(generations.rows.get(row.id)?.status).toBe(VideoGenerationStatus.RENDERED)
    })

    const renderMockClip = (): ReturnType<typeof composer.compose> =>
      composer.compose({
        clips: [{ shotIndex: 0, video: Buffer.from('clip-0'), hasAudio: false }],
        jobKey: 'x',
        title: '新品',
        durationSec: 10,
        aspectRatio: '9:16',
        shots: [{ startSec: 0, endSec: 10, visual: 'v', caption: 'c' }],
        audio: false,
        burnCaptions: true,
      })

    it('同一生成任务已有相同内容的成片时复用，不重复写入存储', async () => {
      const row = generations.seed(rendering())
      const clip = await renderMockClip()
      const existing = renders.seed({
        source: VideoRenderSource.GENERATED,
        generationId: row.id,
        sha256: sha256(clip.video),
        storageKey: 'existing.mp4',
      })
      const put = jest.spyOn(storage, 'put')

      await processor.process(job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 }))

      expect(renders.rows.size).toBe(1)
      expect(put).not.toHaveBeenCalled()
      expect(generations.rows.get(row.id)?.renderId).toBe(existing.id)
    })

    it('其他生成任务或上传的成片内容相同时不复用，各自登记', async () => {
      const row = generations.seed(rendering())
      const clip = await renderMockClip()
      const digest = sha256(clip.video)
      const other = renders.seed({
        source: VideoRenderSource.GENERATED,
        generationId: '00000000-0000-4000-8000-000000000099',
        sha256: digest,
        storageKey: 'other.mp4',
      })
      const uploaded = renders.seed({
        source: VideoRenderSource.UPLOADED,
        generationId: null,
        sha256: digest,
        storageKey: 'uploaded.mp4',
      })

      await processor.process(job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 }))

      expect(renders.rows.size).toBe(3)
      const renderId = generations.rows.get(row.id)?.renderId
      expect(renderId).not.toBe(other.id)
      expect(renderId).not.toBe(uploaded.id)
      expect(renders.rows.get(renderId ?? '')).toMatchObject({
        generationId: row.id,
        sha256: digest,
      })
    })

    it('合成器失败时标记 failed/video 并抛出错误', async () => {
      jest.spyOn(composer, 'compose').mockRejectedValue(new Error('ffmpeg exited with 1'))
      const row = generations.seed(rendering())
      await expect(
        processor.process(job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 })),
      ).rejects.toThrow('ffmpeg exited with 1')
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.FAILED,
        failedStage: 'video',
        error: 'ffmpeg exited with 1',
      })
      expect(renders.rows.size).toBe(0)
      expect(settled).toEqual([])
    })

    it('镜头生成失败时不合成，标记 failed/video', async () => {
      clipJobs.generate.mockRejectedValueOnce(new Error('镜头生成未成功'))
      const compose = jest.spyOn(composer, 'compose')
      const row = generations.seed(rendering())
      await expect(
        processor.process(job(JobName.STUDIO_RENDER, { generationId: row.id, attempt: 2 })),
      ).rejects.toThrow('镜头生成未成功')
      expect(compose).not.toHaveBeenCalled()
      expect(generations.rows.get(row.id)).toMatchObject({
        status: VideoGenerationStatus.FAILED,
        failedStage: 'video',
      })
      expect(renders.rows.size).toBe(0)
    })
  })

  it('渲染执行服务与生成任务查询、生产服务注入镜头合成器，不再注入旧渲染器 VIDEO_RENDERER', () => {
    const tokensOf = (service: object): unknown[] =>
      ((Reflect.getMetadata('self:paramtypes', service) ?? []) as { param: unknown }[]).map(
        item => item.param,
      )
    for (const service of [
      VideoRenderJobService,
      VideoGenerationQueryService,
      VideoProductionService,
    ]) {
      expect(tokensOf(service)).toContain(CLIP_COMPOSER)
    }
    for (const service of [
      VideoRenderJobService,
      VideoGenerationQueryService,
      VideoProductionService,
      VideoScriptJobService,
      VideoStudioJobService,
      VideoGenerationService,
    ]) {
      expect(tokensOf(service)).not.toContain(VIDEO_RENDERER)
    }
  })

  it('未知任务名直接失败且不重试', async () => {
    await expect(
      processor.process(job('unknown', { generationId: 'g', attempt: 1 })),
    ).rejects.toBeInstanceOf(UnrecoverableError)
  })
})
