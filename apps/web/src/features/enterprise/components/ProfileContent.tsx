/**
 * @file 企业画像内容
 * @description 展示画像的简介、主营行业、产品、应用场景、目标客户、卖点、目标市场、采集与分析用的关键词与 Hashtag、想要与不想要的内容，以及画像依据的官网页面（打开原页面）。
 */
import type { EnterpriseProfileContent } from '@knowframe/shared'
import { Descriptions, Flex, Typography } from 'antd'
import { ValueTags } from './EnterpriseTags'

export function ProfileContent({
  content,
}: {
  content: EnterpriseProfileContent
}): React.JSX.Element {
  return (
    <Descriptions size="small" column={1} bordered styles={{ label: { width: 120 } }}>
      <Descriptions.Item label="简介">
        <Typography.Paragraph style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
          {content.summary}
        </Typography.Paragraph>
      </Descriptions.Item>
      <Descriptions.Item label="主营行业">{content.industry}</Descriptions.Item>
      <Descriptions.Item label="产品">
        <Flex vertical gap={4}>
          {content.products.map(product => (
            <Typography.Text key={`${product.category}-${product.name}`}>
              <Typography.Text strong>{product.name}</Typography.Text>
              <Typography.Text type="secondary">（{product.category}）</Typography.Text>
              {product.description && ` ${product.description}`}
            </Typography.Text>
          ))}
        </Flex>
      </Descriptions.Item>
      <Descriptions.Item label="应用场景">
        <ValueTags values={content.applications} />
      </Descriptions.Item>
      <Descriptions.Item label="目标客户">
        <ValueTags values={content.targetCustomers} />
      </Descriptions.Item>
      <Descriptions.Item label="卖点">
        <ValueTags values={content.sellingPoints} />
      </Descriptions.Item>
      <Descriptions.Item label="目标市场">
        <ValueTags values={content.markets} />
      </Descriptions.Item>
      <Descriptions.Item label="关键词">
        <ValueTags values={content.keywords} color="blue" />
      </Descriptions.Item>
      <Descriptions.Item label="Hashtag">
        <ValueTags values={content.hashtags} color="cyan" />
      </Descriptions.Item>
      <Descriptions.Item label="想要的内容">
        <ValueTags values={content.wantedContent} color="green" />
      </Descriptions.Item>
      <Descriptions.Item label="不想要的内容">
        <ValueTags values={content.excludedContent} color="red" />
      </Descriptions.Item>
      <Descriptions.Item label="依据页面">
        {content.evidence.length === 0 ? (
          <Typography.Text type="secondary">—</Typography.Text>
        ) : (
          <Flex vertical gap={4}>
            {content.evidence.map(item => (
              <Typography.Text key={item.url}>
                <Typography.Link href={item.url} target="_blank" rel="noreferrer">
                  {item.url}
                </Typography.Link>
                <Typography.Text type="secondary"> {item.note}</Typography.Text>
              </Typography.Text>
            ))}
          </Flex>
        )}
      </Descriptions.Item>
    </Descriptions>
  )
}
