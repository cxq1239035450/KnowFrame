/**
 * @file 工作台操作面板
 * @description 在生成工作台内以大尺寸抽屉承载脚本和镜头生成工具，返回画布后可按版本简单合成。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Drawer, Segmented } from 'antd'
import { GenerationPanel } from '../components/GenerationPanel'
import { ProductionVideoPanel } from '../components/ProductionVideoPanel'
import {
  isProductionStage,
  panelSection,
  type CanvasPanelSection,
  type CanvasPanelTarget,
} from './canvas-panel'

const SECTIONS: { label: string; value: CanvasPanelSection }[] = [
  { label: '脚本', value: 'script' },
  { label: '视频生成', value: 'clips' },
]

const SECTION_VIEW: Record<CanvasPanelSection, CanvasPanelTarget['view']> = {
  script: 'script',
  clips: 'review',
}

interface CanvasPanelProps {
  generation: VideoGeneration
  target?: CanvasPanelTarget
  onChange: (target: CanvasPanelTarget) => void
  onClose: () => void
}

export function CanvasPanel({
  generation: g,
  target,
  onChange,
  onClose,
}: CanvasPanelProps): React.JSX.Element {
  const view = target?.view
  return (
    <Drawer
      open={Boolean(target)}
      onClose={onClose}
      size="88%"
      destroyOnHidden
      title={
        <Segmented
          value={view ? panelSection(view) : undefined}
          options={SECTIONS}
          onChange={section => onChange({ view: SECTION_VIEW[section] })}
        />
      }
      styles={{ body: { background: '#f5f7fb' } }}
    >
      {view === 'script' && <GenerationPanel generationId={g.id} />}
      {view && isProductionStage(view) && (
        <ProductionVideoPanel
          key={view}
          generation={g}
          initialStage={view}
          onEdit={onClose}
          onBackToScript={() => onChange({ view: 'script' })}
        />
      )}
    </Drawer>
  )
}
