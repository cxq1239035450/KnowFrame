/**
 * @file 素材拓展需求编辑区
 * @description 编辑待确认与失败的素材需求：修改目标镜头、用途、提示词与名称，删除或手动新增，追加由审核建议转换来的草稿（名称不重复、不超过条数上限），保存后整体替换服务端的待确认项；勾选已保存的项确认生成，弹窗说明 AI 图的用途限制与耗时，审核仍有效时提醒生成会使审核失效。编辑区由父组件按服务端待确认项的签名重新挂载，有未保存修改时不能分析或生成。
 */
import { PlusOutlined } from '@ant-design/icons'
import {
  VIDEO_MAX_MATERIAL_NEEDS,
  VIDEO_MAX_REFERENCE_IMAGES,
  type VideoMaterialNeedSet,
  type VideoShot,
} from '@knowframe/shared'
import { App, Button, Flex, Tooltip, Typography } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { appendNeedDrafts } from '../material-suggestions'
import { useGenerateMaterialNeeds, useSaveMaterialNeeds } from '../api/material-needs.api'
import { REVIEW_EXPIRY_WARNING } from '../production-review'
import {
  buildSaveRequest,
  isInFlightNeed,
  materialShotOptions,
  type MaterialNeedRow,
  needRowsChanged,
  remainingMaterialSlots,
  singleMaterialRetryBlock,
  toNeedRows,
} from '../material-needs'
import { MaterialNeedRowFields } from './MaterialNeedRowFields'

interface MaterialNeedEditorProps {
  generationId: string
  shots: VideoShot[]
  set: VideoMaterialNeedSet
  referenceCount: number
  locked: boolean
  proposing: boolean
  incoming?: { id: number; rows: MaterialNeedRow[] }
  /** 生成前审核仍有效：确认生成时提醒会使审核失效 */
  reviewCurrent?: boolean
}

export function MaterialNeedEditor({
  generationId,
  shots,
  set,
  referenceCount,
  locked,
  proposing,
  incoming,
  reviewCurrent = false,
}: MaterialNeedEditorProps): React.JSX.Element | null {
  const { message, modal } = App.useApp()
  const [rows, setRows] = useState(() => toNeedRows(set))
  const [selected, setSelected] = useState(
    () => new Set(rows.flatMap(row => (row.id ? [row.id] : []))),
  )
  const [applied, setApplied] = useState(incoming?.id)
  const [notice, setNotice] = useState<string>()
  const save = useSaveMaterialNeeds()
  const generate = useGenerateMaterialNeeds()
  const options = materialShotOptions(shots)
  const inFlight = set.items.filter(isInFlightNeed).length
  if (incoming && incoming.id !== applied) {
    const next = appendNeedDrafts(rows, incoming.rows, inFlight)
    setApplied(incoming.id)
    setRows(next.rows)
    setNotice(
      [
        next.added > 0 &&
          `已从审核建议添加 ${next.added} 项草稿：请选择目标镜头，把提示词改写为画面描述后保存。`,
        next.dropped > 0 && `${next.dropped} 项超出 ${VIDEO_MAX_MATERIAL_NEEDS} 项上限未添加。`,
      ]
        .filter(Boolean)
        .join(''),
    )
  }
  const dirty = needRowsChanged(rows, set)
  const busy = save.isPending || generate.isPending || proposing
  const ids = rows.flatMap(row => (row.id && selected.has(row.id) ? [row.id] : []))
  const slots = remainingMaterialSlots(referenceCount, set)
  const generateBlock = locked
    ? '任务执行中，暂不能生成'
    : dirty
      ? '请先保存修改'
      : !ids.length
        ? '请勾选要生成的项'
        : ids.length > slots
          ? `参考图最多 ${VIDEO_MAX_REFERENCE_IMAGES} 张，当前还能生成 ${slots} 张`
          : undefined

  const update = (key: string, patch: Partial<MaterialNeedRow>): void =>
    setRows(items => items.map(row => (row.key === key ? { ...row, ...patch } : row)))
  const toggle = (id: string, checked: boolean): void =>
    setSelected(current => {
      const next = new Set(current)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  const add = (): void =>
    setRows(items => [
      ...items,
      { key: crypto.randomUUID(), shotIndexes: [], purpose: '', prompt: '', name: '' },
    ])

  const submitSave = (): void => {
    const body = buildSaveRequest(rows, shots, inFlight)
    if (!body.ok) {
      void message.error(body.error)
      return
    }
    save.mutate(
      { generationId, body: body.value },
      {
        onSuccess: () => void message.success('已保存素材需求'),
        onError: error => void message.error(getErrorMessage(error)),
      },
    )
  }

  const confirmGenerate = (): void => {
    modal.confirm({
      title: `确认生成 ${ids.length} 张 AI 画面参考图？`,
      content: (
        <Flex vertical gap={8}>
          <Typography.Text>
            将由本机 Agent 逐张生成，每张可能需要几分钟，可以离开页面稍后查看。
          </Typography.Text>
          <Typography.Text>
            生成的图片会标注为“AI
            生成”，加入参考图并绑定到目标镜头，只能参考构图、场景与外观：不能代替【需实拍素材】的镜头，也不能补充[待补充：…]的事实。
          </Typography.Text>
          {reviewCurrent && (
            <Typography.Text type="warning">素材拓展{REVIEW_EXPIRY_WARNING}</Typography.Text>
          )}
        </Flex>
      ),
      okText: '确认生成',
      cancelText: '取消',
      onOk: () =>
        generate
          .mutateAsync({ generationId, body: { ids } })
          .then(() => void message.success('已开始生成，完成后会自动加入参考图'))
          .catch((error: unknown) => void message.error(getErrorMessage(error))),
    })
  }

  const retryOne = (needId: string, name: string): void => {
    const send = (): Promise<void> =>
      generate
        .mutateAsync({ generationId, body: { ids: [needId] } })
        .then(() => void message.success(`已重新提交「${name}」，完成后自动加入参考图`))
        .catch((error: unknown) => void message.error(getErrorMessage(error)))
    if (!reviewCurrent) {
      void send()
      return
    }
    modal.confirm({
      title: `重新生成「${name}」？`,
      content: `素材拓展${REVIEW_EXPIRY_WARNING}`,
      okText: '确认重新生成',
      cancelText: '取消',
      onOk: send,
    })
  }

  if (!rows.length && !set.items.length && !shots.length) return null
  return (
    <Flex vertical gap={12}>
      {notice && <Typography.Text type="warning">{notice}</Typography.Text>}
      {rows.length === 0 && (
        <Typography.Text type="secondary">
          {set.items.length
            ? '没有待确认的需求。'
            : '还没有素材需求。可以让 Agent 按分镜分析，也可以手动添加。'}
        </Typography.Text>
      )}
      {rows.map(row => {
        const currentNeed = set.items.find(item => item.id === row.id)
        const retryReason = dirty
          ? '请先保存修改后再重新生成'
          : currentNeed
            ? singleMaterialRetryBlock({
                need: currentNeed,
                set,
                referenceCount,
                shots,
                locked,
              })
            : undefined
        return (
          <MaterialNeedRowFields
            key={row.key}
            row={row}
            need={currentNeed}
            options={options}
            checked={Boolean(row.id && selected.has(row.id))}
            disabled={busy}
            retrying={
              generate.isPending &&
              generate.variables?.body.ids.length === 1 &&
              generate.variables.body.ids[0] === row.id
            }
            retryReason={retryReason}
            onChange={patch => update(row.key, patch)}
            onCheck={checked => row.id && toggle(row.id, checked)}
            onRetry={row.id ? () => retryOne(row.id!, row.name || currentNeed?.name || '该素材') : undefined}
            onRemove={() => setRows(items => items.filter(item => item.key !== row.key))}
          />
        )
      })}
      <Flex gap={8} wrap justify="space-between">
        <Button
          icon={<PlusOutlined />}
          disabled={busy || rows.length + inFlight >= VIDEO_MAX_MATERIAL_NEEDS}
          onClick={add}
        >
          手动添加
        </Button>
        <Flex gap={8} wrap>
          {dirty && (
            <Button disabled={busy} onClick={() => setRows(toNeedRows(set))}>
              撤销修改
            </Button>
          )}
          <Button disabled={!dirty || busy} loading={save.isPending} onClick={submitSave}>
            保存修改
          </Button>
          <Tooltip title={generateBlock}>
            <Button
              type="primary"
              disabled={Boolean(generateBlock) || busy}
              loading={generate.isPending}
              onClick={confirmGenerate}
            >
              生成选中项{ids.length ? `（${ids.length}）` : ''}
            </Button>
          </Tooltip>
        </Flex>
      </Flex>
    </Flex>
  )
}
