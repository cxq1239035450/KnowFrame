/**
 * @file 视频生成操作栏
 * @description 视频生成页唯一的主按钮所在位置：主按钮由下一步规则决定，这里补充返回与次要入口（返回素材、修改分镜、重新审核、审核与优化中仍要生成镜头、查看已有剪辑）。生成镜头与查看生成计划只读取计划，付费确认仅在弹窗内提供；进入视频剪辑只跳转页面。
 */
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { App, Button, Flex, Typography } from 'antd'
import {
  nextProductionAction,
  type ProductionControlsState,
  reviewFirst,
} from '../production-next-action'

export function ProductionControls(p: ProductionControlsState): React.JSX.Element {
  const { stage, move } = p
  const { modal } = App.useApp()
  const next = nextProductionAction(p)
  const running = p.checking || p.generating || p.composing
  return (
    <div className="production-controls">
      <div role="status">
        <strong>{next.title}</strong>
        <div>{next.hint}</div>
        {p.status && <Typography.Text type="secondary">{p.status}</Typography.Text>}
      </div>
      <Flex gap={8} align="center" wrap>
        {!running && stage === 'assets' && p.block?.stage === 'assets' && (
          <Button onClick={() => move('story')}>先编辑分镜</Button>
        )}
        {!running && stage === 'story' && p.block?.stage !== 'assets' && (
          <Button icon={<ArrowLeftOutlined />} onClick={() => move('assets')}>
            返回素材
          </Button>
        )}
        {!running && stage === 'story' && p.current && (
          <Button onClick={() => move('review')}>查看审核意见</Button>
        )}
        {!running && stage === 'review' && !p.block && (
          <Button onClick={() => move('story')}>修改分镜</Button>
        )}
        {!running &&
          stage === 'results' &&
          p.canEdit &&
          (p.recover ? (
            <Button onClick={p.onEdit}>查看已有剪辑</Button>
          ) : (
            <Button onClick={() => move('review')}>查看审核与重做</Button>
          ))}
        {!running && reviewFirst(p) && (
          <Button disabled={p.locked} onClick={p.onPreview}>
            仍要生成镜头
          </Button>
        )}
        {!running && stage === 'review' && p.current && !reviewFirst(p) && (
          <Button
            disabled={p.locked}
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
        )}
        {next.label && (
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
        )}
      </Flex>
    </div>
  )
}
