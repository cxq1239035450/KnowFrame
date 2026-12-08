/**
 * @file “生成”标签页
 * @description 左侧素材表单、右侧脚本与提示词面板，下方生成记录；打开的生成任务 id 由页面通过 URL 参数传入。
 */
import { Col, Flex, Row } from 'antd'
import { useRef } from 'react'
import { GenerationForm } from './GenerationForm'
import { GenerationHistory } from './GenerationHistory'
import { GenerationPanel } from './GenerationPanel'

interface GenerateTabProps {
  generationId: string | undefined
  onOpenGeneration: (id: string) => void
  onRate: (renderId: string) => void
  onViewPublications: (renderId: string) => void
}

export function GenerateTab({
  generationId,
  onOpenGeneration,
  onRate,
  onViewPublications,
}: GenerateTabProps): React.JSX.Element {
  const topRef = useRef<HTMLDivElement>(null)

  const openFromHistory = (id: string): void => {
    onOpenGeneration(id)
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <Flex vertical gap={16}>
      <div ref={topRef} />
      <Row gutter={[16, 16]} align="top">
        <Col xs={24} lg={10}>
          <GenerationForm onCreated={generation => onOpenGeneration(generation.id)} />
        </Col>
        <Col xs={24} lg={14}>
          <GenerationPanel
            generationId={generationId}
            onRate={onRate}
            onViewPublications={onViewPublications}
          />
        </Col>
      </Row>
      <GenerationHistory selectedId={generationId} onOpen={openFromHistory} onRate={onRate} />
    </Flex>
  )
}
