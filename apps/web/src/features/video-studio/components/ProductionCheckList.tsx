/**
 * @file 生成前预检问题清单
 * @description 在送审与生成按钮附近展示服务端生成前预检的问题：错误（红色，需处理后才能送审）在前，提醒（橙色）在后；涉及分镜的问题显示镜头标签，传入 onShot 时可点击定位到该镜头。没有问题时不渲染。
 */
import { CloseCircleFilled, ExclamationCircleFilled } from '@ant-design/icons'
import type { ProductionCheckIssue } from '@knowframe/shared'
import { Button, Flex, Typography } from 'antd'
import { checkShotLabels, groupCheckIssues } from '../production-checks'

interface ProductionCheckListProps {
  issues: readonly ProductionCheckIssue[]
  onShot?: (shotIndex: number) => void
}

function IssueRow({
  issue,
  error,
  onShot,
}: {
  issue: ProductionCheckIssue
  error: boolean
  onShot?: (shotIndex: number) => void
}): React.JSX.Element {
  const indices = [...new Set(issue.shotIndices ?? [])].sort((a, b) => a - b)
  const labels = checkShotLabels(issue)
  return (
    <Flex gap={6} align="baseline" wrap>
      {error ? (
        <CloseCircleFilled style={{ color: 'var(--ant-color-error, #ff4d4f)' }} />
      ) : (
        <ExclamationCircleFilled style={{ color: 'var(--ant-color-warning, #faad14)' }} />
      )}
      <Typography.Text type={error ? 'danger' : 'warning'}>{issue.message}</Typography.Text>
      {labels.map((label, i) =>
        onShot ? (
          <Button
            key={label}
            type="link"
            size="small"
            style={{ padding: 0, height: 'auto' }}
            onClick={() => onShot(indices[i] ?? 0)}
          >
            {label}
          </Button>
        ) : (
          <Typography.Text key={label} type="secondary">
            {label}
          </Typography.Text>
        ),
      )}
    </Flex>
  )
}

export function ProductionCheckList({
  issues,
  onShot,
}: ProductionCheckListProps): React.JSX.Element | null {
  if (!issues.length) return null
  const { errors, warnings } = groupCheckIssues(issues)
  return (
    <Flex vertical gap={4} className="video-production-checks" role="status">
      <Typography.Text strong>
        生成前预检：
        {[
          errors.length && `${errors.length} 个问题需处理`,
          warnings.length && `${warnings.length} 条提醒`,
        ]
          .filter(Boolean)
          .join('，')}
      </Typography.Text>
      {errors.map((issue, i) => (
        <IssueRow key={`e${i}`} issue={issue} error onShot={onShot} />
      ))}
      {warnings.map((issue, i) => (
        <IssueRow key={`w${i}`} issue={issue} error={false} onShot={onShot} />
      ))}
    </Flex>
  )
}
