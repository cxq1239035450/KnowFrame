/**
 * @file 成片技术参数
 * @description 成片列表展开行：渲染方式、分辨率、文件大小与格式，这些参数不放在主列中。
 */
import type { VideoRender } from '@knowframe/shared'
import { Descriptions } from 'antd'
import { formatBytes } from '@/lib/format'
import { formatResolution } from '../video-render'

export function RenderTechDetails({ render }: { render: VideoRender }): React.JSX.Element {
  return (
    <Descriptions size="small" column={4}>
      <Descriptions.Item label="渲染方式">{render.renderEngine ?? '—'}</Descriptions.Item>
      <Descriptions.Item label="分辨率">
        {formatResolution(render.width, render.height)}
      </Descriptions.Item>
      <Descriptions.Item label="大小">{formatBytes(render.bytes)}</Descriptions.Item>
      <Descriptions.Item label="格式">{render.contentType}</Descriptions.Item>
    </Descriptions>
  )
}
