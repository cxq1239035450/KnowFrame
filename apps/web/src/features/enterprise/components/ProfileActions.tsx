/**
 * @file 企业画像操作栏
 * @description 按画像的下一步展示操作：已完成时主按钮进入行业采集配置（未创建时打开创建弹窗，已创建时跳转查看），次要操作为提交或查看入库审批、用于视频创作与编辑；重新生成与删除（二次确认）收在“更多”菜单中。生成中与失败时只保留“更多”，失败的重新生成入口由提示条提供。
 */
import {
  ArrowRightOutlined,
  AuditOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  ReloadOutlined,
  SendOutlined,
  VideoCameraOutlined,
} from '@ant-design/icons'
import type { EnterpriseProfile } from '@knowframe/shared'
import type { MenuProps } from 'antd'
import { App, Button, Dropdown, Flex, Popconfirm } from 'antd'
import { useState } from 'react'
import { Link } from 'react-router'
import { intelTabUrl, VIDEO_STUDIO_URL } from '@/lib/flow-links'
import { getErrorMessage } from '@/lib/request'
import { useDeleteEnterpriseProfile, useSubmitEnterpriseCandidate } from '../api/enterprise.api'
import { buildApprovalLink, isCandidateCurrent, profileNextStep } from '../enterprise-profile'

export type ProfileDialog = 'edit' | 'regenerate' | 'topic'

interface ProfileActionsProps {
  profile: EnterpriseProfile
  onDialog: (dialog: ProfileDialog) => void
  onDeleted?: () => void
}

export function ProfileActions({
  profile,
  onDialog,
  onDeleted,
}: ProfileActionsProps): React.JSX.Element {
  const { message } = App.useApp()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const submit = useSubmitEnterpriseCandidate()
  const remove = useDeleteEnterpriseProfile()
  const step = profileNextStep(profile)
  const ready = step === 'create-topic' || step === 'view-topics'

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
      disabled: step === 'wait',
      onClick: () => onDialog('regenerate'),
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

  return (
    <Flex gap={8} wrap>
      {step === 'view-topics' && (
        <Link to={intelTabUrl('topics')}>
          <Button type="primary">
            查看行业采集配置 <ArrowRightOutlined />
          </Button>
        </Link>
      )}
      {step === 'create-topic' && (
        <Button type="primary" onClick={() => onDialog('topic')}>
          下一步：配置行业采集 <ArrowRightOutlined />
        </Button>
      )}
      {ready &&
        (isCandidateCurrent(profile) && profile.candidateId ? (
          <Link to={buildApprovalLink(profile.candidateId)}>
            <Button icon={<AuditOutlined />}>查看入库审批</Button>
          </Link>
        ) : (
          <Button
            icon={<SendOutlined />}
            loading={submit.isPending}
            onClick={() => void handleSubmit()}
          >
            提交入库审批
          </Button>
        ))}
      {ready && (
        <Link to={VIDEO_STUDIO_URL}>
          <Button icon={<VideoCameraOutlined />}>用于视频创作</Button>
        </Link>
      )}
      {ready && (
        <Button icon={<EditOutlined />} onClick={() => onDialog('edit')}>
          编辑
        </Button>
      )}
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
}
