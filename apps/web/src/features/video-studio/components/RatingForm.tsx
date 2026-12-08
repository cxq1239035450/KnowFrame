/**
 * @file 评分表单
 * @description 对一条成片按 5 个维度打分并选择标签、填写评语；有该评分人的已有评分时预先填入，再次提交会覆盖原评分。
 */
import {
  RATING_CRITERIA,
  RATING_MAX_COMMENT,
  RATING_MAX_TAG_LENGTH,
  type VideoRating,
} from '@knowframe/shared'
import { Alert, App, Button, Flex, Form, Input, Select } from 'antd'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useUpsertVideoRating } from '../api/video-studio.api'
import {
  buildRatingRequest,
  clearedRatingForm,
  describeRatingResult,
  emptyRatingForm,
  type RatingFormValues,
  ratingToFormValues,
} from '../rating-form'
import { CriterionField } from './CriterionField'

interface RatingFormProps {
  renderId: string
  raterId: string
  existing: VideoRating | null
}

export function RatingForm({ renderId, raterId, existing }: RatingFormProps): React.JSX.Element {
  const [form] = Form.useForm<RatingFormValues>()
  const { message } = App.useApp()
  const upsert = useUpsertVideoRating()

  const handleFinish = async (values: RatingFormValues): Promise<void> => {
    const result = buildRatingRequest(renderId, raterId, values)
    if (!result.ok) {
      message.error(result.error)
      return
    }
    try {
      const { created } = await upsert.mutateAsync(result.value)
      message.success(describeRatingResult(created))
    } catch (error) {
      message.error(`提交失败：${getErrorMessage(error)}`)
    }
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={existing ? ratingToFormValues(existing) : emptyRatingForm()}
      onFinish={handleFinish}
    >
      {existing && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 8 }}
          title={`评分人 ${raterId} 已在 ${formatDateTime(existing.updatedAt)} 评过此视频，已载入原评分；再次提交会覆盖。`}
        />
      )}
      {RATING_CRITERIA.map(criterion => (
        <CriterionField key={criterion.key} criterion={criterion} />
      ))}
      <Form.Item
        name="customTags"
        label="其他标签（可选）"
        rules={[
          {
            validator: (_, tags: string[] | undefined) =>
              (tags ?? []).every(tag => tag.trim().length <= RATING_MAX_TAG_LENGTH)
                ? Promise.resolve()
                : Promise.reject(new Error(`每个标签不超过 ${RATING_MAX_TAG_LENGTH} 个字`)),
          },
        ]}
      >
        <Select
          mode="tags"
          open={false}
          tokenSeparators={[',', '，', '、']}
          placeholder="输入后回车，例如：封面好看、适合投放"
        />
      </Form.Item>
      <Form.Item name="comment" label="评语（可选）">
        <Input.TextArea rows={3} showCount maxLength={RATING_MAX_COMMENT} />
      </Form.Item>
      <Flex gap={8}>
        <Button type="primary" htmlType="submit" loading={upsert.isPending}>
          提交评分
        </Button>
        <Button onClick={() => form.setFieldsValue(clearedRatingForm())}>清空</Button>
      </Flex>
    </Form>
  )
}
