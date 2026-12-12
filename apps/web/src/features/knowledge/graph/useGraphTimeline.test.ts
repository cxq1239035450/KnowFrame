/**
 * @file 知识图谱时间回放定时测试
 * @description 模拟画布订阅、启动、停止与切换，验证播放顺序、结束时完整恢复以及不残留定时器。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXAMPLE_ENTRIES, EXAMPLE_NAMES } from './graph-example'
import { buildNetwork } from './graph-model'
import { createTimelinePlayer } from './useGraphTimeline'

const source = buildNetwork(EXAMPLE_ENTRIES.slice(0, 3), EXAMPLE_NAMES, ['kind'])

describe('知识图谱时间回放控制', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('立即出现首条数据，每个间隔推进一次，结束还原完整图谱', () => {
    const player = createTimelinePlayer(source, true)
    const changed = vi.fn()
    const unsubscribe = player.subscribe(changed)
    expect(player.total).toBe(3)
    expect(player.getSnapshot()).toBe(source)
    player.toggle()
    expect(player.getSnapshot().byId.has('0')).toBe(true)
    expect(player.getSnapshot().byId.has('1')).toBe(false)
    vi.advanceTimersByTime(650)
    expect(player.getSnapshot().byId.has('1')).toBe(true)
    expect(player.getSnapshot().byId.has('2')).toBe(false)
    vi.advanceTimersByTime(650)
    expect(player.getSnapshot()).toBe(source)
    expect(changed).toHaveBeenCalledTimes(3)
    expect(vi.getTimerCount()).toBe(0)
    unsubscribe()
  })

  it('切到后台停止播放，完整图谱不再推进', () => {
    const page = Object.assign(new EventTarget(), { hidden: false })
    vi.stubGlobal('document', page)
    const player = createTimelinePlayer(source, true)
    const unsubscribe = player.subscribe(vi.fn())
    player.toggle()
    page.hidden = true
    page.dispatchEvent(new Event('visibilitychange'))
    expect(player.getSnapshot()).toBe(source)
    expect(vi.getTimerCount()).toBe(0)
    unsubscribe()
  })

  it('手动停止或卸载后立即回到完整图，再次播放不会叠加计时', () => {
    const player = createTimelinePlayer(source, true)
    const changed = vi.fn()
    const unsubscribe = player.subscribe(changed)
    player.toggle()
    player.toggle()
    expect(player.getSnapshot()).toBe(source)
    expect(vi.getTimerCount()).toBe(0)
    player.toggle()
    expect(vi.getTimerCount()).toBe(1)
    unsubscribe()
    expect(vi.getTimerCount()).toBe(0)
    expect(player.getSnapshot()).toBe(source)
    vi.advanceTimersByTime(10000)
    expect(changed).toHaveBeenCalledTimes(3)
  })

  it('禁用动效或不足两条时不创建定时器', () => {
    const single = buildNetwork(EXAMPLE_ENTRIES.slice(0, 1), EXAMPLE_NAMES, ['kind'])
    for (const player of [
      createTimelinePlayer(source, false),
      createTimelinePlayer(single, true),
    ]) {
      const changed = vi.fn()
      const unsubscribe = player.subscribe(changed)
      player.toggle()
      expect(vi.getTimerCount()).toBe(0)
      expect(changed).not.toHaveBeenCalled()
      unsubscribe()
    }
  })

  it('大图按批次推进，在约十秒内回到原图', () => {
    const records = Array.from({ length: 160 }, (_, id) => ({
      ...EXAMPLE_ENTRIES[0]!,
      id: String(id),
    }))
    const graph = buildNetwork(records, EXAMPLE_NAMES, [])
    const player = createTimelinePlayer(graph, true)
    const unsubscribe = player.subscribe(vi.fn())
    player.toggle()
    vi.advanceTimersByTime(350)
    expect(player.getSnapshot().nodes).toHaveLength(11)
    vi.advanceTimersByTime(10000)
    expect(player.getSnapshot()).toBe(graph)
    expect(vi.getTimerCount()).toBe(0)
    unsubscribe()
  })
})
