/**
 * @file 草稿历史版本弹窗
 * @description 列出生成任务最近的草稿版本（版本号倒序，标明来源、改动摘要与时间），选中后与当前草稿逐项对比并可恢复。恢复会把该版本复制为新版本，不删除任何版本，本页未保存的修改会被放弃；任务执行中或审核中不能恢复。
 */
import type { VideoGeneration } from '@knowframe/shared'
import { Alert, Button, Empty, Flex, List, Modal, Popconfirm, Spin, Tag, Typography } from 'antd'
import { useState } from 'react'
import { formatDateTime } from '@/lib/format'
import { getErrorMessage } from '@/lib/request'
import { useVideoDraftRevision, useVideoDraftRevisions } from '../api/video-drafts.api'
import { describeSnapshot, DRAFT_SOURCE_LABEL, snapshotDifferences } from '../video-draft'

interface Props {
  generation: VideoGeneration
  open: boolean
  locked: boolean
  modified: boolean
  restoring: boolean
  onRestore: (revision: number) => Promise<boolean>
  onClose: () => void
}

export function DraftHistoryModal({
  generation: g,
  open,
  locked,
  modified,
  restoring,
  onRestore,
  onClose,
}: Props): React.JSX.Element {
  const list = useVideoDraftRevisions(g.id, open)
  const [selected, select] = useState<number>()
  const detail = useVideoDraftRevision(g.id, selected)
  const differences = detail.data ? snapshotDifferences(detail.data.snapshot, g) : []
  const isCurrent = selected === g.draftRevision
  return (
    <Modal
      open={open}
      title="草稿 · 历史版本"
      footer={null}
      width={880}
      onCancel={onClose}
      destroyOnHidden
    >
      <Typography.Paragraph type="secondary">
        每次脚本、分镜、提示词或镜头生成设置变化都会保留一个版本，最多保留最近 50
        个。恢复会生成新版本，不会删除任何版本。
      </Typography.Paragraph>
      {list.error ? (
        <Alert
          type="error"
          showIcon
          message="历史版本加载失败"
          description={getErrorMessage(list.error)}
          action={<Button onClick={() => void list.refetch()}>重试</Button>}
        />
      ) : list.isLoading ? (
        <Flex justify="center" style={{ padding: 32 }}>
          <Spin />
        </Flex>
      ) : !list.data?.items.length ? (
        <Empty description="还没有历史版本，保存草稿或送审后会出现在这里" />
      ) : (
        <Flex gap={16} align="start" wrap className="draft-history">
          <List
            className="draft-history-list"
            size="small"
            bordered
            dataSource={list.data.items}
            renderItem={item => (
              <List.Item
                className={item.revision === selected ? 'is-selected' : undefined}
                onClick={() => select(item.revision)}
                style={{ cursor: 'pointer' }}
              >
                <Flex vertical gap={2} style={{ width: '100%' }}>
                  <Flex gap={8} align="center">
                    <Typography.Text strong>版本 {item.revision}</Typography.Text>
                    <Tag>{DRAFT_SOURCE_LABEL[item.source]}</Tag>
                    {item.revision === g.draftRevision && <Tag color="blue">当前</Tag>}
                  </Flex>
                  <Typography.Text type="secondary" ellipsis={{ tooltip: item.summary }}>
                    {item.summary}
                  </Typography.Text>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {formatDateTime(item.createdAt)}
                  </Typography.Text>
                </Flex>
              </List.Item>
            )}
          />
          <div className="draft-history-detail">
            {selected === undefined ? (
              <Empty description="选择左侧的版本查看内容" />
            ) : detail.error ? (
              <Alert type="error" showIcon message={getErrorMessage(detail.error)} />
            ) : !detail.data ? (
              <Spin />
            ) : (
              <Flex vertical gap={8}>
                <Typography.Text strong>{describeSnapshot(detail.data.snapshot)}</Typography.Text>
                <Typography.Text type="secondary">
                  {isCurrent
                    ? '这是当前已保存的版本。'
                    : differences.length
                      ? `与当前已保存草稿不同：${differences.join('、')}`
                      : '内容与当前已保存草稿相同。'}
                </Typography.Text>
                <Typography.Paragraph
                  ellipsis={{ rows: 4, expandable: true, symbol: '展开' }}
                  style={{ whiteSpace: 'pre-wrap', margin: 0 }}
                >
                  {detail.data.snapshot.script}
                </Typography.Paragraph>
                <List
                  size="small"
                  dataSource={detail.data.snapshot.shots}
                  renderItem={(shot, index) => (
                    <List.Item>
                      <Typography.Text>
                        S{index + 1} · {shot.startSec}–{shot.endSec}s · {shot.visual}
                        {shot.caption && (
                          <Typography.Text type="secondary">
                            （字幕：{shot.caption}）
                          </Typography.Text>
                        )}
                      </Typography.Text>
                    </List.Item>
                  )}
                />
                {!isCurrent && (
                  <Popconfirm
                    title="恢复到这个版本？"
                    description={
                      modified
                        ? '本页未保存的修改会被放弃，恢复后需要重新审核。'
                        : '恢复后需要重新审核才能生成视频。'
                    }
                    okText="恢复"
                    cancelText="取消"
                    disabled={locked}
                    onConfirm={async () => {
                      if (await onRestore(selected)) onClose()
                    }}
                  >
                    <Button type="primary" disabled={locked} loading={restoring}>
                      恢复此版本
                    </Button>
                  </Popconfirm>
                )}
                {locked && !isCurrent && (
                  <Typography.Text type="secondary">
                    任务执行或审核中，完成后才能恢复。
                  </Typography.Text>
                )}
              </Flex>
            )}
          </div>
        </Flex>
      )}
    </Modal>
  )
}
