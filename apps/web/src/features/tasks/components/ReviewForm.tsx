/**
 * @file 审核表单
 * @description 对待审核任务给出结论：通过则归档进知识库，打回必须填写问题列表，任务会带着问题返工。
 */
import { type CreateReviewInput, ReviewDecision, type Task } from '@knowframe/shared'
import { App, Button, Card, Flex, Form, Input, Radio, Select, Typography } from 'antd'
import { getErrorMessage } from '@/lib/request'
import { useSubmitReview } from '../api/tasks.api'

export function ReviewForm({ task }: { task: Task }): React.JSX.Element {
  const [form] = Form.useForm<CreateReviewInput>()
  const decision = Form.useWatch('decision', form)
  const { message } = App.useApp()
  const submitReview = useSubmitReview(task)

  const handleFinish = async (values: CreateReviewInput): Promise<void> => {
    try {
      await submitReview.mutateAsync({ ...values, issues: values.issues ?? [] })
      message.success(values.decision === ReviewDecision.APPROVED ? '审核通过，作品已归档' : '已打回，任务进入返工')
      form.resetFields()
    } catch (error) {
      message.error(getErrorMessage(error))
    }
  }

  return (
    <Card title="审核" size="small">
      <Typography.Paragraph type="secondary">
        当前为第 {task.reworkRound + 1} 轮制作成果。通过后作品与复盘归档进知识库；打回后按问题列表返工。
      </Typography.Paragraph>
      <Form
        form={form}
        layout="vertical"
        initialValues={{ decision: ReviewDecision.APPROVED, comments: '', issues: [] }}
        onFinish={handleFinish}
      >
        <Form.Item name="decision" label="审核结论">
          <Radio.Group
            optionType="button"
            buttonStyle="solid"
            options={[
              { value: ReviewDecision.APPROVED, label: '通过' },
              { value: ReviewDecision.REJECTED, label: '打回返工' },
            ]}
          />
        </Form.Item>
        {decision === ReviewDecision.REJECTED && (
          <Form.Item
            name="issues"
            label="问题列表"
            rules={[{ required: true, type: 'array', min: 1, message: '打回时必须填写至少一个问题' }]}
          >
            <Select mode="tags" open={false} placeholder="每个问题输入后回车" />
          </Form.Item>
        )}
        <Form.Item name="comments" label="审核意见" rules={[{ max: 2000 }]}>
          <Input.TextArea rows={3} />
        </Form.Item>
        <Flex justify="end">
          <Button type="primary" htmlType="submit" loading={submitReview.isPending}>
            提交审核
          </Button>
        </Flex>
      </Form>
    </Card>
  )
}
