/**
 * @file 视频生成操作栏
 * @description 视频生成页唯一的主按钮所在位置：每个阶段提供下一步和返回入口，按钮名称随状态变化（确认素材、提交分镜审核、查看生成计划、查看进度、进入视频剪辑）。查看生成计划只读取计划，付费确认仅在弹窗内提供；进入视频剪辑只跳转页面。
 */
import { ArrowLeftOutlined, ArrowRightOutlined } from '@ant-design/icons'
import { App, Button, Flex, Typography } from 'antd'
import { type ProductionStage, type productionBlock } from '../production-stage'

interface Props {
  stage: ProductionStage
  move: (stage: ProductionStage) => void
  block: ReturnType<typeof productionBlock>
  current: boolean
  locked: boolean
  checking: boolean
  composing?: boolean
  reviewFailed?: boolean
  generating: boolean
  recover: boolean
  available: boolean
  canEdit: boolean
  modified: boolean
  renderGuardIssue?: string | null
  status?: string
  onReview: () => void
  onPreview: () => void
  onEdit: () => void
}

interface Action {
  title: string
  hint: string
  label?: string
  run?: () => void
  disabled?: boolean
}

function nextAction(p: Props): Action {
  const { stage, move, block } = p
  if (p.generating || p.composing)
    return {
      title: p.composing ? '正在合成视频' : '正在生成视频片段',
      hint: '任务在后台运行，离开页面后仍会继续。',
      ...(stage !== 'results' && { label: '查看进度', run: () => move('results') }),
    }
  if (p.checking)
    return {
      title: '正在审核',
      hint: '审核完成后会自动更新，可以先查看分镜。',
      ...(stage !== 'review' && { label: '查看审核进度', run: () => move('review') }),
    }
  if (stage === 'results' && p.canEdit && !p.recover)
    return {
      title: '镜头已就绪',
      hint: '下一步在剪辑页选择镜头、调整字幕和声音并合成。',
      label: '进入视频剪辑',
      run: p.onEdit,
    }
  if (block) {
    const assets = block.stage === 'assets'
    return {
      title: assets ? '确认产品素材' : '分镜需要调整',
      hint: block.reason,
      ...(stage !== block.stage && {
        label: assets ? '检查素材' : '检查分镜',
        run: () => move(block.stage),
      }),
    }
  }
  if (stage === 'assets')
    return {
      title: '产品图已确认',
      hint: '参考图可以选填。接下来核对分镜、时长和画质。',
      label: '核对分镜',
      run: () => move('story'),
    }
  if (stage === 'results' && p.recover && (!p.current || !p.available))
    return {
      title: '视频生成未完成',
      hint: '先核对审核状态与生成设置。',
      label: '查看审核',
      run: () => move('review'),
    }
  if (p.current) {
    if (p.renderGuardIssue)
      return {
        title: '生成前需处理外贸合规标注',
        hint: p.renderGuardIssue,
        ...(stage !== 'story' && { label: '去修改分镜', run: () => move('story') }),
      }
    if (!p.available)
      return { title: '生成服务不可用', hint: '视频生成服务暂不可用，请联系管理员。' }
    const retry = stage === 'results' && p.recover
    return {
      title: retry ? '部分片段尚未完成' : '生成前审核已完成',
      hint: '先核对复用素材和计费秒数，最后确认才提交。',
      label: retry ? '检查生成计划' : '查看生成计划',
      run: p.onPreview,
      disabled: p.locked,
    }
  }
  if (stage === 'results')
    return {
      title: '还没有可用的生成结果',
      hint: '核对分镜并提交审核后，就可以生成视频。',
      label: '核对分镜',
      run: () => move('story'),
    }
  return {
    title: p.reviewFailed ? '审核未完成' : '核对分镜和生成设置',
    hint: '提交会保存当前内容并审核素材、脚本和运镜，不会生成付费视频。',
    label: p.reviewFailed ? '重新提交审核' : '提交分镜审核',
    run: p.onReview,
    disabled: p.locked,
  }
}

export function ProductionControls(p: Props): React.JSX.Element {
  const { stage, move } = p
  const { modal } = App.useApp()
  const next = nextAction(p)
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
        {!running && stage === 'review' && p.current && (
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
