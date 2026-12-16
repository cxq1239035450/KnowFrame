/**
 * @file 草稿历史版本服务
 * @description 草稿内容写入成功后按生成任务当前的草稿版本号保存快照与改动摘要，并清理超出保留数量的旧版本；查询历史版本列表与详情。快照只是辅助记录：保存失败只记日志，不影响已经成功的草稿写入。API 与 worker 中的写草稿路径共用此服务。
 */
import { randomUUID } from 'node:crypto'
import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { LessThan, LessThanOrEqual, Repository } from 'typeorm'
import {
  type PageResult,
  summarizeVideoDraftChange,
  VIDEO_DRAFT_REVISIONS_KEPT,
  type VideoDraftRevision,
  type VideoDraftRevisionDetail,
  type VideoDraftRevisionListQuery,
  type VideoDraftSource,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { VideoDraftRevisionEntity } from '../entities/video-draft-revision.entity'
import { VideoGenerationEntity } from '../entities/video-generation.entity'
import { draftSnapshotOf } from './video-draft'
import { toErrorMessage } from './video-studio.jobs'

function toRevisionView(entity: VideoDraftRevisionEntity): VideoDraftRevision {
  return {
    revision: entity.revision,
    source: entity.source,
    summary: entity.summary,
    createdAt: entity.createdAt.toISOString(),
  }
}

@Injectable()
export class VideoDraftHistoryService {
  private readonly logger = new Logger(VideoDraftHistoryService.name)

  constructor(
    @InjectRepository(VideoGenerationEntity)
    private readonly generationRepository: Repository<VideoGenerationEntity>,
    @InjectRepository(VideoDraftRevisionEntity)
    private readonly revisionRepository: Repository<VideoDraftRevisionEntity>,
  ) {}

  /** 在草稿写入成功后调用。读取当前行保存快照，同一版本号已有快照时跳过。 */
  async record(generationId: string, source: VideoDraftSource): Promise<void> {
    try {
      const generation = await this.generationRepository.findOne({ where: { id: generationId } })
      if (!generation) return
      const revision = generation.draftRevision
      const snapshot = draftSnapshotOf(generation)
      const previous = await this.revisionRepository.findOne({
        where: { generationId, revision: LessThan(revision) },
        order: { revision: 'DESC' },
      })
      await this.revisionRepository
        .createQueryBuilder()
        .insert()
        .values({
          id: randomUUID(),
          generationId,
          revision,
          source,
          summary: summarizeVideoDraftChange(previous?.snapshot ?? null, snapshot),
          snapshot,
        })
        .orIgnore()
        .execute()
      await this.revisionRepository.delete({
        generationId,
        revision: LessThanOrEqual(revision - VIDEO_DRAFT_REVISIONS_KEPT),
      })
    } catch (error) {
      this.logger.warn({
        msg: '保存草稿历史版本失败',
        generationId,
        source,
        reason: toErrorMessage(error),
      })
    }
  }

  async list(
    generationId: string,
    query: VideoDraftRevisionListQuery,
  ): Promise<PageResult<VideoDraftRevision>> {
    const [rows, total] = await this.revisionRepository.findAndCount({
      where: { generationId },
      order: { revision: 'DESC' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    })
    return { items: rows.map(toRevisionView), total, page: query.page, pageSize: query.pageSize }
  }

  async get(generationId: string, revision: number): Promise<VideoDraftRevisionDetail> {
    const row = await this.revisionRepository.findOne({ where: { generationId, revision } })
    if (!row) throw BusinessException.notFound('草稿版本', `${generationId}#${revision}`)
    return { ...toRevisionView(row), snapshot: row.snapshot }
  }
}
