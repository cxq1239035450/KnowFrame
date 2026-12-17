/**
 * @file 创意方向列表
 * @description 对话创建时助手给出的 2～3 个创意方向：标题、开头钩子、结构步骤、卖点顺序与预估镜头数。点击选择一个方向（再次点击取消），选定的方向会写进脚本提示词；“换一批方向”请助手重新给出。
 */
import { CheckCircleFilled, ReloadOutlined } from '@ant-design/icons'
import type { VideoCreativeDirection } from '@knowframe/shared'
import { Button, Card, Flex, Tag, Typography, theme } from 'antd'

interface Props {
  directions: readonly VideoCreativeDirection[]
  selectedId: string | null
  disabled: boolean
  onSelect: (id: string) => void
  onRefresh: () => void
}

export function CreativeDirectionList({
  directions,
  selectedId,
  disabled,
  onSelect,
  onRefresh,
}: Props): React.JSX.Element {
  const { token } = theme.useToken()
  return (
    <Card
      size="small"
      title="创意方向"
      extra={
        <Button
          size="small"
          icon={<ReloadOutlined />}
          disabled={disabled || directions.length === 0}
          onClick={onRefresh}
        >
          换一批方向
        </Button>
      }
    >
      {directions.length === 0 ? (
        <Typography.Text type="secondary">
          说说产品、受众和投放平台，助手会给出 2～3 个创意方向供你选择。
        </Typography.Text>
      ) : (
        <Flex vertical gap={8} role="radiogroup" aria-label="创意方向">
          {directions.map(direction => {
            const selected = direction.id === selectedId
            const select = (): void => {
              if (!disabled) onSelect(direction.id)
            }
            return (
              <div
                key={direction.id}
                role="radio"
                aria-checked={selected}
                aria-disabled={disabled}
                tabIndex={disabled ? -1 : 0}
                className="brief-direction"
                style={{
                  borderColor: selected ? token.colorPrimary : token.colorBorderSecondary,
                  background: selected ? token.colorPrimaryBg : token.colorBgContainer,
                  borderRadius: token.borderRadiusLG,
                  cursor: disabled ? 'not-allowed' : 'pointer',
                }}
                onClick={select}
                onKeyDown={event => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  select()
                }}
              >
                <Flex align="center" gap={6}>
                  <Tag style={{ marginInlineEnd: 0 }}>{direction.id}</Tag>
                  <Typography.Text strong style={{ flex: 1 }}>
                    {direction.title}
                  </Typography.Text>
                  {selected && <CheckCircleFilled style={{ color: token.colorPrimary }} />}
                </Flex>
                <Typography.Paragraph style={{ margin: '6px 0 4px' }}>
                  开头：{direction.hook}
                </Typography.Paragraph>
                <ol className="brief-direction-steps">
                  {direction.structure.map((step, index) => (
                    <li key={index}>{step}</li>
                  ))}
                </ol>
                <Flex gap={4} wrap align="center">
                  {direction.sellingPoints.map(point => (
                    <Tag key={point} bordered={false} color="blue">
                      {point}
                    </Tag>
                  ))}
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    预估 {direction.shotCount} 镜
                  </Typography.Text>
                </Flex>
              </div>
            )
          })}
        </Flex>
      )}
    </Card>
  )
}
