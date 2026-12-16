/**
 * @file 素材选择弹窗
 * @description 从素材库挑选一张可用图片：按关键词与真实性筛选、分页浏览，点选后确认。视频工作室用它添加首帧图或参考图，角色库用它给角色添加图片；素材列表由调用方所在功能的 Query hook 提供（只在弹窗打开时查询），本组件不发起请求。超过大小上限、已归档的素材由服务端拒绝并提示；没有素材时可关闭弹窗前往素材库上传。
 */
import { type Asset, type AssetAuthenticity, type PageResult } from '@knowframe/shared'
import type { UseQueryResult } from '@tanstack/react-query'
import {
  Button,
  Col,
  Empty,
  Flex,
  Input,
  Modal,
  Pagination,
  Result,
  Row,
  Select,
  Skeleton,
} from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { ASSET_LIBRARY_PATH } from '@/app/navigation'
import { AssetTile } from '@/components/AssetTile'
import { ASSET_AUTHENTICITY_OPTIONS } from '@/lib/asset-library'
import { getErrorMessage } from '@/lib/request'

const PAGE_SIZE = 12

export interface PickableAssetParams {
  page: number
  pageSize: number
  keyword?: string
  authenticity?: AssetAuthenticity
}

/** 调用方传入模块级定义的 hook，保证每次渲染调用的是同一个 hook */
export type UsePickableAssets = (
  params: PickableAssetParams,
  enabled: boolean,
) => UseQueryResult<PageResult<Asset>>

interface AssetPickerModalProps {
  open: boolean
  title: string
  submitting: boolean
  usePickableAssets: UsePickableAssets
  onPick: (asset: Asset) => void
  onClose: () => void
}

export function AssetPickerModal({
  open,
  title,
  submitting,
  usePickableAssets,
  onPick,
  onClose,
}: AssetPickerModalProps): React.JSX.Element {
  const navigate = useNavigate()
  const [keyword, setKeyword] = useState('')
  const [authenticity, setAuthenticity] = useState<AssetAuthenticity>()
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<Asset>()
  const { data, isLoading, error, refetch } = usePickableAssets(
    {
      page,
      pageSize: PAGE_SIZE,
      ...(keyword && { keyword }),
      ...(authenticity && { authenticity }),
    },
    open,
  )

  const body = isLoading ? (
    <Skeleton active paragraph={{ rows: 4 }} />
  ) : !data ? (
    <Result
      status="error"
      title={getErrorMessage(error)}
      extra={<Button onClick={() => void refetch()}>重试</Button>}
    />
  ) : data.items.length === 0 ? (
    <Empty description="没有符合条件的素材。">
      <Button
        onClick={() => {
          onClose()
          void navigate(ASSET_LIBRARY_PATH)
        }}
      >
        打开素材库
      </Button>
    </Empty>
  ) : (
    <Flex vertical gap={12}>
      <Row gutter={[12, 12]}>
        {data.items.map(asset => (
          <Col key={asset.id} xs={12} sm={8} md={6}>
            <AssetTile
              asset={asset}
              selected={selected?.id === asset.id}
              onClick={() => setSelected(asset)}
            />
          </Col>
        ))}
      </Row>
      <Pagination
        align="end"
        size="small"
        current={page}
        pageSize={PAGE_SIZE}
        total={data.total}
        showSizeChanger={false}
        onChange={setPage}
      />
    </Flex>
  )

  return (
    <Modal
      open={open}
      title={title}
      width={880}
      okText="添加"
      cancelText="取消"
      okButtonProps={{ disabled: !selected }}
      confirmLoading={submitting}
      destroyOnHidden
      afterClose={() => {
        setSelected(undefined)
        setKeyword('')
        setAuthenticity(undefined)
        setPage(1)
      }}
      onOk={() => selected && onPick(selected)}
      onCancel={onClose}
    >
      <Flex gap={8} wrap style={{ marginBottom: 12 }}>
        <Input.Search
          allowClear
          placeholder="搜索名称、描述或标签"
          style={{ width: 260 }}
          onSearch={value => {
            setKeyword(value.trim())
            setPage(1)
          }}
        />
        <Select
          allowClear
          placeholder="真实性"
          style={{ width: 120 }}
          options={ASSET_AUTHENTICITY_OPTIONS}
          value={authenticity}
          onChange={value => {
            setAuthenticity(value)
            setPage(1)
          }}
        />
      </Flex>
      {body}
    </Modal>
  )
}
