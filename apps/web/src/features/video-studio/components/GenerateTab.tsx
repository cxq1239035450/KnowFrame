/**
 * @file “素材与脚本”标签页
 * @description 新建时展示完整创作表单，有任务时并排展示素材与脚本，生成记录可切换当前任务。
 */
import { Col, Flex, Row } from 'antd'
import { useRef } from 'react'
import { GenerationBrief } from './GenerationBrief'
import { GenerationForm } from './GenerationForm'
import { GenerationHistory } from './GenerationHistory'
import { GenerationPanel } from './GenerationPanel'

interface GenerateTabProps {
  generationId: string | undefined
  onOpenGeneration: (id: string) => void
  onNewGeneration: () => void
  onViewPublications: (renderId: string) => void
  onProduce: (generationId: string) => void
}

export function GenerateTab({
  generationId,
  onOpenGeneration,
  onNewGeneration,
  onViewPublications,
  onProduce,
}: GenerateTabProps): React.JSX.Element {
  const topRef = useRef<HTMLDivElement>(null)

  const openFromHistory = (id: string): void => {
    onOpenGeneration(id)
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <Flex vertical gap={16}>
      <div ref={topRef} className="video-brief-start">
        {generationId ? (
          <Row gutter={[16, 16]} align="top">
            <Col xs={24} lg={9}>
              <GenerationBrief generationId={generationId} onNew={onNewGeneration} />
            </Col>
            <Col xs={24} lg={15}>
              <GenerationPanel
                generationId={generationId}
                onViewPublications={onViewPublications}
                onProduce={onProduce}
              />
            </Col>
          </Row>
        ) : (
          <GenerationForm onCreated={generation => openFromHistory(generation.id)} />
        )}
      </div>
      <GenerationHistory selectedId={generationId} onOpen={openFromHistory} />
    </Flex>
  )
}
