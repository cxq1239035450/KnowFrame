/**
 * @file 情报中心页
 * @description 五个标签页：热点资讯（采集到的资料及来源）、爆款内容（按行业关键词 / Hashtag 采集的 7 个平台版位的爆款内容）、用户画像（Agent 按行业配置 × 版位 × 市场 × 语言从评论与互动推断）、采集批次（手动采集热点资讯或爆款内容、批次列表、bot 评分表与爆款规律总结）、行业采集配置（关键词、Hashtag、版位、市场与语言，每日定时采集状态）；当前标签页与打开的批次、内容详情、画像历史版本保存在 URL 参数中。
 */
import { Card, Flex, Tabs, Typography } from 'antd'
import { CollectionDrawer } from '@/features/intel/components/CollectionDrawer'
import { CollectionForm } from '@/features/intel/components/CollectionForm'
import { CollectionTable } from '@/features/intel/components/CollectionTable'
import { IntelTable } from '@/features/intel/components/IntelTable'
import { PersonaHistoryDrawer } from '@/features/intel/components/PersonaHistoryDrawer'
import { PersonasTab } from '@/features/intel/components/PersonasTab'
import { SocialCollectionForm } from '@/features/intel/components/SocialCollectionForm'
import { SocialVideoDrawer } from '@/features/intel/components/SocialVideoDrawer'
import { SocialVideosTab } from '@/features/intel/components/SocialVideosTab'
import { TopicsTab } from '@/features/intel/components/TopicsTab'
import { parseIntelTab, useIntelParams } from '@/features/intel/hooks/useIntelParams'

export function IntelPage(): React.JSX.Element {
  const params = useIntelParams()

  const items = [
    { key: 'news', label: '热点资讯', children: <IntelTable /> },
    {
      key: 'videos',
      label: '爆款内容',
      children: <SocialVideosTab selectedId={params.videoId} onOpen={params.openVideo} />,
    },
    {
      key: 'personas',
      label: '用户画像',
      children: <PersonasTab onShowHistory={params.openPersonaHistory} />,
    },
    {
      key: 'collections',
      label: '采集批次',
      children: (
        <Flex vertical gap={16}>
          <Card size="small" title="采集热点资讯">
            <CollectionForm onCreated={collection => params.openCollection(collection.id)} />
          </Card>
          <Card size="small" title="采集爆款内容">
            <SocialCollectionForm onCreated={collection => params.openCollection(collection.id)} />
          </Card>
          <Card size="small" title="采集批次">
            <CollectionTable selectedId={params.collectionId} onOpen={params.openCollection} />
          </Card>
        </Flex>
      ),
    },
    { key: 'topics', label: '行业采集配置', children: <TopicsTab /> },
  ]

  return (
    <Flex vertical gap={8}>
      <Typography.Title level={3} style={{ margin: 0 }}>
        情报中心
      </Typography.Title>
      <Typography.Text type="secondary">
        按行业采集配置的关键词与 Hashtag 采集热点资讯，以及 TikTok、YouTube、Instagram、Facebook
        各版位的爆款内容；Agent
        从评论与互动推断分版位的用户画像，并总结每个批次的爆款规律。可手动采集，也可每日定时采集；每个批次由
        bot 校验并给出评分表，新资料、用户画像与爆款规律总结进入入库审批。
      </Typography.Text>
      <Tabs
        activeKey={params.tab}
        items={items}
        onChange={key => params.setTab(parseIntelTab(key))}
      />
      <CollectionDrawer
        collectionId={params.collectionId}
        onClose={() => params.openCollection(undefined)}
        onOpenVideo={params.openVideo}
      />
      <SocialVideoDrawer videoId={params.videoId} onClose={() => params.openVideo(undefined)} />
      <PersonaHistoryDrawer
        group={params.personaHistory}
        onClose={() => params.openPersonaHistory(undefined)}
      />
    </Flex>
  )
}
