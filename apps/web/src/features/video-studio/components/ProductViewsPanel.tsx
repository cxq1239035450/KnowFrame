/**
 * @file 产品三视图设定图面板
 * @description 查看、生成、上传、切换和跳过产品三视图，并可把当前版本存入素材库（Agent 生成的版本标注为 AI 生成）。审核与生成期间锁定修改操作，存入素材库不受限制。
 */
import { CloudUploadOutlined, HistoryOutlined, ReloadOutlined } from '@ant-design/icons'
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, App, Button, Card, Flex, Result, Skeleton } from 'antd'
import { useState } from 'react'
import { getErrorMessage } from '@/lib/request'
import {
  useConfirmProductViews,
  useGenerateProductViews,
  type useProductViews,
  useSelectProductView,
  useUploadProductView,
} from '../api/product-views.api'
import { useSaveProductViewToLibrary } from '../api/asset-library.api'
import { useElapsedSeconds } from '../hooks/useElapsedSeconds'
import {
  buildViewUploadForm,
  formatWaited,
  productViewErrorMessage,
  runningSince,
  selectableVersions,
} from '../product-views'
import { ProductViewCard } from './ProductViewCard'
import { ProductViewsFallbackCard } from './ProductViewsFallbackCard'
import { ProductViewUploadButton, ProductViewsStatusExtra } from './ProductViewsHeader'
import { ProductViewsModals } from './ProductViewsModals'

export function ProductViewsPanel({
  generation,
  query,
  onConfirmed,
  locked,
}: {
  query: ReturnType<typeof useProductViews>
  locked: boolean
  onConfirmed: () => void
  generation: VideoGeneration
}): React.JSX.Element {
  const { message } = App.useApp()
  const { data: set, isLoading, error, refetch } = query
  const generate = useGenerateProductViews()
  const upload = useUploadProductView()
  const select = useSelectProductView()
  const confirm = useConfirmProductViews()
  const [regenerating, setRegenerating] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const [savingToLibrary, setSavingToLibrary] = useState(false)
  const saveToLibrary = useSaveProductViewToLibrary()
  const waited = useElapsedSeconds(runningSince(set), Boolean(set?.running))

  const wrap = (body: React.ReactNode, extra?: React.ReactNode): React.JSX.Element => (
    <Card title="产品三视图" size="small" extra={extra}>
      {body}
    </Card>
  )

  if (isLoading) return wrap(<Skeleton active paragraph={{ rows: 6 }} />)
  if (!set || error)
    return wrap(
      <Result
        status="error"
        title={productViewErrorMessage(getErrorMessage(error))}
        extra={<Button onClick={() => void refetch()}>重试</Button>}
      />,
    )

  const busy =
    locked ||
    confirm.isPending ||
    set.running ||
    generate.isPending ||
    upload.isPending ||
    select.isPending
  const versionCount = selectableVersions(set).length

  const run = async (action: () => Promise<unknown>, success: string): Promise<void> => {
    try {
      await action()
      message.success(success)
    } catch (err) {
      message.error(productViewErrorMessage(getErrorMessage(err)))
    }
  }

  const submitGenerate = (note: string): void =>
    void run(async () => {
      await generate.mutateAsync({ generationId: generation.id, body: note ? { note } : {} })
      setRegenerating(false)
    }, '已开始生成设定图，完成后自动刷新')

  const submitSkip = (): void =>
    void run(async () => {
      const latest = await confirm.mutateAsync(
        { generationId: generation.id, skipped: true },
        { onError: () => void refetch() },
      )
      if (latest.confirmed && latest.skipped) onConfirmed()
    }, '已确认本片无需产品三视图，进入分镜核对')

  const uploadButton = (label: string): React.JSX.Element => (
    <ProductViewUploadButton
      label={label}
      busy={busy}
      uploading={upload.isPending}
      onInvalid={reason => message.error(reason)}
      onUploadFile={file =>
        void run(
          () =>
            upload.mutateAsync({ generationId: generation.id, form: buildViewUploadForm(file) }),
          '已上传并选用，请重新确认设定图',
        )
      }
    />
  )

  const status = (
    <ProductViewsStatusExtra
      set={set}
      busy={busy}
      confirming={confirm.isPending}
      onConfirm={viewId =>
        void run(async () => {
          const latest = await confirm.mutateAsync(
            { generationId: generation.id, viewId },
            { onError: () => void refetch() },
          )
          if (latest.confirmed && latest.current?.id === viewId) onConfirmed()
        }, '已确认设定图，可以核对分镜并送审')
      }
    />
  )

  const modals = (
    <ProductViewsModals
      set={set}
      busy={busy}
      regenerating={regenerating}
      generating={generate.isPending}
      showHistory={showHistory}
      selectingId={select.isPending ? select.variables?.viewId : undefined}
      savingToLibrary={savingToLibrary}
      savingPending={saveToLibrary.isPending}
      onSubmitGenerate={submitGenerate}
      onCloseRegenerate={() => setRegenerating(false)}
      onSelectVersion={selectedId =>
        void run(
          () => select.mutateAsync({ generationId: generation.id, viewId: selectedId }),
          '已切换，请重新确认设定图',
        )
      }
      onCloseHistory={() => setShowHistory(false)}
      onSubmitSaveToLibrary={body =>
        saveToLibrary.mutateAsync({
          generationId: generation.id,
          viewId: set.current?.id ?? '',
          body,
        })
      }
      onCloseSaveToLibrary={() => setSavingToLibrary(false)}
    />
  )

  if (set.skipped || (!set.current && set.history.length === 0 && !set.running)) {
    const viewId = set.current?.id
    return wrap(
      <>
        <ProductViewsFallbackCard
          set={set}
          generationRunning={generation.running}
          busy={busy}
          generating={generate.isPending}
          confirming={confirm.isPending}
          versionCount={versionCount}
          uploadButton={uploadButton}
          onGenerate={() => (set.current ? setRegenerating(true) : submitGenerate(''))}
          onSkip={submitSkip}
          onUnskip={() =>
            void run(async () => {
              const latest = await confirm.mutateAsync(
                { generationId: generation.id, ...(viewId && { viewId }), skipped: false },
                { onError: () => void refetch() },
              )
              if (latest.confirmed && !latest.skipped) onConfirmed()
            }, '已恢复使用三视图设定图')
          }
          onOpenHistory={() => setShowHistory(true)}
        />
        {modals}
      </>,
      status,
    )
  }

  return wrap(
    <Flex vertical gap={12}>
      {set.running && (
        <Alert
          type="info"
          showIcon
          title={`正在由本机 Agent 生成设定图，已等待 ${formatWaited(waited)}。通常需要 5–15 分钟，可以先离开本页。`}
        />
      )}
      <ProductViewCard set={set}>
        <Flex gap={8} wrap>
          <Button
            type={set.current?.imageUrl ? 'default' : 'primary'}
            icon={<ReloadOutlined />}
            disabled={busy}
            onClick={() => setRegenerating(true)}
          >
            重新生成
          </Button>
          {uploadButton(set.current?.imageUrl ? '上传替换' : '上传三视图')}
          <Button disabled={busy} loading={confirm.isPending} onClick={submitSkip}>
            无需三视图
          </Button>
          {versionCount > 0 && (
            <Button icon={<HistoryOutlined />} onClick={() => setShowHistory(true)}>
              历史版本（{versionCount}）
            </Button>
          )}
          {set.current?.imageUrl && (
            <Button icon={<CloudUploadOutlined />} onClick={() => setSavingToLibrary(true)}>
              存入素材库
            </Button>
          )}
        </Flex>
      </ProductViewCard>
      {modals}
    </Flex>,
    status,
  )
}
