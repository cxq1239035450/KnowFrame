/**
 * @file 采集批次详情抽屉
 * @description 展示采集批次的参数、状态与失败原因、bot 评分表（失败可重新校验；采集成功但没有内容时改为说明原因与调整建议，不展示评分表）、爆款内容批次的爆款规律总结（按状态显示生成中、失败原因，可重新生成），以及该批次采集到的内容：热点资讯批次为资料列表，爆款内容批次为内容列表（点击打开详情）；采集、校验或总结进行中由 hook 自动轮询。
 */
import type { IntelCollection } from '@knowframe/shared'
import { Alert, Drawer, Flex, Result, Spin, Typography } from 'antd'
import { ScorecardCard } from '@/components/ScorecardCard'
import { ApiError, getErrorMessage } from '@/lib/request'
import { useIntelCollection, useRetryCollectionReview } from '../api/intel.api'
import { getEmptyCollectionHint, getReviewSubject } from '../intel-collection'
import { CollectionItemsTable } from './CollectionItemsTable'
import { CollectionStatusTag } from './CollectionStatusTag'
import { CollectionSummary } from './CollectionSummary'
import { SocialVideoTable } from './SocialVideoTable'
import { TrendSummarySection } from './TrendSummarySection'

/** 采集失败或没有采集到内容的批次没有可校验的资料，不展示校验区 */
function showReview(collection: IntelCollection): boolean {
  if (getEmptyCollectionHint(collection)) return false
  return collection.status === 'reviewing' || collection.status === 'completed'
}

interface CollectionDrawerProps {
  collectionId: string | undefined
  onClose: () => void
  onOpenVideo: (id: string) => void
}

export function CollectionDrawer({
  collectionId,
  onClose,
  onOpenVideo,
}: CollectionDrawerProps): React.JSX.Element {
  const { data: collection, isLoading, error } = useIntelCollection(collectionId)
  const retry = useRetryCollectionReview()

  const body = (): React.ReactNode => {
    if (isLoading) return <Spin />
    if (!collection) {
      const notFound = error instanceof ApiError && (error.status === 404 || error.status === 400)
      return (
        <Result
          status={notFound ? '404' : 'error'}
          title={notFound ? '采集批次不存在' : getErrorMessage(error)}
        />
      )
    }
    const social = collection.kind === 'social'
    const empty = getEmptyCollectionHint(collection)
    return (
      <Flex vertical gap={12}>
        {error && <Alert type="warning" showIcon title={`刷新失败：${getErrorMessage(error)}`} />}
        {collection.error && (
          <Alert type="error" showIcon title={`采集失败：${collection.error}`} />
        )}
        {retry.error && (
          <Alert type="error" showIcon title={`重新校验失败：${getErrorMessage(retry.error)}`} />
        )}
        {empty && <Alert type="info" showIcon title={empty.reason} description={empty.advice} />}
        <CollectionSummary collection={collection} />
        {showReview(collection) && (
          <ScorecardCard
            review={collection.review}
            subject={getReviewSubject(collection)}
            retrying={retry.isPending}
            onRetry={() => retry.mutate(collection.id)}
          />
        )}
        <TrendSummarySection collection={collection} />
        <Typography.Text strong>{social ? '本批次爆款内容' : '本批次资料'}</Typography.Text>
        {social ? (
          <SocialVideoTable
            key={collection.id}
            query={{ collectionId: collection.id }}
            onOpen={onOpenVideo}
            size="small"
            pageSize={10}
            emptyText="这个批次没有采集到爆款内容"
          />
        ) : (
          <CollectionItemsTable key={collection.id} collectionId={collection.id} />
        )}
      </Flex>
    )
  }

  return (
    <Drawer
      open={Boolean(collectionId)}
      onClose={onClose}
      size={760}
      title={
        <Flex gap={8} align="center">
          <span>采集批次</span>
          {collection && <CollectionStatusTag collection={collection} />}
        </Flex>
      }
      destroyOnHidden
    >
      {body()}
    </Drawer>
  )
}
