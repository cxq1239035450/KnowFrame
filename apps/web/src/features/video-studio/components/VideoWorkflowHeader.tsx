/**
 * @file 视频创作流程页头
 * @description 四个创作页面共用的顶部条：左侧显示当前任务与「切换任务」，中间显示脚本创作 → 视频生成 → 视频剪辑 → 成片与发布的进度（已完成或可进入的步骤可点击并携带任务编号，未满足条件的步骤说明还缺什么），右侧固定放本页唯一的主按钮。主按钮只跳转页面，不提交任何生成。
 */
import { ArrowRightOutlined, CheckOutlined, RightOutlined } from '@ant-design/icons'
import { type VideoGeneration, VideoPublicationStatus } from '@knowframe/shared'
import { Button, Tooltip, Typography } from 'antd'
import { Link, useNavigate } from 'react-router'
import { useBatchRenderPublications } from '../api/video-publication.api'
import { type NextAction, taskTitle } from '../task-route'
import {
  TASK_PICKER_URL,
  type VideoWorkflowStep,
  type WorkflowStepView,
  videoWorkflowUrl,
  workflowSteps,
} from '../video-workflow'
import '../video-workflow.css'

interface Props {
  current: VideoWorkflowStep
  generation?: VideoGeneration
  next?: NextAction
  /** 默认打开脚本创作页的全部任务抽屉 */
  onSwitchTask?: () => void
}

function StepItem({ step, index }: { step: WorkflowStepView; index: number }): React.JSX.Element {
  const text = (
    <>
      <span className="video-step-number">
        {step.done ? <CheckOutlined aria-label="已完成" /> : index + 1}
      </span>
      {step.label}
    </>
  )
  if (step.state === 'current')
    return (
      <span aria-current="step" className="video-step">
        {text}
      </span>
    )
  if (step.url)
    return (
      <Link to={step.url} className="video-step" data-state={step.state}>
        {text}
      </Link>
    )
  return (
    <Tooltip title={step.reason}>
      <span className="video-step" data-state="blocked" aria-disabled="true" tabIndex={0}>
        {text}
      </span>
    </Tooltip>
  )
}

export function VideoWorkflowHeader({
  current,
  generation,
  next,
  onSwitchTask,
}: Props): React.JSX.Element {
  const navigate = useNavigate()
  const publications = useBatchRenderPublications(generation?.renderId ? [generation.renderId] : [])
  const published = Boolean(
    publications.data?.items.some(item => item.status === VideoPublicationStatus.PUBLISHED),
  )
  const steps = workflowSteps(current, generation, published)
  const switchTask = onSwitchTask ?? ((): void => void navigate(TASK_PICKER_URL))
  const title = generation ? taskTitle(generation) : '未选择任务'
  const target = next?.step && generation ? videoWorkflowUrl(next.step, generation.id) : undefined
  return (
    <div className="video-workflow-header">
      <div className="video-workflow-task">
        <Typography.Text type="secondary">当前任务</Typography.Text>
        <Typography.Text strong ellipsis={{ tooltip: title }}>
          {title}
        </Typography.Text>
        <Button type="link" size="small" onClick={switchTask}>
          {generation ? '切换任务' : '选择任务'}
        </Button>
      </div>
      <nav aria-label="视频创作流程" className="video-workflow">
        <ol>
          {steps.map((step, index) => (
            <li key={step.id}>
              {index > 0 && <RightOutlined aria-hidden="true" />}
              <StepItem step={step} index={index} />
            </li>
          ))}
        </ol>
      </nav>
      {next && (
        <Tooltip title={next.disabled ? next.reason : undefined}>
          <Button
            type="primary"
            className="video-workflow-next"
            disabled={next.disabled || !target}
            icon={<ArrowRightOutlined />}
            iconPlacement="end"
            onClick={() => target && void navigate(target)}
          >
            {next.label}
          </Button>
        </Tooltip>
      )}
    </div>
  )
}
