/**
 * @file 脚本预览
 * @description 按时间顺序展示脚本、分镜、字幕与提示词，便于核对定向优化的结果。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Descriptions, Typography } from 'antd'
import { formatSec } from '../shots'

type ScriptDetails = Pick<
  VideoGeneration,
  'title' | 'script' | 'shots' | 'videoPrompt' | 'negativePrompt'
>

export function ScriptPreview({ generation }: { generation: ScriptDetails }): React.JSX.Element {
  return (
    <Descriptions className="video-script-preview" size="small" column={1}>
      <Descriptions.Item label="标题">{generation.title || '—'}</Descriptions.Item>
      <Descriptions.Item label="脚本">
        <Typography.Paragraph
          className="pre-wrap"
          ellipsis={{ rows: 6, expandable: 'collapsible' }}
          style={{ margin: 0 }}
        >
          {generation.script}
        </Typography.Paragraph>
      </Descriptions.Item>
      <Descriptions.Item label="分段">
        {generation.shots.length ? (
          <ol className="video-script-shots" aria-label="分镜列表">
            {generation.shots.map((shot, index) => (
              <li key={shot.startSec}>
                <Typography.Text strong>第 {index + 1} 镜 </Typography.Text>
                <Typography.Text type="secondary">
                  {formatSec(shot.startSec)}–{formatSec(shot.endSec)}
                </Typography.Text>
                <div>{shot.visual}</div>
                {shot.caption && (
                  <Typography.Text type="secondary">字幕 · {shot.caption}</Typography.Text>
                )}
              </li>
            ))}
          </ol>
        ) : (
          <Typography.Text type="secondary">暂无分镜</Typography.Text>
        )}
      </Descriptions.Item>
      <Descriptions.Item label="提示词">
        <Typography.Paragraph
          type="secondary"
          ellipsis={{ rows: 2, expandable: 'collapsible' }}
          style={{ margin: 0 }}
        >
          {generation.videoPrompt}
        </Typography.Paragraph>
      </Descriptions.Item>
      {generation.negativePrompt && (
        <Descriptions.Item label="负面提示词">
          <Typography.Paragraph
            type="secondary"
            ellipsis={{ rows: 1, expandable: 'collapsible' }}
            style={{ margin: 0 }}
          >
            {generation.negativePrompt}
          </Typography.Paragraph>
        </Descriptions.Item>
      )}
    </Descriptions>
  )
}
