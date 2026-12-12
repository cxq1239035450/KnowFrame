/**
 * @file 视频分析服务测试
 * @description 验证上传校验（缺失、超限、非视频签名，基于 multer 临时文件）、流式写入的存储 key 与入库字段（来源与补充维度）、按链接创建（没有视频文件、来源区分链接与爆款内容、同一条爆款内容重复提交与并发插入都返回已有任务）、列表按来源与爆款内容 id 过滤、早期分析结果补齐运镜与补充维度、提交分析的条件推进与 jobId、投递失败时标记 failed、媒体定位只查元数据、分析执行中禁止重新分析而中断后允许，以及重新校验的前置条件。
 */
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { Logger } from '@nestjs/common'
import { QueryFailedError } from 'typeorm'
import {
  ALL_VIDEO_ANALYSIS_ASPECTS,
  BotReviewStatus,
  type CreateVideoAnalysisLinkRequest,
  type CreateVideoAnalysisRequest,
  ErrorCode,
  VIDEO_MAX_UPLOAD_BYTES,
  VideoAnalysisAspect,
  VideoAnalysisOrigin,
  type VideoAnalysisResult,
  VideoAnalysisStatus,
} from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { runInWorkspace } from '@common/workspace/workspace-context'
import { BusinessException } from '@exceptions/business.exception'
import { MockReviewerAdapter } from '@integrations/reviewer/adapters/mock.adapter'
import type { PutFileInput, PutObjectInput } from '@integrations/storage/storage.port'
import { sha256 } from '@utils/hash.util'
import { normalizeAnalysisResult } from '../analysis/analysis-normalize'
import { VideoAnalysisReviewService } from '../analysis/video-analysis-review.service'
import { VideoAnalysisService } from '../analysis/video-analysis.service'
import type { VideoAnalysisEntity } from '../entities/video-analysis.entity'
import {
  FakeQueue,
  fakeConfig,
  InMemoryRepository,
  MP4_BYTES,
  PNG_BYTES,
} from './video-studio.fakes'
import { analysisResultSample } from './video-analysis.fixtures'

const RESULT: VideoAnalysisResult = normalizeAnalysisResult(analysisResultSample(), 10)

const analysisRow = (
  overrides: Partial<VideoAnalysisEntity> = {},
): Partial<VideoAnalysisEntity> => ({
  title: '参考视频',
  sourceUrl: null,
  note: null,
  origin: VideoAnalysisOrigin.UPLOAD,
  socialVideoId: null,
  aspects: [],
  reference: null,
  frameTimes: [1, 5, 9],
  storageKey: 'video-analysis/x/source.mp4',
  contentType: 'video/mp4',
  bytes: MP4_BYTES.length,
  sha256: sha256(MP4_BYTES),
  durationSec: 10,
  width: 1080,
  height: 1920,
  status: VideoAnalysisStatus.ANALYZED,
  error: null,
  engine: 'mock',
  result: RESULT,
  attempt: 1,
  reviewStatus: null,
  reviewScorecard: null,
  reviewError: null,
  reviewAttempt: 0,
  reviewUpdatedAt: null,
  candidateId: null,
  ...overrides,
})

class FakeStorage {
  readonly objects = new Map<string, PutObjectInput>()
  put = jest.fn(async (input: PutObjectInput) => {
    this.objects.set(input.key, input)
    return { key: input.key }
  })
  putFile = jest.fn(async (input: PutFileInput) => {
    const body = await readFile(input.filePath)
    this.objects.set(input.key, { key: input.key, body, contentType: input.contentType })
    return { key: input.key }
  })
  get = jest.fn(async (key: string) => this.objects.get(key)?.body ?? null)
  stat = jest.fn(async (key: string) => {
    const object = this.objects.get(key)
    return object ? { size: object.body.length } : null
  })
}

const statusOf = (promise: Promise<unknown>): Promise<number> =>
  promise.then(
    () => 0,
    (error: unknown) => (error instanceof BusinessException ? error.getStatus() : -1),
  )

const form = (overrides: Partial<CreateVideoAnalysisRequest> = {}): CreateVideoAnalysisRequest => ({
  aspects: [...ALL_VIDEO_ANALYSIS_ASPECTS],
  ...overrides,
})

const link = (
  overrides: Partial<CreateVideoAnalysisLinkRequest> = {},
): CreateVideoAnalysisLinkRequest => ({
  url: 'https://www.tiktok.com/@a/video/1',
  aspects: [VideoAnalysisAspect.VIRALITY],
  ...overrides,
})

const SOCIAL_ID = '11111111-1111-4111-8111-111111111111'
const PROFILE_ID = '00000000-0000-4000-8000-000000000001'

let uploadDir: string
let uploadSeq = 0

/** 模拟 multer 磁盘存储写出的临时文件 */
const upload = async (buffer: Buffer, originalname?: string) => {
  const path = join(uploadDir, `upload-${uploadSeq++}`)
  await writeFile(path, buffer)
  return { path, size: buffer.length, originalname }
}

describe('VideoAnalysisService', () => {
  let analyses: InMemoryRepository<VideoAnalysisEntity>
  let analysisQueue: FakeQueue
  let reviewQueue: FakeQueue
  let storage: FakeStorage
  let enterpriseProfiles: { resolveContentForPrompt: jest.Mock; resolveContentOrNull: jest.Mock }
  let service: VideoAnalysisService

  beforeAll(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), 'knowframe-analysis-upload-'))
  })

  afterAll(async () => {
    await rm(uploadDir, { recursive: true, force: true })
  })

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation()
    jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    jest.spyOn(Logger.prototype, 'error').mockImplementation()
    analyses = new InMemoryRepository<VideoAnalysisEntity>()
    analysisQueue = new FakeQueue()
    reviewQueue = new FakeQueue()
    storage = new FakeStorage()
    const reviewService = new VideoAnalysisReviewService(
      analyses as never,
      reviewQueue as never,
      new MockReviewerAdapter(),
      { submit: jest.fn() } as never,
      fakeConfig({ VIDEO_ANALYSIS_FRAME_COUNT: 6 }),
      { resolveKnowledgeOwner: jest.fn(async () => null) } as never,
    )
    enterpriseProfiles = {
      resolveContentForPrompt: jest.fn(async () => null),
      resolveContentOrNull: jest.fn(async () => null),
    }
    service = new VideoAnalysisService(
      analyses as never,
      analysisQueue as never,
      storage as never,
      reviewService,
      enterpriseProfiles as never,
    )
  })

  afterEach(() => jest.restoreAllMocks())

  it('自动拆解沿用当前企业，不接受不可见的爆款或其他企业画像', async () => {
    const builder = {
      from: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getExists: jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true),
    }
    Object.assign(analyses, { manager: { createQueryBuilder: () => builder } })
    await runInWorkspace(PROFILE_ID, async () => {
      await expect(service.createFromLink(link({ profileId: SOCIAL_ID }))).rejects.toMatchObject({
        errorCode: ErrorCode.INVALID_STATE,
      })
      await expect(
        service.createFromLink(link({ socialVideoId: SOCIAL_ID })),
      ).rejects.toMatchObject({ errorCode: ErrorCode.NOT_FOUND })
      expect(builder.from).toHaveBeenCalledWith('intel_social_videos', 'target')
      const analysis = await service.createFromLink(link({ socialVideoId: SOCIAL_ID }))
      expect(analysis.profileId).toBe(PROFILE_ID)
      expect(analyses.rows.size).toBe(1)
      expect(analysisQueue.jobs).toHaveLength(1)
    })
  })

  it('上传后写入存储、入库并提交第一次分析', async () => {
    const latin1Name = Buffer.from('竞品视频.mp4', 'utf8').toString('latin1')
    const view = await service.create(
      form({
        sourceUrl: 'https://example.com/v',
        note: '看开场',
        aspects: [VideoAnalysisAspect.PACING],
      }),
      await upload(MP4_BYTES, latin1Name),
    )

    const key = `video-analysis/${view.id}/source.mp4`
    expect(storage.objects.get(key)).toMatchObject({ contentType: 'video/mp4', body: MP4_BYTES })
    expect(analyses.rows.get(view.id)).toMatchObject({
      title: '竞品视频',
      storageKey: key,
      sha256: sha256(MP4_BYTES),
      bytes: MP4_BYTES.length,
      origin: VideoAnalysisOrigin.UPLOAD,
      aspects: [VideoAnalysisAspect.PACING],
      status: VideoAnalysisStatus.ANALYZING,
      attempt: 1,
    })
    expect(analysisQueue.jobs).toEqual([
      {
        name: JobName.ANALYSIS_RUN,
        data: { analysisId: view.id, attempt: 1 },
        opts: expect.objectContaining({ jobId: `${view.id}-run-1`, attempts: 1 }),
      },
    ])
    expect(view).toMatchObject({
      status: VideoAnalysisStatus.ANALYZING,
      running: true,
      interrupted: false,
      sourceUrl: 'https://example.com/v',
      note: '看开场',
      mediaUrl: `/api/v1/video-analyses/${view.id}/media`,
      mediaSimulated: false,
      origin: VideoAnalysisOrigin.UPLOAD,
      aspects: [VideoAnalysisAspect.PACING],
      frameCount: null,
      review: { status: BotReviewStatus.PENDING, running: false, scorecard: null },
    })
  })

  it('缺少文件、超过大小上限或不是视频时返回 400 且不写存储', async () => {
    const oversized = { ...(await upload(MP4_BYTES)), size: VIDEO_MAX_UPLOAD_BYTES + 1 }
    const files = [undefined, await upload(Buffer.alloc(0)), oversized, await upload(PNG_BYTES)]
    for (const file of files) {
      await expect(statusOf(service.create(form(), file))).resolves.toBe(400)
    }
    expect(storage.putFile).not.toHaveBeenCalled()
    expect(analyses.rows.size).toBe(0)
  })

  it('投递分析任务失败时标记 failed 并抛出', async () => {
    analysisQueue.add.mockRejectedValueOnce(new Error('redis down'))
    await expect(service.create(form(), await upload(MP4_BYTES))).rejects.toThrow('redis down')
    const [row] = [...analyses.rows.values()]
    expect(row).toMatchObject({
      status: VideoAnalysisStatus.FAILED,
      attempt: 1,
      error: '下发任务失败：redis down',
    })
  })

  it('分析仍在队列中时禁止重新分析；任务已不在队列中视为中断，可以重新提交', async () => {
    const view = await service.create(form(), await upload(MP4_BYTES))
    await expect(statusOf(service.rerun(view.id))).resolves.toBe(409)

    analysisQueue.states.set(`${view.id}-run-1`, 'failed')
    await expect(service.get(view.id)).resolves.toMatchObject({ running: false, interrupted: true })

    const rerun = await service.rerun(view.id)
    expect(rerun).toMatchObject({ attempt: 2, running: true })
    expect(analysisQueue.jobs.map(job => job.opts.jobId)).toEqual([
      `${view.id}-run-1`,
      `${view.id}-run-2`,
    ])
  })

  it('分析失败或完成后可以重新分析', async () => {
    const failed = analyses.seed(analysisRow({ status: VideoAnalysisStatus.FAILED, result: null }))
    await expect(service.rerun(failed.id)).resolves.toMatchObject({
      status: VideoAnalysisStatus.ANALYZING,
      attempt: 2,
      error: null,
    })
  })

  it('只有已完成分析的任务可以重新校验，校验执行中返回 409', async () => {
    const analyzing = analyses.seed(
      analysisRow({ status: VideoAnalysisStatus.ANALYZING, result: null }),
    )
    await expect(statusOf(service.rereview(analyzing.id))).resolves.toBe(409)

    const analyzed = analyses.seed(analysisRow())
    const view = await service.rereview(analyzed.id)
    expect(view.review).toMatchObject({ status: BotReviewStatus.PENDING, running: true })
    expect(reviewQueue.jobs).toEqual([
      {
        name: JobName.ANALYSIS_REVIEW,
        data: { analysisId: analyzed.id, reviewAttempt: 1 },
        opts: expect.objectContaining({ jobId: `${analyzed.id}-review-1`, attempts: 2 }),
      },
    ])
    await expect(statusOf(service.rereview(analyzed.id))).resolves.toBe(409)

    reviewQueue.states.set(`${analyzed.id}-review-1`, 'failed')
    await service.rereview(analyzed.id)
    expect(analyses.rows.get(analyzed.id)?.reviewAttempt).toBe(2)
  })

  it('定位媒体：返回存储 key、类型与大小而不读取内容，文件缺失时返回 404', async () => {
    const view = await service.create(form(), await upload(MP4_BYTES))
    await expect(service.getMedia(view.id)).resolves.toEqual({
      key: `video-analysis/${view.id}/source.mp4`,
      contentType: 'video/mp4',
      size: MP4_BYTES.length,
    })
    expect(storage.get).not.toHaveBeenCalled()
    storage.objects.clear()
    await expect(statusOf(service.getMedia(view.id))).resolves.toBe(404)
    await expect(statusOf(service.get('missing'))).resolves.toBe(404)
  })

  it('按链接创建：没有视频文件，来源为链接，提交第一次分析', async () => {
    const view = await service.createFromLink(link({ note: '看运镜' }))
    expect(analyses.rows.get(view.id)).toMatchObject({
      sourceUrl: 'https://www.tiktok.com/@a/video/1',
      origin: VideoAnalysisOrigin.LINK,
      socialVideoId: null,
      aspects: [VideoAnalysisAspect.VIRALITY],
      storageKey: null,
      sha256: null,
      status: VideoAnalysisStatus.ANALYZING,
      attempt: 1,
    })
    expect(view).toMatchObject({ mediaUrl: null, bytes: null, note: '看运镜', running: true })
    expect(view.title).toMatch(/^参考视频 \d{4}-\d{2}-\d{2}$/)
    expect(analysisQueue.jobs.map(job => job.opts.jobId)).toEqual([`${view.id}-run-1`])
    expect(storage.putFile).not.toHaveBeenCalled()
    await expect(statusOf(service.getMedia(view.id))).resolves.toBe(404)
  })

  it('按链接创建结合指定的企业画像：画像必须已生成完成，并记录到任务', async () => {
    const view = await service.createFromLink(link({ profileId: PROFILE_ID }))
    expect(enterpriseProfiles.resolveContentForPrompt).toHaveBeenCalledWith(PROFILE_ID)
    expect(view.profileId).toBe(PROFILE_ID)

    enterpriseProfiles.resolveContentForPrompt.mockRejectedValueOnce(
      new BusinessException(ErrorCode.INVALID_STATE, '企业画像还没有生成成功', 409),
    )
    await expect(service.createFromLink(link({ profileId: PROFILE_ID }))).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
    expect(analyses.rows.size).toBe(1)
  })

  it('同一条爆款内容只创建一个分析任务，重复提交返回已有任务', async () => {
    const first = await service.createFromLink(link({ title: '爆款 1', socialVideoId: SOCIAL_ID }))
    expect(first).toMatchObject({ origin: VideoAnalysisOrigin.SOCIAL, socialVideoId: SOCIAL_ID })
    const again = await service.createFromLink(link({ socialVideoId: SOCIAL_ID }))
    expect(again.id).toBe(first.id)
    expect(analyses.rows.size).toBe(1)
    expect(analysisQueue.jobs).toHaveLength(1)
  })

  it('并发插入撞到唯一索引时返回先插入的任务', async () => {
    const winner = analyses.seed(
      analysisRow({ origin: VideoAnalysisOrigin.SOCIAL, socialVideoId: SOCIAL_ID }),
    )
    const findOne = analyses.findOne.bind(analyses)
    jest
      .spyOn(analyses, 'findOne')
      .mockImplementationOnce(async () => null)
      .mockImplementation(findOne)
    jest
      .spyOn(analyses, 'insert')
      .mockRejectedValueOnce(
        new QueryFailedError('INSERT', [], Object.assign(new Error('dup'), { code: '23505' })),
      )
    const view = await service.createFromLink(link({ socialVideoId: SOCIAL_ID }))
    expect(view.id).toBe(winner.id)
    expect(analysisQueue.jobs).toHaveLength(0)
  })

  it('列表可以按来源与爆款内容 id 过滤', async () => {
    const other = '22222222-2222-4222-8222-222222222222'
    const a = analyses.seed(
      analysisRow({ origin: VideoAnalysisOrigin.SOCIAL, socialVideoId: SOCIAL_ID }),
    )
    analyses.seed(analysisRow({ origin: VideoAnalysisOrigin.SOCIAL, socialVideoId: other }))
    analyses.seed(analysisRow())
    const page = { page: 1, pageSize: 20 }
    const social = await service.list({ ...page, origin: VideoAnalysisOrigin.SOCIAL })
    expect(social.total).toBe(2)
    const byIds = await service.list({ ...page, socialVideoIds: [SOCIAL_ID] })
    expect(byIds.items.map(item => item.id)).toEqual([a.id])
    expect(byIds.items[0]).toMatchObject({ frameCount: 3, socialVideoId: SOCIAL_ID })
  })

  it('早期分析结果读取时补齐运镜与补充维度', async () => {
    const { cameraWork: _cameraWork, aspects: _aspects, ...legacy } = RESULT
    const row = analyses.seed(analysisRow({ result: legacy, frameTimes: null }))
    const view = await service.get(row.id)
    expect(view.result).toMatchObject({ cameraWork: null, aspects: [] })
    expect(view.frameCount).toBeNull()
  })
})
