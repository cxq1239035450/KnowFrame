/**
 * @file 未选择任务的空状态
 * @description 视频生成、视频剪辑页没有任务时的引导：主按钮去脚本创作页的全部任务中选择，次按钮新建脚本；本身不列出任务，切换任务只有一个入口。
 */
import { PlusOutlined, UnorderedListOutlined } from '@ant-design/icons'
import { Button, Card, Empty, Flex } from 'antd'
import { useNavigate } from 'react-router'
import { TASK_PICKER_URL, videoWorkflowUrl } from '../video-workflow'

export function NoTaskEmpty({ description }: { description: string }): React.JSX.Element {
  const navigate = useNavigate()
  return (
    <Card size="small">
      <Empty description={description}>
        <Flex gap={8} justify="center" wrap>
          <Button
            type="primary"
            icon={<UnorderedListOutlined />}
            onClick={() => void navigate(TASK_PICKER_URL)}
          >
            去全部任务选择
          </Button>
          <Button icon={<PlusOutlined />} onClick={() => void navigate(videoWorkflowUrl('script'))}>
            新建脚本
          </Button>
        </Flex>
      </Empty>
    </Card>
  )
}
