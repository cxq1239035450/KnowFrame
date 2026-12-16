/**
 * @file 草稿操作按钮
 * @description 分镜页操作栏中的“保存草稿”与“历史版本”入口：保存只写入当前脚本、分镜与镜头生成设置，不送审、不生成；没有改动、分镜校验未通过或任务执行中时不能保存。历史版本弹窗在这里打开。
 */
import { HistoryOutlined, SaveOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Button, Tooltip } from 'antd'
import { useState } from 'react'
import type { DraftSaveActions } from '../hooks/useDraftSave'
import { DraftHistoryModal } from './DraftHistoryModal'

interface Props {
  generation: VideoGeneration
  actions: DraftSaveActions
  /** 分镜有未保存的内容改动 */
  modified: boolean
  /** 当前内容无法保存的原因，例如分镜时间轴不完整 */
  invalid: string | undefined
  locked: boolean
}

export function DraftActions({
  generation,
  actions,
  modified,
  invalid,
  locked,
}: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const reason = locked ? '任务执行或审核中，暂不能保存' : modified ? invalid : '没有需要保存的修改'
  return (
    <>
      <Tooltip title={reason}>
        <Button
          icon={<SaveOutlined />}
          disabled={Boolean(reason)}
          loading={actions.saving}
          onClick={() => void actions.save()}
        >
          保存草稿
        </Button>
      </Tooltip>
      <Button icon={<HistoryOutlined />} onClick={() => setOpen(true)}>
        历史版本
      </Button>
      <DraftHistoryModal
        generation={generation}
        open={open}
        locked={locked}
        modified={modified}
        restoring={actions.restoring}
        onRestore={actions.restore}
        onClose={() => setOpen(false)}
      />
    </>
  )
}
