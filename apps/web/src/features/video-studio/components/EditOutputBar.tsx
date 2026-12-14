/**
 * @file 剪辑输出栏
 * @description 根据所选素材实际音轨和非空字幕描述成片，存在非法时间轴或不可用版本时提供修复入口。已有成片且没有新修改时合成按钮降为次级，让页头的下一步成为唯一主按钮。
 */
import { VideoCaptionPosition, type VideoEdit } from '@knowframe/shared'
import { Alert, Button, Flex, Select, Switch, Typography } from 'antd'
import { FinishOptions } from './FinishOptions'
import { CaptionsSwitch } from './CaptionsSwitch'
import { SilentVideoWarning } from './SilentVideoWarning'

interface Props {
  edit: VideoEdit
  patch: (change: Partial<VideoEdit>) => void
  withAudio: number
  duration: number
  loading: boolean
  label: string
  primary: boolean
  warning: string | null
  warningAction?: React.ReactNode
  submit: () => void
}

export function EditOutputBar({
  edit,
  patch,
  withAudio,
  duration,
  loading,
  label,
  primary,
  warning,
  warningAction,
  submit,
}: Props): React.JSX.Element {
  const keepAudio = withAudio > 0 && edit.keepAudio
  const captionCount = edit.captionsEnabled ? edit.captions.filter(c => c.caption.trim()).length : 0
  return (
    <Flex vertical gap={10} className="video-submit-bar edit-output">
      {warning && <Alert type="warning" showIcon title={warning} action={warningAction} />}
      <FinishOptions
        disabled={loading}
        value={edit.finish ?? {}}
        onChange={finish => patch({ finish })}
      />
      <SilentVideoWarning
        audio={keepAudio || !!edit.finish?.music || !!edit.finish?.narration}
        captionsEnabled={captionCount > 0}
      />
      <Flex align="center" justify="space-between" wrap gap={12}>
        <Flex gap={20} align="center" wrap>
          <CaptionsSwitch
            checked={edit.captionsEnabled}
            disabled={loading}
            onChange={captionsEnabled => patch({ captionsEnabled })}
            hint={captionCount ? `显示 ${captionCount} 条非空字幕` : '无可见字幕，保留字幕轨'}
          />
          {edit.captionsEnabled && (
            <Select
              aria-label="字幕位置"
              disabled={loading}
              style={{ width: 144 }}
              value={edit.captionPosition ?? VideoCaptionPosition.DEFAULT}
              onChange={captionPosition => patch({ captionPosition })}
              options={[
                { value: VideoCaptionPosition.DEFAULT, label: '默认安全区' },
                { value: VideoCaptionPosition.BOTTOM, label: '底部居中' },
                { value: VideoCaptionPosition.LEFT, label: '左下角' },
                { value: VideoCaptionPosition.TOP, label: '顶部居中' },
              ]}
            />
          )}
          <Flex vertical gap={4}>
            <Flex align="center" gap={8}>
              <Switch
                aria-label="保留素材原声"
                checked={keepAudio}
                disabled={!withAudio || loading}
                onChange={value => patch({ keepAudio: value })}
              />
              保留素材原声
            </Flex>
            <Typography.Text type="secondary" className="edit-audio-hint">
              {keepAudio
                ? withAudio === edit.clipIds.length
                  ? '全部保留原声'
                  : `${withAudio} 段有声，其余静音`
                : withAudio
                  ? '素材原声已关闭'
                  : '所选素材均为静音'}
            </Typography.Text>
          </Flex>
        </Flex>
        <Flex align="center" wrap gap={12}>
          <Typography.Text type="secondary">
            {duration} 秒 · 仅使用已有镜头，无需重新生成
          </Typography.Text>
          <Button
            type={primary ? 'primary' : 'default'}
            loading={loading}
            disabled={!!warning}
            onClick={submit}
          >
            {label}
          </Button>
        </Flex>
      </Flex>
    </Flex>
  )
}
