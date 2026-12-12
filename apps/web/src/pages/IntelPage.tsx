/**
 * @file 情报中心页
 * @description 按 URL 中的 tab 参数只渲染一个子视图（由侧边导航切换，页面内不再重复标签栏）：热点资讯、爆款内容、用户画像、采集批次（列表在前，“新建采集”抽屉中选择热点资讯或爆款内容后发起）、行业采集配置；页头显示当前子视图名称与一句话说明；采集批次视图提示当前企业的画像生成状态。打开的批次、内容详情与画像历史版本保存在 URL 参数中，对应抽屉始终挂载。
 */
import { PlusOutlined } from '@ant-design/icons'
import { Button, Card } from 'antd'
import { useState } from 'react'
import { EnterpriseProfileRequiredAlert } from '@/components/EnterpriseProfileRequiredAlert'
import { PageHeader } from '@/components/PageHeader'
import { CollectionCreateDrawer } from '@/features/intel/components/CollectionCreateDrawer'
import { CollectionDrawer } from '@/features/intel/components/CollectionDrawer'
import { CollectionTable } from '@/features/intel/components/CollectionTable'
import { IntelTable } from '@/features/intel/components/IntelTable'
import { PersonaHistoryDrawer } from '@/features/intel/components/PersonaHistoryDrawer'
import { PersonasTab } from '@/features/intel/components/PersonasTab'
import { SocialVideoDrawer } from '@/features/intel/components/SocialVideoDrawer'
import { SocialVideosTab } from '@/features/intel/components/SocialVideosTab'
import { TopicsTab } from '@/features/intel/components/TopicsTab'
import { type IntelParams, useIntelParams } from '@/features/intel/hooks/useIntelParams'
import { INTEL_VIEW_META } from '@/features/intel/intel-views'

function IntelView({ params }: { params: IntelParams }): React.JSX.Element {
  switch (params.tab) {
    case 'news':
      return (
        <Card size="small">
          <IntelTable />
        </Card>
      )
    case 'videos':
      return (
        <Card size="small">
          <SocialVideosTab selectedId={params.videoId} onOpen={params.openVideo} />
        </Card>
      )
    case 'personas':
      return <PersonasTab onShowHistory={params.openPersonaHistory} />
    case 'collections':
      return (
        <Card size="small">
          <CollectionTable selectedId={params.collectionId} onOpen={params.openCollection} />
        </Card>
      )
    case 'topics':
      return <TopicsTab />
  }
}

export function IntelPage(): React.JSX.Element {
  const params = useIntelParams()
  const [creating, setCreating] = useState(false)
  const meta = INTEL_VIEW_META[params.tab]

  return (
    <div>
      <PageHeader
        title={meta.title}
        description={meta.description}
        extra={
          params.tab === 'collections' ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreating(true)}>
              新建采集
            </Button>
          ) : undefined
        }
      />
      {params.tab === 'collections' && <EnterpriseProfileRequiredAlert />}
      <IntelView params={params} />
      <CollectionCreateDrawer
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={collection => {
          setCreating(false)
          params.openCollection(collection.id)
        }}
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
    </div>
  )
}
