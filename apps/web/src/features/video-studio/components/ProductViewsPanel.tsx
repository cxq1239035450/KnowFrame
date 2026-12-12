/**
 * @file 产品三视图设定图面板
 * @description 生成视频页的“1. 产品三视图设定图”：展示当前选用的一张设定图（正面、侧面、背面画在同一张图上）与生成进度（含已等待时长），支持附修改意见重新生成、上传替换、查看并选用历史版本，并由人工确认；确认后才能在下方生成视频，换成其他版本会退回未确认。生成中由 hook 自动轮询。
 */
import { CheckOutlined, HistoryOutlined, ReloadOutlined, UploadOutlined } from '@ant-design/icons'
import { VIDEO_IMAGE_MIME_TYPES, type VideoGeneration } from '@knowframe/shared'
import { Alert, App, Button, Card, Flex, Result, Skeleton, Tag, Tooltip, Upload } from 'antd'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import {
  useConfirmProductViews,
  useGenerateProductViews,
  useProductViews,
  useSelectProductView,
  useUploadProductView,
} from '../api/product-views.api'
import { useElapsedSeconds } from '../hooks/useElapsedSeconds'
import {
  buildViewUploadForm,
  checkConfirmable,
  formatWaited,
  runningSince,
  selectableVersions,
  validateViewImage,
} from '../product-views'
import { ProductViewCard } from './ProductViewCard'
import { ProductViewHistoryModal } from './ProductViewHistoryModal'
import { RegenerateViewsModal } from './RegenerateViewsModal'

export function ProductViewsPanel({
  generation,
}: {
  generation: VideoGeneration
}): React.JSX.Element {
  const { message } = App.useApp()
  const { data: set, isLoading, error } = useProductViews(generation.id, generation.running)
  const generate = useGenerateProductViews()
  const upload = useUploadProductView()
  const select = useSelectProductView()
  const confirm = useConfirmProductViews()
  const [regenerating, setRegenerating] = useState(false)
  const [showHistory, setShowHistory] = useState(false)
  const waited = useElapsedSeconds(runningSince(set), Boolean(set?.running))

  const wrap = (body: React.ReactNode, extra?: React.ReactNode): React.JSX.Element => (
    <Card title="1. 产品三视图设定图" size="small" extra={extra}>
      {body}
    </Card>
  )

  if (isLoading) return wrap(<Skeleton active paragraph={{ rows: 6 }} />)
  if (!set) return wrap(<Result status="error" title={getErrorMessage(error)} />)

  const busy = set.running || generate.isPending || upload.isPending || select.isPending
  const confirmable = checkConfirmable(set)
  const versionCount = selectableVersions(set).length

  const run = async (action: () => Promise<unknown>, success: string): Promise<void> => {
    try {
      await action()
      message.success(success)
    } catch (err) {
      message.error(getErrorMessage(err))
    }
  }

  const submitGenerate = (note: string): void =>
    void run(async () => {
      await generate.mutateAsync({ generationId: generation.id, body: note ? { note } : {} })
      setRegenerating(false)
    }, '已开始生成设定图，完成后自动刷新')

  const uploadButton = (label: string): React.JSX.Element => (
    <Upload
      accept={VIDEO_IMAGE_MIME_TYPES.join(',')}
      showUploadList={false}
      disabled={busy}
      beforeUpload={file => {
        const invalid = validateViewImage(file)
        if (invalid) message.error(invalid)
        else {
          void run(
            () =>
              upload.mutateAsync({ generationId: generation.id, form: buildViewUploadForm(file) }),
            '已上传并选用，请重新确认设定图',
          )
        }
        return false
      }}
    >
      <Button icon={<UploadOutlined />} disabled={busy} loading={upload.isPending}>
        {label}
      </Button>
    </Upload>
  )

  const status = set.confirmed ? (
    <Tag color="success" icon={<CheckOutlined />}>
      <Tooltip title={set.confirmedAt ? formatDateTime(set.confirmedAt) : undefined}>
        已确认
      </Tooltip>
    </Tag>
  ) : (
    <Tag color="warning">待确认</Tag>
  )

  if (!set.current && set.history.length === 0 && !set.running) {
    return wrap(
      <Result
        status="info"
        title={generation.running ? '脚本生成后会自动生成设定图' : '还没有产品三视图设定图'}
        subTitle="设定图包含正面、侧面和背面，用于保持各镜头的产品外观一致。"
        extra={
          <Flex gap={8} justify="center" wrap>
            <Button
              type="primary"
              loading={generate.isPending}
              disabled={generation.running || busy}
              onClick={() => submitGenerate('')}
            >
              生成设定图
            </Button>
            {uploadButton('上传设定图')}
          </Flex>
        }
      />,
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
      {!set.running && confirmable.ok && (
        <Alert
          type="warning"
          showIcon
          title="请检查设定图里正面、侧面、背面的产品外观是否一致、是否与实物相符，确认后才能生成视频。"
        />
      )}
      <ProductViewCard set={set} />
      <Flex gap={8} wrap>
        <Tooltip title={confirmable.ok ? undefined : confirmable.reason}>
          <Button
            type="primary"
            icon={<CheckOutlined />}
            disabled={!confirmable.ok || busy}
            loading={confirm.isPending}
            onClick={() =>
              void run(() => confirm.mutateAsync(generation.id), '已确认设定图，可以生成视频了')
            }
          >
            确认设定图
          </Button>
        </Tooltip>
        <Button icon={<ReloadOutlined />} disabled={busy} onClick={() => setRegenerating(true)}>
          重新生成
        </Button>
        {uploadButton('上传替换')}
        <Button
          icon={<HistoryOutlined />}
          disabled={versionCount === 0}
          onClick={() => setShowHistory(true)}
        >
          历史版本{versionCount ? `（${versionCount}）` : ''}
        </Button>
      </Flex>
      <RegenerateViewsModal
        open={regenerating}
        submitting={generate.isPending}
        onSubmit={submitGenerate}
        onClose={() => setRegenerating(false)}
      />
      <ProductViewHistoryModal
        set={set}
        open={showHistory}
        disabled={busy}
        selectingId={select.isPending ? select.variables?.viewId : undefined}
        onSelect={viewId =>
          void run(
            () => select.mutateAsync({ generationId: generation.id, viewId }),
            '已切换，请重新确认设定图',
          )
        }
        onClose={() => setShowHistory(false)}
      />
    </Flex>,
    status,
  )
}
