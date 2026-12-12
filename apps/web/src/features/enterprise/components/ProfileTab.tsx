/**
 * @file 企业画像标签页
 * @description 展示选中的企业画像：名称、官网、状态、置信度、内容版本（是否人工编辑）与画像内容；生成中提示并轮询（有旧内容时继续显示），失败时显示原因。信息行不展示生成引擎名。操作栏：主操作提交入库审批（当前版本已提交时改为查看审批）、次操作编辑，重新生成（可改补充说明）、由画像创建行业采集配置（已创建时改为查看）与删除（二次确认）收在“更多”菜单中。
 */
import {
  AuditOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  ReloadOutlined,
  SendOutlined,
  SettingOutlined,
} from '@ant-design/icons'
import type { EnterpriseProfile } from '@knowframe/shared'
import type { MenuProps } from 'antd'
import { Alert, App, Button, Card, Dropdown, Flex, Popconfirm, Tag, Typography } from 'antd'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useDeleteEnterpriseProfile, useSubmitEnterpriseCandidate } from '../api/enterprise.api'
import {
  buildApprovalLink,
  isCandidateCurrent,
  isProfileGenerating,
  profileDisplayName,
} from '../enterprise-profile'
import { ConfidenceTag, ProfileStatusTag } from './EnterpriseTags'
import { ProfileContent } from './ProfileContent'
import { ProfileEditModal } from './ProfileEditModal'
import { ProfileRegenerateModal } from './ProfileRegenerateModal'
import { ProfileTopicModal } from './ProfileTopicModal'

type Dialog = 'edit' | 'regenerate' | 'topic'

interface ProfileTabProps {
  profile: EnterpriseProfile
  onDeleted?: () => void
}

export function ProfileTab({ profile, onDeleted }: ProfileTabProps): React.JSX.Element {
  const { message } = App.useApp()
  const [dialog, setDialog] = useState<Dialog>()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const navigate = useNavigate()
  const submit = useSubmitEnterpriseCandidate()
  const remove = useDeleteEnterpriseProfile()
  const generating = isProfileGenerating(profile)
  const { content } = profile
  const ready = Boolean(content) && !generating

  const handleSubmit = async (): Promise<void> => {
    try {
      await submit.mutateAsync(profile.id)
      message.success('已提交入库审批')
    } catch (error) {
      message.error(`提交失败：${getErrorMessage(error)}`)
    }
  }

  const handleDelete = async (): Promise<void> => {
    try {
      await remove.mutateAsync(profile.id)
      message.success('已删除企业画像')
      onDeleted?.()
    } catch (error) {
      message.error(`删除失败：${getErrorMessage(error)}`)
    }
  }

  const moreItems: MenuProps['items'] = [
    {
      key: 'regenerate',
      icon: <ReloadOutlined />,
      label: '重新生成',
      disabled: generating,
      onClick: () => setDialog('regenerate'),
    },
    profile.topicId
      ? {
          key: 'topic',
          icon: <SettingOutlined />,
          label: '查看行业采集配置',
          onClick: () => void navigate('/intel?tab=topics'),
        }
      : {
          key: 'topic',
          icon: <SettingOutlined />,
          label: '创建行业采集配置',
          disabled: !ready,
          onClick: () => setDialog('topic'),
        },
  ]
  if (onDeleted)
    moreItems.push(
      { type: 'divider' },
      {
        key: 'delete',
        icon: <DeleteOutlined />,
        label: '删除',
        danger: true,
        onClick: () => setConfirmingDelete(true),
      },
    )

  const actions = (
    <Flex gap={8} wrap>
      {isCandidateCurrent(profile) && profile.candidateId ? (
        <Link to={buildApprovalLink(profile.candidateId)}>
          <Button icon={<AuditOutlined />}>查看入库审批</Button>
        </Link>
      ) : (
        <Button
          type="primary"
          icon={<SendOutlined />}
          disabled={!ready}
          loading={submit.isPending}
          onClick={() => void handleSubmit()}
        >
          提交入库审批
        </Button>
      )}
      <Button icon={<EditOutlined />} disabled={!ready} onClick={() => setDialog('edit')}>
        编辑
      </Button>
      {/* 删除确认挂在“更多”按钮上：菜单项点击后菜单会关闭，挂在菜单项上的确认框会随之消失 */}
      <Popconfirm
        title="删除企业画像"
        description="仅可删除尚无业务数据的工作空间，删除后将退出当前企业。"
        okText="删除"
        okButtonProps={{ danger: true }}
        open={confirmingDelete}
        onOpenChange={open => {
          if (!open) setConfirmingDelete(false)
        }}
        onConfirm={() => {
          setConfirmingDelete(false)
          void handleDelete()
        }}
      >
        <Dropdown menu={{ items: moreItems }} trigger={['click']}>
          <Button loading={remove.isPending}>
            更多 <DownOutlined />
          </Button>
        </Dropdown>
      </Popconfirm>
    </Flex>
  )

  return (
    <Flex vertical gap={16}>
      <Card
        size="small"
        title={
          <Flex vertical gap={4} style={{ padding: '6px 0' }}>
            <Flex gap={8} align="center" wrap>
              <Typography.Text strong style={{ fontSize: 16 }}>
                {profileDisplayName(profile)}
              </Typography.Text>
              <ProfileStatusTag status={profile.status} />
              {content && <ConfidenceTag confidence={content.confidence} />}
              {profile.revision > 0 && (
                <Typography.Text type="secondary">v{profile.revision}</Typography.Text>
              )}
              {profile.edited && <Tag color="purple">人工编辑</Tag>}
            </Flex>
            <Typography.Text type="secondary" style={{ fontWeight: 'normal' }}>
              <Typography.Link href={profile.website} target="_blank" rel="noreferrer">
                {profile.website}
              </Typography.Link>
              {` · 更新于 ${formatDateTime(profile.updatedAt)}`}
            </Typography.Text>
          </Flex>
        }
      >
        <Flex vertical gap={12}>
          {actions}
          {generating && (
            <Alert
              type="info"
              showIcon
              title={
                content
                  ? 'Agent 正在重新阅读官网生成画像，完成前显示原内容'
                  : 'Agent 正在阅读官网生成画像，通常需要 1–3 分钟'
              }
            />
          )}
          {profile.status === 'failed' && (
            <Alert
              type="error"
              showIcon
              title={`生成失败：${profile.error ?? '未知原因'}`}
              description="可以补充说明后重新生成"
            />
          )}
          {profile.note && (
            <Typography.Text type="secondary">补充说明：{profile.note}</Typography.Text>
          )}
        </Flex>
      </Card>
      {content && (
        <Card size="small" title="画像内容">
          <ProfileContent content={content} />
        </Card>
      )}
      {dialog === 'edit' && content && (
        <ProfileEditModal
          profile={profile}
          content={content}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog === 'regenerate' && (
        <ProfileRegenerateModal profile={profile} onClose={() => setDialog(undefined)} />
      )}
      {dialog === 'topic' && (
        <ProfileTopicModal
          profileId={profile.id}
          onCreated={() => setDialog(undefined)}
          onClose={() => setDialog(undefined)}
        />
      )}
    </Flex>
  )
}
