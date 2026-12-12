/**
 * @file 企业队列上下文测试
 * @description 用独立 Nest 模块验证处理器继承的依赖注入、并行消费、重试和失败回写。仅用内存替身核对迁移前任务的原归属。
 */
import { Test } from '@nestjs/testing'
import { getDataSourceToken } from '@nestjs/typeorm'
import { type Job, UnrecoverableError } from 'bullmq'
import { JobName } from '@enums/queue.enum'
import { currentWorkspaceId, runInWorkspace } from '../workspace-context'
import { workspaceJob } from '../workspace-job'
import { WorkspaceWorkerHost } from '../workspace-worker'

const A = '00000000-0000-4000-8000-00000000000a'
const B = '00000000-0000-4000-8000-00000000000b'
const TARGET = '00000000-0000-4000-8000-000000000001'
type TestJob = Job<{ workspaceId?: string; messageId?: string; fail?: boolean }>
function job(data: TestJob['data']): TestJob {
  return { name: JobName.ASSISTANT_REPLY, id: 'reply-1', data } as TestJob
}

class TestWorker extends WorkspaceWorkerHost<TestJob, string | undefined> {
  readonly failed: (string | undefined)[] = []
  readonly consumed: (string | undefined)[] = []

  protected async handle(task: TestJob): Promise<string | undefined> {
    await Promise.resolve()
    this.consumed.push(currentWorkspaceId())
    if (task.data.fail) throw new Error('worker failure')
    return workspaceJob({ messageId: TARGET }).workspaceId
  }

  protected override async handleFailure(): Promise<void> {
    await Promise.resolve()
    this.failed.push(currentWorkspaceId())
  }
}

describe('企业工作空间队列', () => {
  const query = jest.fn()
  let worker: TestWorker

  beforeEach(async () => {
    query.mockReset()
    const moduleRef = await Test.createTestingModule({
      providers: [TestWorker, { provide: getDataSourceToken(), useValue: { query } }],
    }).compile()
    worker = moduleRef.get(TestWorker)
  })

  it('并行处理不同企业时，子任务继承各自的空间，调用方上下文不受影响', async () => {
    const a = runInWorkspace(A, () => workspaceJob({ messageId: TARGET }))
    const b = runInWorkspace(B, () => workspaceJob({ messageId: TARGET }))
    const ids = await Promise.all([worker.process(job(a)), worker.process(job(b))])
    expect(ids).toEqual([A, B])
    expect(currentWorkspaceId()).toBeUndefined()
    expect(query).not.toHaveBeenCalled()
  })

  it('投递参数无法覆盖当前企业，也不能在没有上下文时指定企业', () => {
    const input = { messageId: TARGET, workspaceId: B }
    expect(runInWorkspace(A, () => workspaceJob(input))).toEqual({
      messageId: TARGET,
      workspaceId: A,
    })
    expect(workspaceJob(input)).toEqual({ messageId: TARGET })
    expect(input.workspaceId).toBe(B)
  })

  it('失败重试和最终回写均使用投递时的空间，不继承后来切换的企业', async () => {
    const task = job({ workspaceId: A, fail: true })
    await runInWorkspace(B, async () => {
      await expect(worker.process(task)).rejects.toThrow('worker failure')
      await expect(worker.process(task)).rejects.toThrow('worker failure')
      await worker.onFailed(task, new Error('worker failure'))
      expect(currentWorkspaceId()).toBe(B)
    })
    expect(worker.consumed).toEqual([A, A])
    expect(worker.failed).toEqual([A])
  })

  it('缺少空间字段的旧任务只按持久化主键核对归属', async () => {
    query.mockResolvedValue([{ id: A }])
    const task = job({ messageId: TARGET })
    await expect(runInWorkspace(B, () => worker.process(task))).resolves.toBe(A)
    await worker.onFailed(task, new Error('timeout'))
    expect(worker.failed).toEqual([A])
    expect(query).toHaveBeenCalledWith(expect.stringContaining('public.assistant_messages'), [
      TARGET,
    ])
  })

  it.each([
    [JobName.INTEL_REVIEW, 'collectionId', 'intel_collections', 'profile_id'],
    [JobName.KNOWLEDGE_ASSESS, 'candidateId', 'knowledge_candidates', 'profile_id'],
    [JobName.ANALYSIS_REVIEW, 'analysisId', 'video_analyses', 'profile_id'],
    [JobName.STUDIO_RENDER, 'generationId', 'video_generations', 'enterprise_profile_id'],
    [JobName.PUBLICATION_PUBLISH, 'publicationId', 'video_publications', 'workspace_id'],
    [JobName.ENTERPRISE_PROFILE, 'profileId', 'enterprise_profiles', 'id'],
  ])('旧任务 %s 只按固定业务表的归属列恢复企业', async (name, key, table, column) => {
    query.mockResolvedValue([{ id: A }])
    const task = job({ [key]: TARGET })
    task.name = name
    await expect(worker.process(task)).resolves.toBe(A)
    expect(query).toHaveBeenCalledWith(expect.stringContaining(`FROM public.${table} t`), [TARGET])
    expect(query).toHaveBeenCalledWith(expect.stringContaining(`p.id = t.${column}`), [TARGET])
  })

  it('无可核验业务记录的旧 Wiki 发布任务不能套用调用方的企业', async () => {
    const task = job({ messageId: TARGET })
    task.name = JobName.WIKI_PUBLISH
    await expect(runInWorkspace(B, () => worker.process(task))).rejects.toBeInstanceOf(
      UnrecoverableError,
    )
    expect(worker.consumed).toEqual([])
    expect(query).not.toHaveBeenCalled()
  })

  it('缺少原归属或篡改空间标识时，不执行、不回写、不取默认企业', async () => {
    query.mockResolvedValue([])
    for (const task of [
      job({ messageId: TARGET }),
      job({ messageId: TARGET, workspaceId: 'wrong' }),
    ]) {
      await expect(runInWorkspace(B, () => worker.process(task))).rejects.toBeInstanceOf(
        UnrecoverableError,
      )
      await worker.onFailed(task, new Error('timeout'))
    }
    expect(query).toHaveBeenCalledTimes(2)
    expect(worker.failed).toEqual([])
    expect(worker.consumed).toEqual([])
  })
})
