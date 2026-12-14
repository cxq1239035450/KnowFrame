/**
 * @file 大屏分镜正文与侧栏工作区
 * @description 组合大屏分镜的首帧/衔接提示、本镜字幕草稿输入框、画面运镜高亮编辑器，以及右侧资源关联或图片素材侧栏。
 */
import {
  VIDEO_MAX_CAPTION,
  VideoContinuation,
  type VideoClipSegment,
  type VideoReferenceImage,
  type VideoShot,
  type VideoShotResource,
} from '@knowframe/shared'
import { Flex, Input } from 'antd'
import type { RefObject } from 'react'
import type { useProductViews } from '../api/product-views.api'
import { coversShot, firstFrameNotice } from '../clip-segments'
import type { ShotPanelState } from '../shot-editor-state'
import { ShotMaterialsAside } from './ShotMaterialsAside'
import { ShotResourcePanel } from './ShotResourcePanel'
import { ShotVisualEditor, type ShotEditorHandle } from './ShotVisualEditor'

interface Props {
  index: number
  shot: VideoShot
  firstSegment: VideoClipSegment | undefined
  firstFrameOnly: boolean
  guide: VideoShot['entryGuide']
  editorRef: RefObject<ShotEditorHandle | null>
  disabled: boolean
  uploading: boolean
  catalog: VideoShotResource[]
  missing: Set<string>
  active: Set<string>
  fontSize: number
  highlight: boolean
  aside: 'resource' | 'materials' | null
  panel: ShotPanelState | undefined
  generationId: string
  references: VideoReferenceImage[]
  views: ReturnType<typeof useProductViews>
  onSelection: (text: string) => void
  onOpenResource: (name?: string) => void
  onLinkImage: (imageId: string) => void
  onLimit: () => void
  onVisualChange: (visual: string) => void
  onCaptionChange: (caption: string) => void
  onSaveResource: (resource: VideoShotResource, prev?: string) => void
  onRemoveResource: (name: string) => void
  onInsertResource: (name: string) => void
  onHideResource: () => void
  onCloseMaterials: () => void
}

export function ShotEditorWorkspace({
  index,
  shot,
  firstSegment,
  firstFrameOnly,
  guide,
  editorRef,
  disabled,
  uploading,
  catalog,
  missing,
  active,
  fontSize,
  highlight,
  aside,
  panel,
  generationId,
  references,
  views,
  onSelection,
  onOpenResource,
  onLinkImage,
  onLimit,
  onVisualChange,
  onCaptionChange,
  onSaveResource,
  onRemoveResource,
  onInsertResource,
  onHideResource,
  onCloseMaterials,
}: Props): React.JSX.Element {
  return (
    <div className="shot-editor-main">
      <div className="shot-editor-body">
        {firstFrameOnly && firstSegment && coversShot(firstSegment, index) && (
          <div className="shot-mode-hint">
            {firstFrameNotice(firstSegment)}需要使用关联文件时，请切换为参考图优先。
          </div>
        )}
        {guide && guide !== VideoContinuation.CONTEXT && (
          <div className="shot-mode-hint">
            本段仅发送指定起始画面。要使用关联图片，请在片段衔接中改为末帧参考或独立画面。
          </div>
        )}
        <Flex align="center" gap={8} style={{ padding: '6px 12px 0' }}>
          <span style={{ fontSize: 12, opacity: 0.78, whiteSpace: 'nowrap' }}>本镜字幕草稿</span>
          <Input
            size="small"
            aria-label="本镜字幕草稿"
            value={shot.caption}
            disabled={disabled}
            showCount
            maxLength={VIDEO_MAX_CAPTION}
            placeholder="对照本镜时长编写字幕或旁白草稿（剪辑页仍可单独微调）"
            onChange={e => onCaptionChange(e.target.value)}
          />
        </Flex>
        <ShotVisualEditor
          key={index}
          ref={editorRef}
          value={shot.visual}
          disabled={disabled}
          resources={catalog}
          missing={missing}
          fontSize={fontSize}
          highlight={highlight}
          onSelection={onSelection}
          onOpen={onOpenResource}
          onLimit={onLimit}
          onChange={onVisualChange}
        />
      </div>
      {aside === 'resource' && panel && (
        <aside aria-label="管理文件关联" className="shot-file-aside">
          <ShotResourcePanel
            key={JSON.stringify(panel)}
            generationId={generationId}
            references={references}
            resources={catalog}
            {...panel}
            disabled={disabled}
            onSave={onSaveResource}
            onRemove={onRemoveResource}
            onInsert={onInsertResource}
            onClose={onHideResource}
          />
        </aside>
      )}
      {aside === 'materials' && (
        <aside aria-label="图片素材" className="shot-file-aside">
          <ShotMaterialsAside
            generationId={generationId}
            references={references}
            resources={catalog}
            active={active}
            views={views}
            disabled={disabled}
            locked={uploading}
            onLink={onLinkImage}
            onOpen={onOpenResource}
            onInsert={name => editorRef.current?.insert(name)}
            onClose={onCloseMaterials}
          />
        </aside>
      )}
    </div>
  )
}
