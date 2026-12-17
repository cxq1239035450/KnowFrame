/**
 * @file 分镜大屏编辑器
 * @description 以全屏深色模态窗组合分镜编辑工具栏、正文与素材工作区以及底部资源快捷条；选词绑定、跨镜同步改名与快捷键逻辑由 useShotEditorController 管理。
 */
import { ConfigProvider, Modal, theme } from 'antd'
import { useRef } from 'react'
import {
  type ShotEditorControllerProps,
  useShotEditorController,
} from '../hooks/useShotEditorController'
import { formatSec } from '../shots'
import { ShotEditorTools, ShotResourceStrip } from './ShotEditorTools'
import { ShotEditorWorkspace } from './ShotEditorWorkspace'
import type { ShotEditorHandle } from './ShotVisualEditor'
import '../shot-editor.css'

export type ShotEditorProps = ShotEditorControllerProps

export function ShotEditor(p: ShotEditorProps): React.JSX.Element | null {
  const editor = useRef<ShotEditorHandle>(null)
  const ctrl = useShotEditorController(p, editor)
  const { shot } = ctrl
  if (!shot) return null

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
        <div className="shot-editor-shell" onKeyDownCapture={ctrl.keydown}>
          <ShotEditorTools
            index={ctrl.index}
            count={p.shots.length}
            duration={`${formatSec(shot.startSec)} – ${formatSec(shot.endSec)}（共 ${ctrl.shotSeconds} 秒）`}
            limited={p.uploading}
            changeShot={ctrl.switchShot}
            enabled={ctrl.enabled}
            setEnabled={ctrl.setEnabled}
            fontSize={ctrl.fontSize}
            setFontSize={ctrl.setFontSize}
            onTemplate={p.disabled ? undefined : () => editor.current?.appendTemplate()}
            onSearch={() => editor.current?.search()}
            materialsOpen={ctrl.materials}
            onToggleMaterials={() => ctrl.setMaterials(!ctrl.materials)}
            onClose={p.onClose}
          />
          <ShotEditorWorkspace
            index={ctrl.index}
            shot={shot}
            bindBlocked={ctrl.bindBlocked}
            guide={ctrl.guide}
            editorRef={editor}
            disabled={p.disabled}
            uploading={p.uploading}
            catalog={ctrl.catalog}
            missing={ctrl.missing}
            active={ctrl.active}
            fontSize={ctrl.fontSize}
            highlight={ctrl.enabled}
            aside={ctrl.aside}
            panel={ctrl.panel}
            generationId={p.generationId}
            references={p.references}
            views={ctrl.views}
            onSelection={ctrl.setSelection}
            onOpenResource={ctrl.open}
            onLinkImage={ctrl.link}
            onLimit={ctrl.tooLong}
            onVisualChange={ctrl.changeVisual}
            onCaptionChange={ctrl.changeCaption}
            onSaveResource={ctrl.save}
            onRemoveResource={ctrl.removeResource}
            onInsertResource={ctrl.insertResource}
            onHideResource={ctrl.hide}
            onCloseMaterials={() => ctrl.setMaterials(false)}
          />
          <ShotResourceStrip
            resources={ctrl.catalog}
            active={ctrl.active}
            images={p.references}
            disabled={p.disabled}
            selection={ctrl.selection}
            size={shot.visual.length}
            onOpen={ctrl.open}
          />
        </div>
      </Modal>
    </ConfigProvider>
  )
}
