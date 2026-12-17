/**
 * @file 对话创建底部操作
 * @description “在表单中调整”把要点带入表单继续编辑；“确认创建”在要点校验通过后创建任务，不通过时禁用并在提示中列出原因。
 */
import { ArrowRightOutlined, FormOutlined } from '@ant-design/icons'
import { Button, Flex, Tooltip, Typography, theme } from 'antd'

interface Props {
  /** 不能创建的原因；为空时可以创建 */
  issues: readonly string[]
  creating: boolean
  onEditInForm: () => void
  onCreate: () => void
}

export function BriefCreateFooter({
  issues,
  creating,
  onEditInForm,
  onCreate,
}: Props): React.JSX.Element {
  const { token } = theme.useToken()
  const blocked = issues.length > 0
  return (
    <Flex
      vertical
      gap={6}
      className="brief-create-footer"
      style={{ background: token.colorBgElevated }}
    >
      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
        创建后生成脚本和分镜，视频稍后在工作台单独确认。
      </Typography.Text>
      <Flex gap={8} justify="flex-end" wrap>
        <Button icon={<FormOutlined />} disabled={creating} onClick={onEditInForm}>
          在表单中调整
        </Button>
        <Tooltip
          title={
            blocked ? (
              <ul className="brief-missing-list">
                {issues.map(issue => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            ) : undefined
          }
        >
          <span>
            <Button
              type="primary"
              icon={<ArrowRightOutlined />}
              iconPlacement="end"
              loading={creating}
              disabled={blocked}
              onClick={onCreate}
            >
              确认创建
            </Button>
          </span>
        </Tooltip>
      </Flex>
    </Flex>
  )
}
