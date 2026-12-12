/**
 * @file 产品三视图队列处理器测试
 * @description 验证处理器只接受三视图生成任务、把 jobId（缺失时按任务数据推导）交给执行服务，并把不可重试的外部错误转为 UnrecoverableError，其他错误原样交给 BullMQ。
 */
import { UnrecoverableError, type Job } from 'bullmq'
import { JobName } from '@enums/queue.enum'
import { IntegrationError } from '@integrations/integration.error'
import type { ProductViewJobService } from '../views/product-view-job.service'
import type { ProductViewJobData } from '../views/product-view.jobs'
import { ProductViewProcessor } from '../views/product-view.processor'

const WORKSPACE_ID = '00000000-0000-4000-8000-000000000001'

const jobOf = (name: string, id?: string): Job<ProductViewJobData> =>
  ({
    name,
    id,
    data: { workspaceId: WORKSPACE_ID, generationId: 'gen-1', round: 2 },
  }) as Job<ProductViewJobData>

describe('ProductViewProcessor', () => {
  const run = jest.fn()
  const processor = new ProductViewProcessor({ run } as unknown as ProductViewJobService)

  beforeEach(() => run.mockReset())

  it('把任务数据与 jobId 交给执行服务；jobId 缺失时按任务数据推导', async () => {
    const result = { generationId: 'gen-1', skipped: false, succeeded: ['front'] }
    run.mockResolvedValue(result)
    expect(await processor.process(jobOf(JobName.PRODUCT_VIEWS_GENERATE, 'job-9'))).toBe(result)
    expect(run).toHaveBeenLastCalledWith(
      { workspaceId: WORKSPACE_ID, generationId: 'gen-1', round: 2 },
      'job-9',
    )
    await processor.process(jobOf(JobName.PRODUCT_VIEWS_GENERATE))
    expect(run).toHaveBeenLastCalledWith(
      { workspaceId: WORKSPACE_ID, generationId: 'gen-1', round: 2 },
      'gen-1-views-2',
    )
  })

  it('未知任务名直接失败，不调用执行服务', async () => {
    await expect(processor.process(jobOf('other'))).rejects.toBeInstanceOf(UnrecoverableError)
    expect(run).not.toHaveBeenCalled()
  })

  it('不可重试的外部错误转为 UnrecoverableError，其他错误原样抛出', async () => {
    run.mockRejectedValueOnce(new IntegrationError('agent', 'agy 未返回结构化结果', false))
    await expect(processor.process(jobOf(JobName.PRODUCT_VIEWS_GENERATE))).rejects.toBeInstanceOf(
      UnrecoverableError,
    )
    const retryable = new IntegrationError('agent', '无法连接 Mastra', true)
    run.mockRejectedValueOnce(retryable)
    await expect(processor.process(jobOf(JobName.PRODUCT_VIEWS_GENERATE))).rejects.toBe(retryable)
  })
})
