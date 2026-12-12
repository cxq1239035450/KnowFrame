/**
 * @file AntV G6 知识图谱画布
 * @description 协调实时力导向布局、聚焦、标签和视口缩放。切换筛选时继承已有节点坐标，销毁前停止所有动效。
 */
import {
  Graph,
  CanvasEvent,
  GraphEvent,
  NodeEvent,
  type IElementEvent,
  type ElementDatum,
} from '@antv/g6'
import { highlightStates, toGraphData } from './g6-data'
import { compareLabels, createGraphLabels } from './g6-labels'
import { createGraphMotion } from './g6-motion'
import { createGraphZoom } from './g6-zoom'
import { CAMERA_DURATION } from './graph-motion'
import type { Network } from './graph-model'
import type { GraphPreferences } from './graph-preferences'

interface Frame {
  network: Network
  prefs: GraphPreferences
  width: number
  height: number
  motion: boolean
}
interface Actions {
  select: (id?: string) => void
  hover: (id?: string) => void
  open: (id: string) => void
  zoom: (value: number) => void
  fail: () => void
  ready: () => void
}
export interface Surface {
  update: (frame: Frame, mode?: 'reset' | 'replay') => void
  highlight: (id?: string, reveal?: boolean) => void
  zoom: (factor: number) => void
  destroy: () => void
}
export function createSurface(
  container: HTMLDivElement,
  layer: HTMLDivElement,
  actions: Actions,
): Surface {
  let labelNetwork: Network | undefined
  const chart = new Graph({
    container,
    width: container.clientWidth,
    height: container.clientHeight,
    animation: false,
    zoomRange: [0.3, 4],
    padding: 28,
    node: {
      type: 'circle',
      animation: {
        enter: 'fade',
        exit: 'fade',
        update: [{ fields: ['x', 'y', 'opacity'] }],
        state: [{ fields: ['fill', 'opacity'], duration: 155, easing: 'ease-out' }],
      },
      state: {
        pointed: {
          fill: '#8465cc',
          opacity: 1,
          halo: false,
          labelFontWeight: 600,
          zIndex: 3,
        },
        nearby: { opacity: 1, zIndex: 2 },
        muted: { opacity: 0.48 },
      },
    },
    edge: {
      type: 'line',
      animation: {
        enter: 'fade',
        exit: false,
        update: false,
        state: [{ fields: ['stroke', 'opacity'], duration: 155, easing: 'ease-out' }],
      },
      state: {
        lit: { stroke: '#9984cf', opacity: 1, zIndex: 1 },
        muted: { opacity: 0.28 },
      },
    },
    behaviors: [
      'drag-canvas',
      { type: 'drag-element', animation: false },
      {
        type: 'auto-adapt-label',
        padding: 2,
        throttle: 50,
        // 拖放可能让原本分开的短标题相遇，小图也要在最后一帧重新避让。
        enable: () => !motion.moving(),
        // G6 的 sortNode 批量取数会改变比较顺序，sort 按传入的两个元素分别取数。
        sort: (a: ElementDatum, b: ElementDatum) =>
          compareLabels(labelNetwork, active, a.id ?? '', b.id ?? ''),
      },
    ],
  })
  const labels = createGraphLabels(chart, actions.fail)
  const motion = createGraphMotion(chart, container, layer, actions.fail)
  chart.on(NodeEvent.CLICK, (e: IElementEvent) => actions.select(e.target.id))
  chart.on(NodeEvent.DBLCLICK, (e: IElementEvent) => actions.open(e.target.id))
  chart.on(NodeEvent.POINTER_ENTER, (e: IElementEvent) => {
    if (!motion.dragging()) actions.hover(e.target.id)
  })
  chart.on(NodeEvent.POINTER_LEAVE, () => {
    if (!motion.dragging()) actions.hover()
  })
  chart.on(NodeEvent.DRAG_START, (e: IElementEvent) => actions.hover(e.target.id))
  chart.on(NodeEvent.DRAG_END, () => actions.hover())
  chart.on(CanvasEvent.CLICK, () => actions.select())

  let last: Frame | undefined
  const wheel = createGraphZoom(chart, container, () => !!last?.motion, actions.fail)
  let closed = false
  let active: string | undefined
  let pending = Promise.resolve()
  let latestUpdate = 0
  let latestMark = 0
  let applied: Record<string, string[]> = {}
  const camera = () => (last?.motion ? { duration: CAMERA_DURATION, easing: 'ease-out' } : false)
  const schedule = (work: () => Promise<void>): void => {
    pending = pending
      .then(async () => {
        if (!closed) await work()
      })
      .catch(() => {
        if (!closed) actions.fail()
      })
  }
  async function mark(): Promise<void> {
    if (!last || closed) return
    const next = highlightStates(last.network, active)
    const changed: Record<string, string[]> = {}
    for (const [id, states] of Object.entries(next)) {
      if (applied[id]?.[0] !== states[0]) changed[id] = states
    }
    labels.highlight(active)
    motion.highlight(active)
    if (Object.keys(changed).length)
      await chart.setElementState(
        changed,
        last.motion && !motion.moving() && chart.getZoom() >= last.prefs.textFade / 100,
      )
    applied = next
  }
  return {
    update(frame, mode) {
      const request = ++latestUpdate
      wheel.stop()
      motion.interrupt()
      schedule(async () => {
        if (request !== latestUpdate) return
        const { network, prefs, width, height } = frame
        const moved =
          mode === 'reset' ||
          !last ||
          width !== last.width ||
          height !== last.height ||
          network !== last.network ||
          prefs.linkStrength !== last.prefs.linkStrength ||
          prefs.repulsion !== last.prefs.repulsion ||
          prefs.distance !== last.prefs.distance ||
          prefs.gravity !== last.prefs.gravity
        labelNetwork = network
        const data = toGraphData(network, width, height, prefs)
        const live = frame.motion && !prefs.ambient
        const restart = mode === 'reset' || (live && mode === 'replay')
        const resized = last && (width !== last.width || height !== last.height)
        for (const node of data.nodes ?? []) {
          if (last && !restart && !resized && (!moved || live) && last.network.byId.has(node.id)) {
            const [x, y] = chart.getElementPosition(node.id)
            node.style = { ...node.style, x, y }
          } else if (live && (moved || restart)) {
            const x = width / 2 + (Number(node.style?.x) - width / 2) * 0.48
            const y = height / 2 + (Number(node.style?.y) - height / 2) * 0.48
            node.style = { ...node.style, x, y }
          }
        }
        if (last && (restart || resized || (moved && !live))) {
          chart.resize(width, height)
          await chart.zoomTo(1, false)
          await chart.translateTo([0, 0], false)
        }
        await motion.render(data, frame, !last || mode === 'replay', moved, actions.ready)
        if (closed) return
        applied = {}
        // G6 在初始化视口时已发出一次变换事件，此时 getZoom 尚不可用。
        if (!last && !closed) {
          chart.on(GraphEvent.AFTER_TRANSFORM, () => {
            if (!closed) actions.zoom(chart.getZoom())
          })
          actions.zoom(chart.getZoom())
        }
        last = frame
        labels.update(network, prefs)
        await mark()
      })
    },
    highlight(id, reveal) {
      if (id === active && !reveal) return
      active = id
      const request = ++latestMark
      schedule(async () => {
        if (request !== latestMark) return
        await mark()
        if (closed || !reveal || !id || !last?.network.byId.has(id) || id !== active) return
        const [x, y] = chart.getViewportByCanvas(chart.getElementPosition(id))
        if (x === undefined || y === undefined) return
        if (x < 20 || x > last.width - 20 || y < 35 || y > last.height - 45)
          await chart.focusElement(id, camera())
      })
    },
    zoom(factor) {
      wheel.stop()
      schedule(async () => {
        if (last) await chart.zoomBy(factor, camera())
      })
    },
    destroy() {
      closed = true
      wheel.destroy()
      labels.destroy()
      motion.destroy()
      void pending.finally(() => chart.destroy())
    },
  }
}
