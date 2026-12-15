/**
 * @file 成片合成队列处理器测试
 * @description 验证合成队列只接受合成操作，按任务编号执行渲染服务，并拒绝镜头生成等其他任务。
 */
import { UnrecoverableError } from 'bullmq'
import { JobName } from '@enums/queue.enum'
import { VideoComposeProcessor } from '../studio/video-compose.processor'

const job = (data: Record<string, unknown>, name: string = JobName.STUDIO_RENDER) =>
  ({
    id: 'g-compose-2',
    name,
    data: {
      generationId: 'g',
      workspaceId: '00000000-0000-4000-8000-000000000001',
      attempt: 2,
      ...data,
    },
  }) as never

it('执行合成任务，拒绝镜头生成与未知任务', async () => {
  const runRender = jest.fn(async () => ({ generationId: 'g', skipped: false }))
  const processor = new VideoComposeProcessor({ runRender } as never)
  await expect(processor.process(job({ operation: 'compose' }))).resolves.toEqual({
    generationId: 'g',
    skipped: false,
  })
  expect(runRender).toHaveBeenCalledWith(
    expect.objectContaining({ operation: 'compose', attempt: 2 }),
    'g-compose-2',
  )
  await expect(processor.process(job({ operation: 'clips' }))).rejects.toBeInstanceOf(
    UnrecoverableError,
  )
  await expect(processor.process(job({}, JobName.STUDIO_SCRIPT))).rejects.toBeInstanceOf(
    UnrecoverableError,
  )
  expect(runRender).toHaveBeenCalledTimes(1)
})
