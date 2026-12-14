/**
 * @file 素材库浏览
 * @description 素材库页面主体：按关键词、标签、真实性、来源筛选，切换可用与已归档，网格展示素材并分页；可上传、修改、归档与恢复素材。归档不删除文件，已添加到生成任务的参考图不受影响。处理加载、空数据与错误三种状态。
 */
import { EditOutlined, InboxOutlined, PlusOutlined, UndoOutlined } from '@ant-design/icons'
import { type Asset, AssetStatus } from '@knowframe/shared'
import {
  App,
  Button,
  Col,
  Empty,
  Flex,
  Input,
  Pagination,
  Popconfirm,
  Result,
  Row,
  Segmented,
  Select,
  Skeleton,
  Typography,
} from 'antd'
import { useState } from 'react'
import { AssetTile } from '@/components/AssetTile'
import { HelpTip } from '@/components/HelpTip'
import { PageHeader } from '@/components/PageHeader'
import { ASSET_AUTHENTICITY_OPTIONS, ASSET_SOURCE_OPTIONS } from '@/lib/asset-library'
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
import { AssetUploadModal } from './AssetUploadModal'

const TILE_COL = { xs: 12, sm: 8, md: 6, xl: 4 }

export function AssetLibraryBrowser(): React.JSX.Element {
  const { message } = App.useApp()
  const [filters, setFilters] = useState<AssetFilters>(DEFAULT_ASSET_FILTERS)
  const [page, setPage] = useState(1)
  const [uploading, setUploading] = useState(false)
  const [editing, setEditing] = useState<Asset>()
  const { data, isLoading, error, refetch } = useAssets(toAssetListParams(filters, page))
  const update = useUpdateAsset()
  const archived = filters.status === AssetStatus.ARCHIVED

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
        title="归档这张素材？"
        description="归档后不再出现在素材选择中，已添加到任务的参考图不受影响。"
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

  const body = isLoading ? (
    <Skeleton active paragraph={{ rows: 6 }} />
  ) : !data ? (
    <Result
      status="error"
      title={getErrorMessage(error)}
      extra={<Button onClick={() => void refetch()}>重试</Button>}
    />
  ) : data.items.length === 0 ? (
    <Empty
      description={
        archived
          ? '没有已归档的素材'
          : '还没有符合条件的素材，可以上传图片，或在生成视频页把参考图、三视图存入素材库'
      }
    />
  ) : (
    <Flex vertical gap={16}>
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
      <Pagination
        align="end"
        current={page}
        pageSize={ASSET_PAGE_SIZE}
        total={data.total}
        showSizeChanger={false}
        showTotal={total => `共 ${total} 张`}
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
            保存本企业的产品图和实拍图，生成视频时直接选用。{' '}
            <HelpTip title="可保存产品图、实拍图和设定图。请标注是否实拍，Agent 不会把 AI 生成的图当作实拍依据。" />
          </>
        }
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => setUploading(true)}>
            上传素材
          </Button>
        }
      />
      <Flex gap={8} wrap style={{ marginBottom: 16 }}>
        <Segmented
          value={filters.status}
          options={[
            { value: AssetStatus.ACTIVE, label: '可用' },
            { value: AssetStatus.ARCHIVED, label: '已归档' },
          ]}
          onChange={status => filter({ status })}
        />
        <Input.Search
          allowClear
          placeholder="搜索名称、描述或标签"
          style={{ width: 240 }}
          onSearch={keyword => filter({ keyword })}
        />
        <Input.Search
          allowClear
          placeholder="按标签筛选"
          style={{ width: 160 }}
          onSearch={tag => filter({ tag })}
        />
        <Select
          allowClear
          placeholder="真实性"
          style={{ width: 120 }}
          options={ASSET_AUTHENTICITY_OPTIONS}
          value={filters.authenticity}
          onChange={authenticity => filter({ authenticity })}
        />
        <Select
          allowClear
          placeholder="来源"
          style={{ width: 130 }}
          options={ASSET_SOURCE_OPTIONS}
          value={filters.source}
          onChange={source => filter({ source })}
        />
      </Flex>
      {body}
      <AssetUploadModal open={uploading} onClose={() => setUploading(false)} />
      <AssetEditModal asset={editing} onClose={() => setEditing(undefined)} />
    </div>
  )
}
