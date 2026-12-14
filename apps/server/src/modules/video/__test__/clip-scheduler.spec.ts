/**
 * @file 片段调度测试
 * @description 模拟并发、失败和恢复，确保依赖和计费顺序不被异步完成顺序改变。
 */
import { continuityPrompt } from '../clips/smart-segments'
import { VideoClipStatus as Status, applyDirection, productDirection } from '@knowframe/shared'
import { scheduleClips } from '../clips/clip-scheduler'

const step = (id: string, previousClipId?: string, status: Status = Status.PENDING) => ({
  id,
  request: { previousClipId },
  status,
})

it('工业模板只影响显式选用的片段，章节开头不带入上一场景', () => {
  const shots = [
    { startSec: 0, endSec: 10, caption: '', visual: '前段画面' },
    { startSec: 10, endSec: 20, caption: '', visual: '新场景', startNewGroup: true },
  ]
  const segment = { shotIndex: 1, startSec: 10, endSec: 20 }
  const prompt = continuityPrompt(shots, segment, applyDirection('展示', productDirection))
  expect(prompt).toContain('产品结构')
  expect(prompt).not.toMatch(/前段画面|服饰/)
  expect(continuityPrompt(shots, segment, '展示')).toContain('前段画面')
})
it('可跨章节并行，尾帧依赖等待，乱序返回后还原时间轴', async () => {
  const steps = [step('a'), step('b', 'a'), step('c'), step('d', 'c')]
  const order: string[] = []
  let release!: () => void
  const wait = new Promise<void>(resolve => {
    release = resolve
  })
  const result = await scheduleClips(steps, 2, async (item, previous) => {
    order.push(item.id)
    expect(previous).toBe(item.request.previousClipId)
    if (item.id === 'a') await wait
    if (item.id === 'd') release()
    return item.id
  })
  expect(order).toEqual(['a', 'c', 'd', 'b'])
  expect(result).toEqual(['a', 'b', 'c', 'd'])
})
it('恢复失败不新提交，恢复成功才能继续', async () => {
  const steps = [step('a'), step('b', undefined, Status.RUNNING)]
  const run = jest
    .fn(async (item: { id: string }) => item.id)
    .mockRejectedValueOnce(new Error('待核对'))
  await expect(scheduleClips(steps, 2, run)).rejects.toThrow('待核对')
  expect(run).toHaveBeenCalledTimes(1)
  expect(await scheduleClips(steps, 2, run)).toEqual(['a', 'b'])
  expect(run.mock.calls.map(([s]) => s.id)).toEqual(['b', 'b', 'a'])
})
it('失败不派发新段，等待进行中的收尾', async () => {
  const order: string[] = []
  await expect(
    scheduleClips([step('a'), step('b'), step('c')], 2, async item => {
      if (item.id === 'a') throw new Error('失败')
      await Promise.resolve()
      order.push(item.id)
    }),
  ).rejects.toThrow('失败')
  expect(order).toEqual(['b'])
})
it('无效依赖在任何提交前报错', async () => {
  const run = jest.fn()
  await expect(scheduleClips([step('a'), step('b', 'missing')], 2, run)).rejects.toThrow('依赖')
  expect(run).not.toHaveBeenCalled()
})
