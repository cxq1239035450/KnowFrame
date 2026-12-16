/**
 * @file 素材库浏览
 * @description 素材库页面主体：在图片与背景音乐之间切换，按关键词、标签（图片另按真实性、来源）筛选，切换可用与已归档；图片按网格展示，背景音乐按列表展示并可试听，均分页；可上传、修改、归档与恢复。归档不删除文件，已添加到生成任务的参考图和已合成的成片不受影响。处理加载、空数据与错误三种状态。
 */
import { EditOutlined, InboxOutlined, PlusOutlined, UndoOutlined } from '@ant-design/icons'
import { type Asset, AssetKind, AssetStatus } from '@knowframe/shared'
import {
  App,
  Button,
  Col,
  Empty,
  Flex,
  Pagination,
  Popconfirm,
  Result,
  Row,
  Skeleton,
  Typography,
} from 'antd'
import { useState } from 'react'
import { AssetTile } from '@/components/AssetTile'
import { HelpTip } from '@/components/HelpTip'
import { PageHeader } from '@/components/PageHeader'
import { getErrorMessage } from '@/lib/request'
import { useAssets, useUpdateAsset } from '../api/asset-library.api'
import {
  ASSET_PAGE_SIZE,
  type AssetFilters,
  DEFAULT_ASSET_FILTERS,
  assetMeta,
  toAssetListParams,
} from '../asset-library'
import { AssetEditModal } from './AssetEditModal'
import { AssetFilterBar } from './AssetFilterBar'
import { AssetUploadModal } from './AssetUploadModal'
import { AudioAssetList } from './AudioAssetList'
import { AudioUploadModal } from './AudioUploadModal'

const TILE_COL = { xs: 12, sm: 8, md: 6, xl: 4 }

export function AssetLibraryBrowser(): React.JSX.Element {
  const { message } = App.useApp()
  const [filters, setFilters] = useState<AssetFilters>(DEFAULT_ASSET_FILTERS)
  const [page, setPage] = useState(1)
  const [uploading, setUploading] = useState<AssetKind>()
  const [editing, setEditing] = useState<Asset>()
  const { data, isLoading, error, refetch } = useAssets(toAssetListParams(filters, page))
  const update = useUpdateAsset()
  const archived = filters.status === AssetStatus.ARCHIVED
  const audio = filters.kind === AssetKind.AUDIO
  const unit = audio ? '首' : '张'

  const filter = (patch: Partial<AssetFilters>): void => {
    setFilters(current => ({ ...current, ...patch }))
    setPage(1)
  }

  const toggleArchive = (asset: Asset): void =>
    update.mutate(
      {
        id: asset.id,
        body: { status: archived ? AssetStatus.ACTIVE : AssetStatus.ARCHIVED },
      },
      {
        onSuccess: () => void message.success(archived ? '已恢复' : '已归档'),
        onError: err => void message.error(getErrorMessage(err)),
      },
    )

  const actionsOf = (asset: Asset): React.ReactNode[] => [
    <Button
      key="edit"
      type="text"
      size="small"
      icon={<EditOutlined />}
      onClick={() => setEditing(asset)}
    >
      修改
    </Button>,
    archived ? (
      <Button
        key="restore"
        type="text"
        size="small"
        icon={<UndoOutlined />}
        loading={update.isPending && update.variables?.id === asset.id}
        onClick={() => toggleArchive(asset)}
      >
        恢复
      </Button>
    ) : (
      <Popconfirm
        key="archive"
        title={audio ? '归档这首背景音乐？' : '归档这张素材？'}
        description={
          audio
            ? '归档后不再出现在配乐选择中，已合成的成片不受影响。'
            : '归档后不再出现在素材选择中，已添加到任务的参考图不受影响。'
        }
        okText="归档"
        cancelText="取消"
        onConfirm={() => toggleArchive(asset)}
      >
        <Button
          type="text"
          size="small"
          icon={<InboxOutlined />}
          loading={update.isPending && update.variables?.id === asset.id}
        >
          归档
        </Button>
      </Popconfirm>
    ),
  ]

  const emptyText = archived
    ? `没有已归档的${audio ? '背景音乐' : '素材'}`
    : audio
      ? '还没有符合条件的背景音乐，可以上传有授权的音乐，合成成片时选作配乐'
      : '还没有符合条件的素材，可以上传图片，或在生成视频页把参考图、三视图存入素材库'

  const body = isLoading ? (
    <Skeleton active paragraph={{ rows: 6 }} />
  ) : !data ? (
    <Result
      status="error"
      title={getErrorMessage(error)}
      extra={<Button onClick={() => void refetch()}>重试</Button>}
    />
  ) : data.items.length === 0 ? (
    <Empty description={emptyText} />
  ) : (
    <Flex vertical gap={16}>
      {audio ? (
        <AudioAssetList items={data.items} actionsOf={actionsOf} />
      ) : (
        <Row gutter={[12, 12]}>
          {data.items.map(asset => (
            <Col key={asset.id} {...TILE_COL}>
              <AssetTile
                asset={asset}
                actions={actionsOf(asset)}
                meta={
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {assetMeta(asset)}
                  </Typography.Text>
                }
              />
            </Col>
          ))}
        </Row>
      )}
      <Pagination
        align="end"
        current={page}
        pageSize={ASSET_PAGE_SIZE}
        total={data.total}
        showSizeChanger={false}
        showTotal={total => `共 ${total} ${unit}`}
        onChange={setPage}
      />
    </Flex>
  )

  return (
    <div>
      <PageHeader
        title="素材库"
        description={
          <>
            保存本企业的产品图、实拍图和有授权的背景音乐，制作视频时直接选用。{' '}
            <HelpTip title="图片请标注是否实拍，Agent 不会把 AI 生成的图当作实拍依据；背景音乐需填写授权说明，合成成片时可选作配乐。" />
          </>
        }
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setUploading(filters.kind)}>
            {audio ? '上传背景音乐' : '上传素材'}
          </Button>
        }
      />
      <AssetFilterBar filters={filters} onChange={filter} />
      {body}
      <AssetUploadModal
        open={uploading === AssetKind.IMAGE}
        onClose={() => setUploading(undefined)}
      />
      <AudioUploadModal
        open={uploading === AssetKind.AUDIO}
        onClose={() => setUploading(undefined)}
      />
      <AssetEditModal asset={editing} onClose={() => setEditing(undefined)} />
    </div>
  )
}
