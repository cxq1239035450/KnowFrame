/**
 * @file 企业队列处理器基类
 * @description 每次消费、重试及失败回调独立恢复企业上下文。旧任务只按持久化主键核对原归属，无法核对时不执行。
 */
import { OnWorkerEvent, WorkerHost } from '@nestjs/bullmq'
import { Logger } from '@nestjs/common'
import { InjectDataSource } from '@nestjs/typeorm'
import { type Job, UnrecoverableError } from 'bullmq'
import type { DataSource } from 'typeorm'
import { z } from 'zod'
import { WorkspaceIdSchema } from '@knowframe/shared'
import { JobName } from '@enums/queue.enum'
import { runInWorkspace } from './workspace-context'

type Owner = readonly [key: string, table: string, column: string]
const COLLECTION = ['collectionId', 'intel_collections', 'profile_id'] as const
const GENERATION = ['generationId', 'video_generations', 'enterprise_profile_id'] as const
const ANALYSIS = ['analysisId', 'video_analyses', 'profile_id'] as const
const OWNERS = new Map<string, Owner>([
  [JobName.INTEL_COLLECT, COLLECTION],
  [JobName.INTEL_REVIEW, COLLECTION],
  [JobName.INTEL_SUMMARY, COLLECTION],
  [JobName.INTEL_PERSONA, ['personaId', 'intel_audience_personas', 'workspace_id']],
  [JobName.KNOWLEDGE_ASSESS, ['candidateId', 'knowledge_candidates', 'profile_id']],
  [JobName.STUDIO_SCRIPT, GENERATION],
  [JobName.STUDIO_RENDER, GENERATION],
  [JobName.STUDIO_SCRIPT_REVIEW, GENERATION],
  [JobName.PRODUCT_VIEWS_GENERATE, GENERATION],
  [JobName.MATERIAL_NEEDS_PROPOSE, GENERATION],
  [JobName.MATERIAL_IMAGE_GENERATE, ['needId', 'video_material_needs', 'workspace_id']],
  [JobName.MATERIAL_IMAGE_REFINE, ['needId', 'video_material_needs', 'workspace_id']],
  [JobName.ANALYSIS_RUN, ANALYSIS],
  [JobName.ANALYSIS_REVIEW, ANALYSIS],
  [JobName.PUBLICATION_PUBLISH, ['publicationId', 'video_publications', 'workspace_id']],
  [JobName.ASSISTANT_REPLY, ['messageId', 'assistant_messages', 'workspace_id']],
  [JobName.ENTERPRISE_PROFILE, ['profileId', 'enterprise_profiles', 'id']],
  [JobName.CHARACTER_SHEET_GENERATE, ['characterId', 'characters', 'workspace_id']],
])

const JobDataSchema = z.record(z.string(), z.unknown())
const OwnerRowsSchema = z.array(z.object({ id: WorkspaceIdSchema }))

async function workspaceOf(source: DataSource, job: Job): Promise<string | undefined> {
  const { data } = JobDataSchema.safeParse(job.data)
  if (!data) return
  if ('workspaceId' in data) {
    const id = WorkspaceIdSchema.safeParse(data.workspaceId).data
    if (job.name === JobName.ENTERPRISE_PROFILE && data.profileId !== id) return
    return id
  }
  const owner = OWNERS.get(job.name)
  if (!owner) return
  const [key, table, column] = owner
  const id = WorkspaceIdSchema.safeParse(data[key])
  if (!id.success) return
  // 老任务还没有工作空间，只有这里使用固定白名单中的表与列，且仅取企业 ID。
  const rows: unknown = await source.query(
    `SELECT p.id FROM public.${table} t
     JOIN public.enterprise_profiles p ON p.id = t.${column}
     WHERE t.id = $1`,
    [id.data],
  )
  return OwnerRowsSchema.parse(rows)[0]?.id
}

export abstract class WorkspaceWorkerHost<T extends Job, R> extends WorkerHost {
  @InjectDataSource()
  private readonly workspaceSource: DataSource

  protected abstract handle(job: T): Promise<R>
  protected handleFailure?(job: T, error: Error): Promise<void>
  protected isGlobalJob?(job: T): boolean

  async process(job: T): Promise<R> {
    if (this.isGlobalJob?.(job)) return this.handle(job)
    const id = await workspaceOf(this.workspaceSource, job)
    if (!id) {
      Logger.warn(
        { msg: '队列任务缺少可核实的工作空间，停止执行', jobId: job.id, job: job.name },
        this.constructor.name,
      )
      throw new UnrecoverableError('队列任务缺少可核实的工作空间')
    }
    return runInWorkspace(id, () => this.handle(job))
  }

  @OnWorkerEvent('failed')
  async onFailed(job: T | undefined, error: Error): Promise<void> {
    if (!job || !this.handleFailure) return
    try {
      if (this.isGlobalJob?.(job)) {
        await this.handleFailure(job, error)
        return
      }
      const id = await workspaceOf(this.workspaceSource, job)
      if (id) await runInWorkspace(id, () => this.handleFailure?.(job, error))
    } catch (cause) {
      Logger.error(
        {
          msg: '工作空间任务失败回写异常',
          jobId: job.id,
          job: job.name,
          reason: cause instanceof Error ? cause.name : 'unknown',
        },
        this.constructor.name,
      )
    }
  }
}
