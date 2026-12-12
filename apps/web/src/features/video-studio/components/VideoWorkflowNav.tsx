/**
 * @file 视频制作流程导航
 * @description 在脚本与制作页之间切换同一个任务。高亮当前页面，不根据顺序推断任务已经完成。
 */
import { RightOutlined } from '@ant-design/icons'
import { Link } from 'react-router'
import { VIDEO_WORKFLOW, type VideoWorkflowStep, videoWorkflowUrl } from '../video-workflow'
import '../video-workflow.css'

interface Props {
  current: VideoWorkflowStep
  generationId?: string
}

export function VideoWorkflowNav({ current, generationId }: Props): React.JSX.Element {
  return (
    <nav aria-label="视频制作流程" className="video-workflow">
      <ol>
        {VIDEO_WORKFLOW.map(({ id, label }, index) => {
          const text = (
            <>
              <span className="video-step-number">{index + 1}</span>
              {label}
            </>
          )
          return (
            <li key={id}>
              {index > 0 && <RightOutlined aria-hidden="true" />}
              {id === current ? (
                <span aria-current="step" className="video-step">
                  {text}
                </span>
              ) : (
                <Link to={videoWorkflowUrl(id, generationId)} className="video-step">
                  {text}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
