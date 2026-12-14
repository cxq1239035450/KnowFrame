/**
 * @file 生成耗时说明
 * @description 说明脚本生成耗时与服务端配置的脚本引擎。
 */
import { InfoCircleOutlined } from '@ant-design/icons'
import { VIDEO_SEGMENT_MAX_SEC, videoChapterRanges } from '@knowframe/shared'
import { Form, Tooltip, Typography } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useVideoStudioMeta } from '../api/video-studio.api'

export function EngineHint(): React.JSX.Element {
  const durationSec = Form.useWatch<number>('durationSec')
  const { data, error } = useVideoStudioMeta()
  const engines = data
    ? `脚本与提示词：${data.scriptEngine.label}（由服务端配置）`
    : `读取生成引擎信息失败：${getErrorMessage(error)}`
  return (
    <Typography.Paragraph type="secondary" style={{ fontSize: 12, margin: 0 }}>
      {durationSec > VIDEO_SEGMENT_MAX_SEC
        ? '预计调用脚本引擎 ' +
          (videoChapterRanges(durationSec).length + 1) +
          ' 次，另有分批审核。可在任务列表查看进度。'
        : '生成脚本通常需要 30–90 秒。'}
      {(data || error) && (
        <Tooltip title={engines}>
          <InfoCircleOutlined aria-label="生成引擎" tabIndex={0} style={{ marginInlineStart: 4 }} />
        </Tooltip>
      )}
    </Typography.Paragraph>
  )
}
