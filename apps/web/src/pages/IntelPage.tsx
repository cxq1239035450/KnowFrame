/**
 * @file 情报中心页
 * @description 按 URL 中的 tab 参数只渲染一个子视图（由侧边导航切换，页面内不再重复标签栏）：热点资讯、爆款内容、用户画像、采集批次、行业采集配置；页头显示当前子视图名称、一句话说明与问号提示，采集批次视图的主按钮为“新建采集”并提示当前企业的画像生成状态。新建采集抽屉由本页统一打开，可从行业采集配置“立即采集”或从批次“重新采集”带入参数。打开的批次、结果的批次过滤、内容详情与画像历史版本保存在 URL 参数中，对应抽屉始终挂载。
 */
import { PlusOutlined } from '@ant-design/icons'
import { Button, Card } from 'antd'
import { useState } from 'react'
import { EnterpriseProfileRequiredAlert } from '@/components/EnterpriseProfileRequiredAlert'
import { HelpTip } from '@/components/HelpTip'
import { PageHeader } from '@/components/PageHeader'
import {
  type CollectionPreset,
  presetFromCollection,
  presetFromTopic,
} from '@/features/intel/collection-preset'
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

/** 每次打开都重新挂载抽屉，使表单按这一次的预填初始化 */
interface CreatingState {
  key: number
  preset?: CollectionPreset
}

interface IntelViewProps {
  params: IntelParams
  onCreate: (preset?: CollectionPreset) => void
}

function IntelView({ params, onCreate }: IntelViewProps): React.JSX.Element {
  switch (params.tab) {
    case 'news':
      return (
        <Card size="small">
          <IntelTable batchId={params.batchId} onClearBatch={params.clearBatch} />
        </Card>
      )
    case 'videos':
      return (
        <Card size="small">
          <SocialVideosTab
            selectedId={params.videoId}
            onOpen={params.openVideo}
            batchId={params.batchId}
            onClearBatch={params.clearBatch}
          />
        </Card>
      )
    case 'personas':
      return <PersonasTab onShowHistory={params.openPersonaHistory} />
    case 'collections':
      return (
        <Card size="small">
          <CollectionTable
            selectedId={params.collectionId}
            onOpen={params.openCollection}
            onCreate={() => onCreate()}
          />
        </Card>
      )
    case 'topics':
      return <TopicsTab onCollect={topic => onCreate(topic && presetFromTopic(topic))} />
  }
}

export function IntelPage(): React.JSX.Element {
  const params = useIntelParams()
  const [creating, setCreating] = useState<CreatingState | null>(null)
  const meta = INTEL_VIEW_META[params.tab]
  const openCreate = (preset?: CollectionPreset): void =>
    setCreating(previous => ({ key: (previous?.key ?? 0) + 1, preset }))

  return (
    <div>
      <PageHeader
        title={meta.title}
        description={
          <>
            {meta.description} {meta.help && <HelpTip title={meta.help} />}
          </>
        }
        extra={
          params.tab === 'collections' ? (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => openCreate()}>
              新建采集
            </Button>
          ) : undefined
        }
      />
      {params.tab === 'collections' && <EnterpriseProfileRequiredAlert />}
      <IntelView params={params} onCreate={openCreate} />
      {creating && (
        <CollectionCreateDrawer
          key={creating.key}
          open
          preset={creating.preset}
          onClose={() => setCreating(null)}
          onCreated={collection => {
            setCreating(null)
            if (params.tab !== 'collections') params.setTab('collections')
            params.openCollection(collection.id)
          }}
        />
      )}
      <CollectionDrawer
        collectionId={params.collectionId}
        onClose={() => params.openCollection(undefined)}
        onOpenVideo={params.openVideo}
        onRecollect={collection => {
          params.openCollection(undefined)
          openCreate(presetFromCollection(collection))
        }}
      />
      <SocialVideoDrawer videoId={params.videoId} onClose={() => params.openVideo(undefined)} />
      <PersonaHistoryDrawer
        group={params.personaHistory}
        onClose={() => params.openPersonaHistory(undefined)}
      />
    </div>
  )
}
