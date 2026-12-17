/**
 * @file 采集批次详情抽屉
 * @description 展示采集批次的参数、状态、bot 评分表（失败可重新校验；采集成功但没有内容时不展示评分表）、爆款内容批次的爆款规律总结，以及该批次采集到的内容（采集中边采边存的内容随轮询陆续出现）。顶部只显示一条优先级最高的提示（刷新或重新校验失败、采集失败、没有内容），采集失败或没有内容时提供“重新采集”（按原参数打开新建采集）；批次完成后主按钮进入本批结果列表，有入库候选时可去审批。采集、校验或总结进行中由 hook 自动轮询。
 */
import { ArrowRightOutlined, AuditOutlined, RedoOutlined } from '@ant-design/icons'
import { type IntelCollection, IntelCollectionStatus } from '@knowframe/shared'
import { Button, Drawer, Flex, Result, Spin, Typography } from 'antd'
import { Link } from 'react-router'
import { NoticeAlert } from '@/components/NoticeAlert'
import { ScorecardCard } from '@/components/ScorecardCard'
import { collectionApprovalsUrl, collectionResultsUrl } from '@/lib/flow-links'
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

function NextSteps({ collection }: { collection: IntelCollection }): React.JSX.Element | null {
  if (collection.status !== 'completed' || getEmptyCollectionHint(collection)) return null
  return (
    <Flex gap={8} wrap>
      <Link to={collectionResultsUrl(collection)}>
        <Button type="primary">
          查看本批结果 <ArrowRightOutlined />
        </Button>
      </Link>
      {collection.candidateCount > 0 && (
        <Link to={collectionApprovalsUrl(collection)}>
          <Button icon={<AuditOutlined />}>审批本批候选 →</Button>
        </Link>
      )}
    </Flex>
  )
}

interface CollectionDrawerProps {
  collectionId: string | undefined
  onClose: () => void
  onOpenVideo: (id: string) => void
  /** 按原批次参数重新发起采集 */
  onRecollect: (collection: IntelCollection) => void
}

export function CollectionDrawer({
  collectionId,
  onClose,
  onOpenVideo,
  onRecollect,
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
    const recollect = (
      <Button size="small" icon={<RedoOutlined />} onClick={() => onRecollect(collection)}>
        重新采集
      </Button>
    )
    return (
      <Flex vertical gap={12}>
        <NoticeAlert
          items={[
            error && { kind: 'error', title: `刷新失败：${getErrorMessage(error)}` },
            retry.error && {
              kind: 'error',
              title: `重新校验失败：${getErrorMessage(retry.error)}`,
            },
            collection.error &&
              (collection.status === IntelCollectionStatus.FAILED
                ? { kind: 'failure', title: `采集失败：${collection.error}`, action: recollect }
                : { kind: 'notice', title: collection.error }),
            empty && { kind: 'notice', title: empty.reason, help: empty.advice, action: recollect },
          ]}
        />
        <NextSteps collection={collection} />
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
            emptyText={
              collection.status === IntelCollectionStatus.COLLECTING
                ? '正在采集，找到的内容会陆续出现在这里'
                : '这个批次没有采集到爆款内容'
            }
            poll={collection.status === IntelCollectionStatus.COLLECTING}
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
