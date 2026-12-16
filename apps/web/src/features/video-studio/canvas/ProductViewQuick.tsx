/**
 * @file 三视图设定图快捷操作
 * @description 资产列「管理设定图」气泡的内容：完整预览当前设定图与状态，按版本号点选历史版本切换，确认采用、上传替换、填写意见后重新生成、标记无需三视图（或恢复使用）与存入素材库。任务执行、审核或设定图生成中时修改操作不可用，存入素材库不受限制。
 */
import { CheckOutlined, CloudUploadOutlined, ReloadOutlined, StopOutlined } from '@ant-design/icons'
import { ProductViewSource, type VideoGeneration } from '@knowframe/shared'
import { App, Button, Flex, Image, Input, Skeleton, Tag, Typography } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import { useSaveProductViewToLibrary } from '../api/asset-library.api'
import {
  useConfirmProductViews,
  useGenerateProductViews,
  useProductViews,
  useSelectProductView,
  useUploadProductView,
} from '../api/product-views.api'
import { ProductViewUploadButton } from '../components/ProductViewsHeader'
import { SaveToLibraryModal } from '../components/SaveToLibraryModal'
import {
  buildViewUploadForm,
  checkConfirmable,
  productViewErrorMessage,
  selectableVersions,
} from '../product-views'

export function ProductViewQuick({
  generation: g,
}: {
  generation: VideoGeneration
}): React.JSX.Element {
  const { message } = App.useApp()
  const { data: set, isLoading, error } = useProductViews(g.id, g.running)
  const generate = useGenerateProductViews()
  const upload = useUploadProductView()
  const select = useSelectProductView()
  const confirm = useConfirmProductViews()
  const saveToLibrary = useSaveProductViewToLibrary()
  const [note, setNote] = useState<string>()
  const [saving, setSaving] = useState(false)

  if (isLoading) return <Skeleton active paragraph={{ rows: 4 }} />
  if (!set) return <Typography.Text type="danger">{getErrorMessage(error)}</Typography.Text>

  const busy =
    g.running ||
    g.scriptReview.running ||
    set.running ||
    generate.isPending ||
    upload.isPending ||
    select.isPending ||
    confirm.isPending
  const run = async (action: () => Promise<unknown>, success: string): Promise<void> => {
    try {
      await action()
      message.success(success)
    } catch (err) {
      message.error(productViewErrorMessage(getErrorMessage(err)))
    }
  }
  const versions = selectableVersions(set)
  const current = set.current
  const confirmableId = !set.confirmed && checkConfirmable(set).ok ? current?.id : undefined
  const status = set.running
    ? { color: 'processing', text: '生成中，通常 5–15 分钟' }
    : set.skipped
      ? { color: 'default', text: '本片无需三视图' }
      : set.confirmed
        ? { color: 'success', text: '已确认锁定' }
        : current?.imageUrl
          ? { color: 'warning', text: '待确认' }
          : { color: 'default', text: '还没有设定图' }

  return (
    <Flex vertical gap={12}>
      <Flex align="center" justify="space-between" gap={8}>
        <Tag color={status.color} variant="filled">
          {status.text}
        </Tag>
        {current?.source === ProductViewSource.GENERATED && (
          <Typography.Text type="secondary">Agent 生成</Typography.Text>
        )}
      </Flex>
      {current?.imageUrl && !set.skipped ? (
        <div className="kf-asset-quick__stage">
          <Image src={current.imageUrl} alt="当前设定图" />
        </div>
      ) : (
        <div className="kf-asset-empty kf-asset-quick__empty">
          {set.running
            ? '设定图生成中…'
            : set.skipped
              ? '已跳过；上传或生成后点「恢复使用三视图」'
              : '暂无设定图'}
        </div>
      )}
      {versions.length > 1 && (
        <Flex gap={8} wrap>
          {versions.map((item, index) => {
            const on = item.id === current?.id
            return (
              <button
                key={item.id}
                type="button"
                disabled={busy || on}
                aria-label={`切换到版本 v${versions.length - index}`}
                className={'kf-asset-quick__version' + (on ? ' kf-asset-quick__version--on' : '')}
                onClick={() =>
                  void run(
                    () => select.mutateAsync({ generationId: g.id, viewId: item.id }),
                    '已切换，请重新确认设定图',
                  )
                }
              >
                <img src={item.imageUrl ?? undefined} alt="" />
                <span>
                  v{versions.length - index}
                  {on ? ' 当前' : ''}
                </span>
              </button>
            )
          })}
        </Flex>
      )}
      {note !== undefined ? (
        <Flex vertical gap={6}>
          <Input.TextArea
            autoFocus
            value={note}
            onChange={e => setNote(e.target.value)}
            autoSize={{ minRows: 2, maxRows: 4 }}
            placeholder="可选：说明要调整的地方，例如手柄颜色、阀体比例"
            aria-label="重新生成意见"
          />
          <Flex gap={8} justify="flex-end">
            <Button size="small" onClick={() => setNote(undefined)}>
              取消
            </Button>
            <Button
              size="small"
              type="primary"
              loading={generate.isPending}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const text = note.trim()
                  await generate.mutateAsync({
                    generationId: g.id,
                    body: text ? { note: text } : {},
                  })
                  setNote(undefined)
                }, '已开始生成设定图，完成后自动刷新')
              }
            >
              开始生成
            </Button>
          </Flex>
        </Flex>
      ) : (
        <Flex gap={8} wrap>
          {confirmableId && (
            <Button
              type="primary"
              icon={<CheckOutlined />}
              disabled={busy}
              loading={confirm.isPending}
              onClick={() =>
                void run(
                  () => confirm.mutateAsync({ generationId: g.id, viewId: confirmableId }),
                  '已确认设定图',
                )
              }
            >
              确认采用
            </Button>
          )}
          <ProductViewUploadButton
            label={current?.imageUrl ? '上传替换' : '上传三视图'}
            busy={busy}
            uploading={upload.isPending}
            onInvalid={reason => message.error(reason)}
            onUploadFile={file =>
              void run(
                () => upload.mutateAsync({ generationId: g.id, form: buildViewUploadForm(file) }),
                '已上传并选用，请重新确认设定图',
              )
            }
          />
          <Button icon={<ReloadOutlined />} disabled={busy} onClick={() => setNote('')}>
            {current ? '重新生成' : '生成'}
          </Button>
          {set.skipped ? (
            <Button
              disabled={busy}
              onClick={() =>
                void run(
                  () =>
                    confirm.mutateAsync({
                      generationId: g.id,
                      ...(current && { viewId: current.id }),
                      skipped: false,
                    }),
                  '已恢复使用三视图设定图',
                )
              }
            >
              恢复使用三视图
            </Button>
          ) : (
            <Button
              icon={<StopOutlined />}
              disabled={busy}
              onClick={() =>
                void run(
                  () => confirm.mutateAsync({ generationId: g.id, skipped: true }),
                  '已确认本片无需产品三视图',
                )
              }
            >
              无需三视图
            </Button>
          )}
          {current?.imageUrl && (
            <Button icon={<CloudUploadOutlined />} onClick={() => setSaving(true)}>
              存入素材库
            </Button>
          )}
        </Flex>
      )}
      {current && (
        <SaveToLibraryModal
          open={saving}
          title="把当前三视图存入素材库"
          namePlaceholder="留空时按任务标题与版本命名"
          fixedAuthenticity={
            current.source === ProductViewSource.GENERATED
              ? 'AI 生成（由 Agent 生成的设定图）'
              : undefined
          }
          submitting={saveToLibrary.isPending}
          onSubmit={body =>
            saveToLibrary.mutateAsync({ generationId: g.id, viewId: current.id, body })
          }
          onClose={() => setSaving(false)}
        />
      )}
    </Flex>
  )
}
