/**
 * @file 新建采集抽屉
 * @description 采集批次页的“新建采集”入口：先选择采集类型（热点资讯 / 爆款内容），再填写对应的手动采集表单（可带入行业采集配置或原批次的参数）；创建成功后由上层关闭抽屉并打开新批次的详情。关闭时销毁表单，下次打开重新填写。
 */
import { type IntelCollection, IntelCollectionKind } from '@knowframe/shared'
import { Drawer, Flex, Segmented, Typography } from 'antd'
import { useState } from 'react'
import type { CollectionPreset } from '../collection-preset'
import { COLLECTION_KIND_OPTIONS } from '../social-labels'
import { CollectionForm } from './CollectionForm'
import { SocialCollectionForm } from './SocialCollectionForm'

const KIND_HINTS: Record<IntelCollectionKind, string> = {
  [IntelCollectionKind.NEWS]: '按关键词采集行业资讯与文章，采集后经 bot 校验，可提交入库审批。',
  [IntelCollectionKind.SOCIAL]:
    '按关键词或 Hashtag 采集各平台版位的爆款内容，用于拆解、用户画像与爆款规律总结。',
}

interface CollectionCreateDrawerProps {
  open: boolean
  /** 预填的采集类型与参数；挂载时读取，换一份预填需要重新挂载 */
  preset?: CollectionPreset
  onClose: () => void
  onCreated: (collection: IntelCollection) => void
}

export function CollectionCreateDrawer({
  open,
  preset,
  onClose,
  onCreated,
}: CollectionCreateDrawerProps): React.JSX.Element {
  const [kind, setKind] = useState<IntelCollectionKind>(preset?.kind ?? IntelCollectionKind.NEWS)

  return (
    <Drawer open={open} onClose={onClose} size={640} title="新建采集" destroyOnHidden>
      <Flex vertical gap={16}>
        <Flex vertical gap={8}>
          <Segmented<IntelCollectionKind>
            block
            aria-label="采集类型"
            options={COLLECTION_KIND_OPTIONS}
            value={kind}
            onChange={setKind}
          />
          <Typography.Text type="secondary">{KIND_HINTS[kind]}</Typography.Text>
        </Flex>
        {kind === IntelCollectionKind.NEWS ? (
          <CollectionForm onCreated={onCreated} preset={preset?.news} />
        ) : (
          <SocialCollectionForm onCreated={onCreated} preset={preset?.social} />
        )}
      </Flex>
    </Drawer>
  )
}
