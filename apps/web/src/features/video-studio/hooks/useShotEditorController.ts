/**
 * @file 分镜大屏编辑器交互控制器 Hook
 * @description 管理分镜大屏编辑器的镜头切换、窄屏素材侧栏自适应、选词资源绑定、跨多镜同步改名二次确认以及快捷键拦截（Esc / Alt+左右方向键 / Ctrl+F）。
 */
import {
  findVideoResourceMentions,
  syncShotResources,
  VIDEO_MAX_SHOT_VISUAL,
  videoResourceCatalog,
  type VideoClipSegment,
  type VideoReferenceImage,
  type VideoShotResource,
} from '@knowframe/shared'
import { App } from 'antd'
import { type KeyboardEvent, type RefObject, useEffect, useMemo, useState } from 'react'
import { useProductViews } from '../api/product-views.api'
import { coversShot } from '../clip-segments'
import type { ShotEditorHandle } from '../components/ShotVisualEditor'
import { FIRST_SEGMENT_REFERENCE_BLOCKED } from '../first-frame-guard'
import {
  linkResourcePanel,
  openResourcePanel,
  type ShotPanelState,
  visibleAside,
} from '../shot-editor-state'
import { saveResourceBinding } from '../shot-resources'
import { chainShots, type ShotDraft, updateShot } from '../shots'

export interface ShotEditorControllerProps {
  shots: ShotDraft[]
  initialIndex: number
  initialResource?: string
  generationId: string
  references: VideoReferenceImage[]
  durationSec: number
  onChange: (shots: ShotDraft[]) => void
  disabled: boolean
  uploading: boolean
  segments: VideoClipSegment[]
  firstFrameOnly: boolean
  onClose: () => void
}

function narrowQuery(): MediaQueryList | undefined {
  return typeof window === 'undefined' ? undefined : window.matchMedia?.('(max-width: 860px)')
}

export function useShotEditorController(
  p: ShotEditorControllerProps,
  editor: RefObject<ShotEditorHandle | null>,
) {
  const { message, modal } = App.useApp()
  const [index, setIndex] = useState(p.initialIndex)
  const [enabled, setEnabled] = useState(true)
  const [fontSize, setFontSize] = useState(14)
  const [selection, setSelection] = useState('')
  const [panel, setPanel] = useState<ShotPanelState | undefined>(
    p.initialResource ? { selectedName: p.initialResource, selectionText: '' } : undefined,
  )
  const [materials, setMaterials] = useState(() => !narrowQuery()?.matches)

  useEffect(() => {
    const query = narrowQuery()
    if (!query) return
    const sync = (event: MediaQueryListEvent): void => setMaterials(!event.matches)
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  const views = useProductViews(p.generationId, false)
  const catalog = useMemo(() => videoResourceCatalog(p.shots), [p.shots])
  const missing = useMemo(
    () =>
      new Set(
        catalog
          .filter(item => !p.references.some(img => img.id === item.imageId))
          .map(item => item.imageId),
      ),
    [catalog, p.references],
  )
  const guide =
    p.shots[p.segments.find(item => coversShot(item, index))?.shotIndex ?? -1]?.entryGuide
  const chained = chainShots(p.shots, p.durationSec)
  const shot = chained[index]
  const shotSeconds = shot ? Math.round((shot.endSec - shot.startSec) * 10) / 10 : 0
  const firstSegment = p.segments[0]
  const bindBlocked = Boolean(p.firstFrameOnly && firstSegment && coversShot(firstSegment, index))
  const aside = visibleAside(panel, materials)
  const active = new Set(
    shot ? findVideoResourceMentions(shot.visual, catalog).map(hit => hit.resource.name) : [],
  )

  const rejectBinding = (): void => {
    void message.warning({ key: 'first-frame-binding', content: FIRST_SEGMENT_REFERENCE_BLOCKED })
  }
  const tooLong = (): void => {
    void message.warning({
      key: 'visual-length',
      content: '单个分镜最多 ' + VIDEO_MAX_SHOT_VISUAL + ' 字，本次修改未生效。',
    })
  }
  const hide = (): void => {
    setPanel(undefined)
    editor.current?.focus()
  }
  const open = (name?: string): void => {
    if (p.uploading) return
    if (bindBlocked && !catalog.some(item => item.name === name)) return rejectBinding()
    setPanel(openResourcePanel(catalog, name, selection))
  }
  const link = (imageId: string): void => {
    if (p.uploading) return
    if (bindBlocked) return rejectBinding()
    setPanel(linkResourcePanel(imageId, selection))
  }
  const switchShot = (offset: number): void => {
    if (p.uploading || index + offset < 0 || index + offset >= p.shots.length) return
    setSelection('')
    setPanel(undefined)
    setIndex(index + offset)
  }
  const applySave = (resource: VideoShotResource, prev?: string): void => {
    const shots = saveResourceBinding(
      p.shots,
      index,
      resource,
      prev,
      editor.current?.selection().to,
    )
    if (!shots) return tooLong()
    p.onChange(shots)
    hide()
  }
  const save = (resource: VideoShotResource, prev?: string): void => {
    if (p.disabled) return
    if (bindBlocked && !prev) return rejectBinding()
    if (prev && prev !== resource.name) {
      const otherMentions = p.shots.filter(
        (item, i) =>
          i !== index &&
          findVideoResourceMentions(item.visual, catalog).some(hit => hit.resource.name === prev),
      ).length
      if (otherMentions > 0) {
        modal.confirm({
          title: `同步更新其他 ${otherMentions} 个分镜中的「${prev}」？`,
          content: `确认后会将全片分镜正文中引用的「${prev}」统一替换为「${resource.name}」。`,
          okText: '确认同步改名',
          cancelText: '取消',
          onOk: () => applySave(resource, prev),
        })
        return
      }
    }
    applySave(resource, prev)
  }
  const removeResource = (name: string): void => {
    p.onChange(
      syncShotResources(
        p.shots,
        catalog.filter(r => r.name !== name),
      ),
    )
    hide()
  }
  const insertResource = (name: string): void => {
    editor.current?.insert(name)
    hide()
  }
  const changeVisual = (visual: string): void => p.onChange(updateShot(p.shots, index, { visual }))
  const changeCaption = (caption: string): void =>
    p.onChange(updateShot(p.shots, index, { caption }))

  const keydown = (e: KeyboardEvent): void => {
    if (
      e.nativeEvent.isComposing ||
      (e.target instanceof Node && !e.currentTarget.contains(e.target))
    )
      return
    if (e.key === 'Escape') {
      if (e.target instanceof Element && e.target.closest('[aria-expanded="true"]')) return
      if (!p.uploading) {
        if (panel) hide()
        else if (!editor.current?.dismissSearch()) p.onClose()
      }
    } else if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      switchShot(e.key === 'ArrowRight' ? 1 : -1)
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      editor.current?.search()
    } else return
    e.preventDefault()
    e.stopPropagation()
  }

  return {
    index,
    enabled,
    setEnabled,
    fontSize,
    setFontSize,
    selection,
    setSelection,
    panel,
    materials,
    setMaterials,
    views,
    catalog,
    missing,
    guide,
    shot,
    shotSeconds,
    bindBlocked,
    aside,
    active,
    tooLong,
    hide,
    open,
    link,
    switchShot,
    save,
    removeResource,
    insertResource,
    changeVisual,
    changeCaption,
    keydown,
  }
}
