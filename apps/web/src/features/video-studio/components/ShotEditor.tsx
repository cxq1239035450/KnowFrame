/**
 * @file 分镜大屏编辑器
 * @description 直接编辑分镜画面与本镜字幕草稿，显示起止时间与本镜时长，右侧常驻展示参考图与产品设定图。跨多镜重命名已关联资源前二次确认，避免误改其他分镜正文。首帧起拍时第 1 段的分镜不能新增参考图绑定（服务端会丢弃），已有绑定仍可查看与解除。
 */
import {
  findVideoResourceMentions,
  videoResourceCatalog,
  syncShotResources,
  VIDEO_MAX_SHOT_VISUAL,
  type VideoReferenceImage,
  type VideoClipSegment,
  type VideoShotResource,
} from '@knowframe/shared'
import { App, ConfigProvider, Modal, theme } from 'antd'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useProductViews } from '../api/product-views.api'
import {
  linkResourcePanel,
  openResourcePanel,
  visibleAside,
  type ShotPanelState,
} from '../shot-editor-state'
import { saveResourceBinding } from '../shot-resources'
import { coversShot } from '../clip-segments'
import { FIRST_SEGMENT_REFERENCE_BLOCKED } from '../first-frame-guard'
import { chainShots, formatSec, updateShot, type ShotDraft } from '../shots'
import { ShotEditorTools, ShotResourceStrip } from './ShotEditorTools'
import { ShotEditorWorkspace } from './ShotEditorWorkspace'
import type { ShotEditorHandle } from './ShotVisualEditor'
import '../shot-editor.css'

export interface ShotEditorProps {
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

export function ShotEditor(p: ShotEditorProps): React.JSX.Element | null {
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
  const editor = useRef<ShotEditorHandle>(null)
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
  if (!shot) return null
  const shotSeconds = Math.round((shot.endSec - shot.startSec) * 10) / 10
  const firstSegment = p.segments[0]
  const bindBlocked = Boolean(p.firstFrameOnly && firstSegment && coversShot(firstSegment, index))
  const rejectBinding = (): void => {
    void message.warning({ key: 'first-frame-binding', content: FIRST_SEGMENT_REFERENCE_BLOCKED })
  }
  const aside = visibleAside(panel, materials)
  const active = new Set(
    findVideoResourceMentions(shot.visual, catalog).map(hit => hit.resource.name),
  )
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
  return (
    <ConfigProvider
      theme={{
        inherit: false,
        algorithm: theme.darkAlgorithm,
        token: {
          colorPrimary: '#8064ff',
          colorBgContainer: '#2a2a37',
          colorBgElevated: '#242431',
          colorText: '#eeeeF5',
          borderRadius: 6,
        },
      }}
    >
      <Modal
        open
        title={null}
        footer={null}
        keyboard={false}
        closable={false}
        mask={{ closable: false }}
        width="100vw"
        className="shot-editor-dialog"
        aria-label="大屏编辑分镜"
        afterOpenChange={opened => {
          if (opened) editor.current?.focus()
        }}
      >
        <div className="shot-editor-shell" onKeyDownCapture={keydown}>
          <ShotEditorTools
            index={index}
            count={p.shots.length}
            duration={`${formatSec(shot.startSec)} – ${formatSec(shot.endSec)}（共 ${shotSeconds} 秒）`}
            limited={p.uploading}
            changeShot={switchShot}
            enabled={enabled}
            setEnabled={setEnabled}
            fontSize={fontSize}
            setFontSize={setFontSize}
            onTemplate={p.disabled ? undefined : () => editor.current?.appendTemplate()}
            onSearch={() => editor.current?.search()}
            materialsOpen={materials}
            onToggleMaterials={() => setMaterials(!materials)}
            onClose={p.onClose}
          />
          <ShotEditorWorkspace
            index={index}
            shot={shot}
            bindBlocked={bindBlocked}
            guide={guide}
            editorRef={editor}
            disabled={p.disabled}
            uploading={p.uploading}
            catalog={catalog}
            missing={missing}
            active={active}
            fontSize={fontSize}
            highlight={enabled}
            aside={aside}
            panel={panel}
            generationId={p.generationId}
            references={p.references}
            views={views}
            onSelection={setSelection}
            onOpenResource={open}
            onLinkImage={link}
            onLimit={tooLong}
            onVisualChange={visual => p.onChange(updateShot(p.shots, index, { visual }))}
            onCaptionChange={caption => p.onChange(updateShot(p.shots, index, { caption }))}
            onSaveResource={save}
            onRemoveResource={name => {
              p.onChange(
                syncShotResources(
                  p.shots,
                  catalog.filter(r => r.name !== name),
                ),
              )
              hide()
            }}
            onInsertResource={name => {
              editor.current?.insert(name)
              hide()
            }}
            onHideResource={hide}
            onCloseMaterials={() => setMaterials(false)}
          />
          <ShotResourceStrip
            resources={catalog}
            active={active}
            images={p.references}
            disabled={p.disabled}
            selection={selection}
            size={shot.visual.length}
            onOpen={open}
          />
        </div>
      </Modal>
    </ConfigProvider>
  )
}
