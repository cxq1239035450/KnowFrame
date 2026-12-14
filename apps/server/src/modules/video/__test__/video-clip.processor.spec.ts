/**
 * @file 企业镜头队列并发测试
 * @description 验证同企业的并发任务延后到队尾，其他企业可继续处理，完成后释放占用。
 */
import { DelayedError } from 'bullmq'
import { JobName } from '@enums/queue.enum'
import { VideoClipProcessor } from '../clips/video-clip.processor'
import { fakeConfig } from './video-studio.fakes'

it('企业繁忙时延后同企业任务，空闲企业可执行', async () => {
  let finish!: () => void
  const pending = new Promise<void>(resolve => {
    finish = resolve
  })
  const runRender = jest.fn(async ({ generationId }: { generationId: string }) => {
    if (generationId === 'a') await pending
    return { generationId, skipped: false }
  })
  const processor = new VideoClipProcessor(
    { runRender } as never,
    fakeConfig({ VIDEO_CLIP_WORKERS: 2 }),
  )
  const moveToDelayed = jest.fn()
  const job = (generationId: string, workspace = 1) =>
    ({
      name: JobName.STUDIO_RENDER,
      token: 'job-token',
      moveToDelayed,
      data: {
        generationId,
        workspaceId: '00000000-0000-4000-8000-00000000000' + workspace,
        attempt: 1,
      },
    }) as never
  const first = processor.process(job('a'))
  await expect(processor.process(job('b'))).rejects.toBeInstanceOf(DelayedError)
  expect(moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'job-token')
  await expect(processor.process(job('c', 2))).resolves.toHaveProperty('generationId', 'c')
  finish()
  await first
  await expect(processor.process(job('b'))).resolves.toHaveProperty('generationId', 'b')
})
