/**
 * @file 画布参考视频关联状态
 * @description 按企业、任务和分段时间范围隔离，分段重排后不把旧选区套到不同的镜头组合。
 */
import { App } from 'antd'
import { useState } from 'react'
import { useWorkspace } from '@/lib/workspace-context'
import type { CanvasSegment } from './canvas-segments'
import type { CanvasSurface } from './canvas-surface'
import { bindingKey, readBindings, type VideoBinding } from './video-binding'

interface CanvasReferences extends CanvasSurface {
  target?: CanvasSegment
  close: () => void
  save: (binding?: VideoBinding) => void
}

export function useCanvasReferences(
  generationId: string,
  segments: CanvasSegment[],
): CanvasReferences {
  const { current } = useWorkspace()
  const { message } = App.useApp()
  const storageKey = 'knowframe:video-reference:' + current.id + ':' + generationId
  const [record, setRecord] = useState(() => {
    try {
      return readBindings(localStorage.getItem(storageKey))
    } catch {
      return {}
    }
  })
  const [key, setKey] = useState<string>()
  const target = segments.find(s => bindingKey(s) === key)
  const bindings = new Map<string, VideoBinding>()
  for (const segment of segments) {
    const value = record[bindingKey(segment)]
    if (value && value.shotIndices.every(i => segment.shots.some(s => s.index === i)))
      bindings.set(segment.key, value)
  }
  const close = (): void => setKey(undefined)
  const save = (binding?: VideoBinding): void => {
    if (!target) return
    const next = { ...record }
    if (binding) next[bindingKey(target)] = binding
    else delete next[bindingKey(target)]
    setRecord(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
      message.success(binding ? '参考已关联到 ' + target.label : '已解除视频参考')
    } catch {
      message.warning('浏览器存储不可用，参考关联仅在当前页面有效')
    }
    close()
  }
  return { target, bindings, configure: segment => setKey(bindingKey(segment)), close, save }
}
