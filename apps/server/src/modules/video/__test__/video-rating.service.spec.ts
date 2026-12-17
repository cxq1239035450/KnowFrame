/**
 * @file 成片与评分服务测试
 * @description 验证评分 upsert（新建与覆盖）、成片不存在时的 NOT_FOUND、评分汇总的数值与成片信息、成片列表的评分统计，以及上传成片（multer 临时文件）的格式校验、按内容去重与流式写入，成片媒体定位只返回 key 与大小。验证成片评分按更新记录归因，上传成片除外。
 */
import { runInWorkspace } from '@common/workspace/workspace-context'
import { mkdtemp, rm, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import {
  AgentFeedbackKind,
  ErrorCode,
  VideoRatingSummarySchema,
  VideoRenderSource,
} from '@knowframe/shared'
import { MockStorageAdapter } from '@integrations/storage/adapters/mock.adapter'
import { sha256 } from '@utils/hash.util'
import type { VideoRatingEntity } from '../entities/video-rating.entity'
import type { VideoRenderEntity } from '../entities/video-render.entity'
import { VideoRatingService } from '../studio/video-rating.service'
import { InMemoryRepository, MP4_BYTES } from './video-studio.fakes'

const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000'

/** 用内存数据模拟服务中两条原生 SQL（评分 upsert 与按成片统计评分）的结果 */
class RatingRepository extends InMemoryRepository<VideoRatingEntity> {
  async query(sql: string, params: unknown[]): Promise<unknown> {
    if (sql.includes('INSERT INTO video_ratings')) {
      const [renderId, raterId, hook, script, visual, audio, pacing, tags, comment] = params
      const scores = {
        scoreHook: hook as number,
        scoreScript: script as number,
        scoreVisual: visual as number,
        scoreAudio: audio as number,
        scorePacing: pacing as number,
        tags: JSON.parse(tags as string) as string[],
        comment: comment as string | null,
      }
      const existing = await this.findOne({ where: { renderId, raterId } })
      if (existing) {
        await this.update({ id: existing.id }, scores)
        return [{ id: existing.id, created: false }]
      }
      const row = this.seed({ renderId: renderId as string, raterId: raterId as string, ...scores })
      return [{ id: row.id, created: true }]
    }
    const [ids] = params as [string[]]
    return ids.flatMap(renderId => {
      const rows = [...this.rows.values()].filter(row => row.renderId === renderId)
      if (rows.length === 0) return []
      const last = Math.max(...rows.map(row => row.updatedAt.getTime()))
      return [{ renderId, ratingCount: String(rows.length), lastRatedAt: new Date(last) }]
    })
  }
}

const scores = (hook: number, visual: number) => ({
  hook,
  script: 4,
  visual,
  audio: 3,
  pacing: 4,
})

let uploadDir: string
let uploadSeq = 0

/** 模拟 multer 磁盘存储写出的临时文件 */
const upload = async (buffer: Buffer) => {
  const path = join(uploadDir, `upload-${uploadSeq++}`)
  await writeFile(path, buffer)
  return { path, size: buffer.length }
}

describe('VideoRatingService', () => {
  beforeAll(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), 'knowframe-render-upload-'))
  })

  afterAll(async () => {
    await rm(uploadDir, { recursive: true, force: true })
  })

  let renders: InMemoryRepository<VideoRenderEntity>
  let ratings: RatingRepository
  let storage: MockStorageAdapter
  let service: VideoRatingService
  let render: VideoRenderEntity
  let feedback: jest.Mock

  beforeEach(() => {
    feedback = jest.fn()
    renders = new InMemoryRepository<VideoRenderEntity>()
    ratings = new RatingRepository()
    storage = new MockStorageAdapter()
    service = new VideoRatingService(renders as never, ratings as never, storage, {
      feedback,
    } as never)
    render = renders.seed({
      source: VideoRenderSource.GENERATED,
      generationId: null,
      title: '新品',
      topic: '耳机',
      storageKey: 'video-studio/renders/g/attempt-1.mp4',
      contentType: 'video/mp4',
      bytes: 10,
      sha256: 'abc',
      width: 720,
      height: 1280,
      renderEngine: 'mock',
    })
  })

  it('同一评分人第一次提交为新建，再次提交覆盖已有评分', async () => {
    render.generationId = UNKNOWN_ID
    const first = await service.upsertRating({
      renderId: render.id,
      raterId: 'alice',
      scores: scores(5, 2),
      tags: ['画质差'],
      comment: '不错',
    })
    expect(first.created).toBe(true)
    expect(first.rating).toMatchObject({
      renderId: render.id,
      raterId: 'alice',
      scores: scores(5, 2),
      tags: ['画质差'],
      comment: '不错',
    })

    const second = await service.upsertRating({
      renderId: render.id,
      raterId: 'alice',
      scores: scores(3, 4),
      tags: [],
      comment: undefined,
    })
    expect(second.created).toBe(false)
    expect(second.rating).toMatchObject({
      id: first.rating.id,
      scores: scores(3, 4),
      comment: null,
    })
    expect(ratings.rows.size).toBe(1)
    expect(feedback).toHaveBeenCalledTimes(2)
    expect(feedback).toHaveBeenLastCalledWith(
      { operation: 'draftVideoScript', artifactId: render.id },
      {
        kind: AgentFeedbackKind.RATING,
        eventKey: expect.stringContaining(first.rating.id),
        artifactId: render.id,
        metrics: scores(3, 4),
      },
    )
    expect(feedback.mock.calls[0]![1].eventKey).not.toBe(feedback.mock.calls[1]![1].eventKey)
  })

  it('上传成片的评分不归给脚本', async () => {
    render.source = VideoRenderSource.UPLOADED
    await service.upsertRating({
      renderId: render.id,
      raterId: 'alice',
      scores: scores(4, 3),
      tags: [],
      comment: undefined,
    })
    expect(feedback).not.toHaveBeenCalled()
  })

  it('成片不存在时提交评分与按成片汇总都返回 NOT_FOUND', async () => {
    const notFound = { errorCode: ErrorCode.NOT_FOUND }
    await expect(
      service.upsertRating({
        renderId: UNKNOWN_ID,
        raterId: 'a',
        scores: scores(1, 1),
        tags: [],
        comment: undefined,
      }),
    ).rejects.toMatchObject(notFound)
    await expect(service.summary({ renderId: UNKNOWN_ID, limit: 10 })).rejects.toMatchObject(
      notFound,
    )
    expect(ratings.rows.size).toBe(0)
  })

  it('汇总指定成片的评分并附成片信息', async () => {
    const other = renders.seed({ ...render, id: undefined, sha256: 'def' })
    await service.upsertRating({
      renderId: render.id,
      raterId: 'a',
      scores: scores(5, 2),
      tags: ['画质差', '开头很抓人'],
      comment: '第一条',
    })
    await service.upsertRating({
      renderId: render.id,
      raterId: 'b',
      scores: scores(4, 1),
      tags: ['画质差'],
      comment: '第二条',
    })
    await service.upsertRating({
      renderId: other.id,
      raterId: 'a',
      scores: scores(1, 5),
      tags: [],
      comment: undefined,
    })

    const summary = await service.summary({ renderId: render.id, limit: 500 })

    expect(VideoRatingSummarySchema.safeParse(summary).success).toBe(true)
    expect(summary.render).toEqual({ id: render.id, title: '新品', topic: '耳机' })
    expect(summary.count).toBe(2)
    expect(summary.criteria.find(item => item.key === 'hook')?.average).toBe(4.5)
    expect(summary.strongest).toMatchObject({ key: 'hook', average: 4.5 })
    expect(summary.weakest).toMatchObject({ key: 'visual', average: 1.5 })
    expect(summary.topTags).toEqual([
      { tag: '画质差', count: 2 },
      { tag: '开头很抓人', count: 1 },
    ])
    expect(summary.recentComments.map(item => item.comment)).toEqual(['第二条', '第一条'])

    const all = await service.summary({ limit: 500 })
    expect(all.render).toBeNull()
    expect(all.count).toBe(3)
    expect((await service.summary({ limit: 1 })).count).toBe(1)
    expect((await service.summary({ until: '2000-01-01T00:00:00Z', limit: 500 })).count).toBe(0)
  })

  it('成片列表附评分次数与最近评分时间', async () => {
    await service.upsertRating({
      renderId: render.id,
      raterId: 'a',
      scores: scores(3, 3),
      tags: [],
      comment: undefined,
    })
    const page = await service.listRenders({ page: 1, pageSize: 20 })
    expect(page.items[0]).toMatchObject({
      id: render.id,
      ratingCount: 1,
      mediaUrl: `/api/v1/video-renders/${render.id}/media`,
    })
    expect(page.items[0]?.lastRatedAt).toEqual(expect.any(String))
  })

  it('上传成片按签名识别格式、按内容哈希存储，相同内容不重复登记', async () => {
    const putFile = jest.spyOn(storage, 'putFile')
    const owner = 'cbb3f34a-7397-4a7b-9319-3d71be38d48e'
    const first = await runInWorkspace(owner, async () =>
      service.uploadRender(await upload(MP4_BYTES), { title: '上传' }),
    )
    expect(first.created).toBe(true)
    expect(first.render).toMatchObject({
      source: VideoRenderSource.UPLOADED,
      title: '上传',
      contentType: 'video/mp4',
      bytes: MP4_BYTES.length,
    })
    const key = `video-studio/uploads/${owner}/${sha256(MP4_BYTES)}.mp4`
    expect(await storage.get(key)).toEqual(MP4_BYTES)
    expect(await service.getRenderMedia(first.render.id)).toEqual({
      key,
      contentType: 'video/mp4',
      size: MP4_BYTES.length,
    })

    const again = await runInWorkspace(owner, async () =>
      service.uploadRender(await upload(MP4_BYTES), {}),
    )
    expect(again).toMatchObject({ created: false, render: { id: first.render.id } })
    expect(putFile).toHaveBeenCalledTimes(1)
  })

  it('缺失工作空间时禁止写入上传文件', async () => {
    const putFile = jest.spyOn(storage, 'putFile')
    await expect(service.uploadRender(await upload(MP4_BYTES), {})).rejects.toMatchObject({
      errorCode: ErrorCode.INVALID_STATE,
    })
    expect(putFile).not.toHaveBeenCalled()
  })

  it('上传非视频文件返回 VALIDATION_FAILED；成片文件在存储中丢失时返回 NOT_FOUND', async () => {
    await expect(
      service.uploadRender(await upload(Buffer.from('hello world!')), {}),
    ).rejects.toMatchObject({ errorCode: ErrorCode.VALIDATION_FAILED })
    await expect(service.uploadRender(undefined, {})).rejects.toMatchObject({
      errorCode: ErrorCode.VALIDATION_FAILED,
    })
    await expect(service.getRenderMedia(render.id)).rejects.toMatchObject({
      errorCode: ErrorCode.NOT_FOUND,
    })
  })
})
