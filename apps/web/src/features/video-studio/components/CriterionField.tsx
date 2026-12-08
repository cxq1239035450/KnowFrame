/**
 * @file 评分维度
 * @description 单个评分维度：名称与说明、1–5 星评分（必填）以及该维度的预置标签。
 */
import { RATING_MAX_SCORE, RATING_TAGS, type RatingCriterion } from '@knowframe/shared'
import { Flex, Form, Rate, Tag, Typography } from 'antd'
import { SCORE_HINTS } from '../rating-form'

export function CriterionField({ criterion }: { criterion: RatingCriterion }): React.JSX.Element {
  return (
    <Flex
      vertical
      gap={4}
      style={{ padding: '10px 0', borderTop: '1px solid rgba(5, 5, 5, 0.06)' }}
    >
      <Flex gap={8} align="baseline" wrap>
        <Typography.Text strong>{criterion.label}</Typography.Text>
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {criterion.description}
        </Typography.Text>
      </Flex>
      <Form.Item
        name={['scores', criterion.key]}
        rules={[{ required: true, message: `请为“${criterion.label}”打分` }]}
        style={{ marginBottom: 4 }}
      >
        <Rate count={RATING_MAX_SCORE} tooltips={SCORE_HINTS} allowClear={false} />
      </Form.Item>
      <Form.Item name={['tags', criterion.key]} noStyle>
        <Tag.CheckableTagGroup multiple options={[...RATING_TAGS[criterion.key]]} />
      </Form.Item>
    </Flex>
  )
}
