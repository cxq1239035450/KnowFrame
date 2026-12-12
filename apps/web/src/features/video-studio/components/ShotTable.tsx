/**
 * @file 镜头规划表
 * @description 调整画面与镜头边界，用于生成素材。起点由上一段推导，最后一段固定到视频结尾。
 */
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { VIDEO_MAX_SHOT_VISUAL, VIDEO_MAX_SHOTS, type VideoShot } from '@knowframe/shared'
import { Button, Flex, Input, InputNumber, Table } from 'antd'
import type { ColumnsType } from 'antd/es/table'
import { addShot, chainShots, formatSec, removeShot, type ShotDraft, updateShot } from '../shots'

interface ShotTableProps {
  shots: ShotDraft[]
  durationSec: number
  disabled: boolean
  onChange: (shots: ShotDraft[]) => void
}

type ShotRow = VideoShot & { index: number }

export function ShotTable({
  shots,
  durationSec,
  disabled,
  onChange,
}: ShotTableProps): React.JSX.Element {
  const rows: ShotRow[] = chainShots(shots, durationSec).map((shot, index) => ({ ...shot, index }))
  const lastIndex = rows.length - 1
  const patch = (index: number, value: Partial<ShotDraft>): void =>
    onChange(updateShot(shots, index, value))

  const columns: ColumnsType<ShotRow> = [
    {
      title: '时间',
      key: 'range',
      width: 96,
      render: (_, row) => `${formatSec(row.startSec)}–${formatSec(row.endSec)}`,
    },
    {
      title: '结束(秒)',
      dataIndex: 'endSec',
      width: 104,
      render: (endSec: number, row) => (
        <InputNumber
          size="small"
          min={0.1}
          max={durationSec}
          step={0.1}
          value={endSec}
          disabled={disabled || row.index === lastIndex}
          onChange={value => patch(row.index, { endSec: value ?? endSec })}
        />
      ),
    },
    {
      title: '画面与运镜',
      dataIndex: 'visual',
      render: (visual: string, row) => (
        <Input.TextArea
          size="small"
          autoSize={{ minRows: 1, maxRows: 4 }}
          value={visual}
          placeholder="主体、景别和镜头运动，例如从全景缓慢推近铭牌"
          maxLength={VIDEO_MAX_SHOT_VISUAL}
          disabled={disabled}
          onChange={event => patch(row.index, { visual: event.target.value })}
        />
      ),
    },
    {
      title: '',
      key: 'action',
      width: 48,
      render: (_, row) => (
        <Button
          size="small"
          type="text"
          danger
          aria-label="删除分段"
          icon={<DeleteOutlined />}
          disabled={disabled || shots.length === 1}
          onClick={() => onChange(removeShot(shots, row.index))}
        />
      ),
    },
  ]

  return (
    <Flex vertical gap={8}>
      <Table
        scroll={{ x: 480 }}
        rowKey="index"
        size="small"
        columns={columns}
        dataSource={rows}
        pagination={false}
      />
      <div>
        <Button
          size="small"
          icon={<PlusOutlined />}
          disabled={disabled || shots.length >= VIDEO_MAX_SHOTS}
          onClick={() => onChange(addShot(shots, durationSec))}
        >
          添加分段
        </Button>
      </div>
    </Flex>
  )
}
