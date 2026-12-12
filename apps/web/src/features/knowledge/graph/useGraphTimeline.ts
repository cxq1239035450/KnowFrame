/**
 * @file 知识图谱时间回放
 * @description 仅在用户开始回放后生成当前图的时间序列，停止、切换图谱或页签隐藏时释放定时器并恢复完整视图。
 */
import { useMemo, useSyncExternalStore } from 'react'
import type { Network } from './graph-model'
import { timelineSteps } from './graph-timelapse'

interface TimelinePlayer {
  total: number
  subscribe: (listener: () => void) => () => void
  getSnapshot: () => Network
  toggle: () => void
}

function countEntries(graph: Network): number {
  return graph.nodes.filter(node => node.entry).length
}

export function createTimelinePlayer(graph: Network, enabled: boolean): TimelinePlayer {
  const total = countEntries(graph)
  const listeners = new Set<() => void>()
  let current = graph
  let timer: ReturnType<typeof setInterval> | undefined

  function stop(): void {
    clearInterval(timer)
    timer = undefined
    current = graph
  }
  function notify(): void {
    for (const listener of listeners) listener()
  }
  function visibility(): void {
    if (document.hidden && timer !== undefined) {
      stop()
      notify()
    }
  }
  return {
    total,
    getSnapshot: () => current,
    subscribe(listener) {
      if (!listeners.size) globalThis.document?.addEventListener('visibilitychange', visibility)
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
        if (!listeners.size) {
          stop()
          globalThis.document?.removeEventListener('visibilitychange', visibility)
        }
      }
    },
    toggle() {
      if (!enabled || total < 2 || !listeners.size) return
      if (timer !== undefined) {
        stop()
        notify()
        return
      }
      const frames = timelineSteps(graph)
      let index = 0
      // 让小图逐条可读，同时把大图的总时长限制在约十秒。
      const delay = Math.min(650, Math.round(10500 / frames.length))
      current = frames[0]!
      timer = setInterval(() => {
        index++
        if (index === frames.length - 1) stop()
        else current = frames[index]!
        notify()
      }, delay)
      notify()
    },
  }
}

interface GraphTimeline {
  graph: Network
  total: number
  visible: number
  playing: boolean
  toggle: () => void
}

export function useGraphTimeline(source: Network, enabled: boolean): GraphTimeline {
  const player = useMemo(() => createTimelinePlayer(source, enabled), [source, enabled])
  const graph = useSyncExternalStore(player.subscribe, player.getSnapshot, player.getSnapshot)
  return {
    graph,
    playing: graph !== source,
    total: player.total,
    visible: graph === source ? player.total : countEntries(graph),
    toggle: player.toggle,
  }
}
