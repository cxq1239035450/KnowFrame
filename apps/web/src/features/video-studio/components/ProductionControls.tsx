/**
 * @file 视频生成操作栏
 * @description 视频生成操作栏统一处理审核、分镜、生成计划与进度入口。审核与素材变更互斥，确认计划后才会生成；只差生成前审核时另给出“跳过审核，直接生成”的次要入口。工作台完成后返回合成预览，独立页面可进入剪辑。
 */
import { useCanvasSurface } from '../canvas/canvas-surface'
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { App, Button, Flex, Tooltip, Typography } from 'antd'
import type { ReactNode } from 'react'
import {
  canSkipReview,
  nextProductionAction,
  type ProductionControlsState,
  reviewFirst,
} from '../production-next-action'

export function ProductionControls(
  p: ProductionControlsState & { extra?: ReactNode },
): React.JSX.Element {
  const { stage, move } = p
  const { modal } = App.useApp()
  const canvas = useCanvasSurface()
  const next = nextProductionAction({ ...p, simpleCompose: Boolean(canvas) })
  const running = p.checking || p.generating || p.composing
  const reviewDisabled = p.locked || Boolean(p.reviewBlock)
  return (
    <div className="production-controls">
      <div role="status">
        <strong>{next.title}</strong>
        <div>{next.hint}</div>
        {p.status && <Typography.Text type="secondary">{p.status}</Typography.Text>}
      </div>
      <Flex gap={8} align="center" wrap>
        {p.extra}
        {!running && stage === 'assets' && p.block?.stage === 'assets' && (
          <Button onClick={() => move('story')}>先编辑分镜</Button>
        )}
        {!running && stage === 'story' && p.block?.stage !== 'assets' && (
          <Button icon={<ArrowLeftOutlined />} onClick={() => move('assets')}>
            返回素材
          </Button>
        )}
        {!running && stage === 'story' && !p.block && !p.current && !p.reviewFailed && (
          <Tooltip title={p.reviewBlock}>
            <Button disabled={reviewDisabled} onClick={p.onReview}>
              跳过素材拓展，直接审核
            </Button>
          </Tooltip>
        )}
        {!running && stage === 'story' && p.current && (
          <Button onClick={() => move('review')}>查看审核意见</Button>
        )}
        {!running && stage === 'materials' && (
          <Button icon={<ArrowLeftOutlined />} onClick={() => move('story')}>
            返回分镜
          </Button>
        )}
        {!running && stage === 'review' && !p.block && (
          <Button onClick={() => move('story')}>修改分镜</Button>
        )}
        {!running &&
          stage === 'results' &&
          p.canEdit &&
          (p.recover ? (
            <Button onClick={p.onEdit}>{canvas ? '返回合成预览' : '查看已有剪辑'}</Button>
          ) : (
            <Button onClick={() => move('review')}>查看审核与重做</Button>
          ))}
        {!running && canSkipReview(p) && (
          <Tooltip title="生成计划只读，确认提交时会再次询问是否跳过审核">
            <Button onClick={p.onPreview}>跳过审核，直接生成</Button>
          </Tooltip>
        )}
        {!running && reviewFirst(p) && (
          <Button disabled={p.locked} onClick={p.onPreview}>
            仍要生成镜头
          </Button>
        )}
        {!running && stage === 'review' && p.current && !reviewFirst(p) && (
          <Tooltip title={p.reviewBlock}>
            <Button
              disabled={reviewDisabled}
              onClick={() =>
                modal.confirm({
                  title: '重新提交审核？',
                  content: '本次审核完成后才可以生成视频。',
                  okText: '重新审核',
                  cancelText: '取消',
                  onOk: p.onReview,
                })
              }
            >
              {p.modified ? '保存设置并复审' : '重新审核'}
            </Button>
          </Tooltip>
        )}
        {next.label && (
          <Tooltip title={next.disabled ? next.disabledReason : undefined}>
            <Button
              type="primary"
              size="large"
              disabled={next.disabled}
              onClick={next.run}
              icon={<ArrowRightOutlined />}
              iconPlacement="end"
            >
              {next.label}
            </Button>
          </Tooltip>
        )}
      </Flex>
    </div>
  )
}
