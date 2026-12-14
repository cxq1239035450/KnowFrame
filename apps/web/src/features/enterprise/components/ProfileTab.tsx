/**
 * @file 企业画像标签页
 * @description 展示当前企业画像：名称、官网、状态、置信度、内容版本（是否人工编辑）与画像内容，信息行不展示生成引擎名。按状态只显示一条提示：生成中显示进度并轮询（有旧内容时继续显示），失败时显示原因并提供“重新生成”。操作栏见 ProfileActions；由画像创建行业采集配置后直接进入情报中心的行业采集配置。
 */
import type { EnterpriseProfile } from '@knowframe/shared'
import { Button, Card, Flex, Tag, Typography } from 'antd'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { NoticeAlert } from '@/components/NoticeAlert'
import { intelTabUrl } from '@/lib/flow-links'
import { formatDateTime } from '@/lib/format'
import { isProfileGenerating, profileDisplayName } from '../enterprise-profile'
import { ConfidenceTag, ProfileStatusTag } from './EnterpriseTags'
import { type ProfileDialog, ProfileActions } from './ProfileActions'
import { ProfileContent } from './ProfileContent'
import { ProfileEditModal } from './ProfileEditModal'
import { ProfileRegenerateModal } from './ProfileRegenerateModal'
import { ProfileTopicModal } from './ProfileTopicModal'

interface ProfileTabProps {
  profile: EnterpriseProfile
  onDeleted?: () => void
}

export function ProfileTab({ profile, onDeleted }: ProfileTabProps): React.JSX.Element {
  const [dialog, setDialog] = useState<ProfileDialog>()
  const navigate = useNavigate()
  const generating = isProfileGenerating(profile)
  const { content } = profile
  const close = (): void => setDialog(undefined)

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
          <ProfileActions profile={profile} onDialog={setDialog} onDeleted={onDeleted} />
          <NoticeAlert
            items={[
              generating && {
                kind: 'progress',
                title: content
                  ? 'Agent 正在重新阅读官网生成画像，完成前显示原内容'
                  : 'Agent 正在阅读官网生成画像，通常需要 1–3 分钟',
              },
              profile.status === 'failed' && {
                kind: 'failure',
                title: `生成失败：${profile.error ?? '未知原因'}`,
                help: '可以补充说明后重新生成',
                action: (
                  <Button size="small" type="primary" onClick={() => setDialog('regenerate')}>
                    重新生成
                  </Button>
                ),
              },
            ]}
          />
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
        <ProfileEditModal profile={profile} content={content} onClose={close} />
      )}
      {dialog === 'regenerate' && <ProfileRegenerateModal profile={profile} onClose={close} />}
      {dialog === 'topic' && (
        <ProfileTopicModal
          profileId={profile.id}
          onCreated={() => {
            close()
            void navigate(intelTabUrl('topics'))
          }}
          onClose={close}
        />
      )}
    </Flex>
  )
}
