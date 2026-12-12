/**
 * @file 企业工作空间画像字段
 * @description 采集、视频分析和脚本表单固定提交当前企业 ID。画像未就绪时引导查看企业页，禁止用其他企业画像替代。
 */
import { EnterpriseProfileStatus } from '@knowframe/shared'
import { Form, Select } from 'antd'
import { Link } from 'react-router'
import { ENTERPRISE_PATH } from '@/app/navigation'
import { useWorkspace } from '@/lib/workspace-context'

export function WorkspaceProfileField({
  name = 'profileId',
}: {
  name?: 'profileId' | 'enterpriseProfileId'
}): React.JSX.Element {
  const { current } = useWorkspace()
  const pending = current.status === EnterpriseProfileStatus.GENERATING
  const ready = current.status === EnterpriseProfileStatus.COMPLETED
  return (
    <Form.Item
      name={name}
      label="当前企业画像"
      initialValue={current.id}
      extra={
        !ready && (
          <Link to={ENTERPRISE_PATH}>
            {pending ? '画像生成中，查看进度' : '画像未就绪，去重新生成'}
          </Link>
        )
      }
      rules={[
        {
          validator: async (_, id: unknown) => {
            if (!ready || id !== current.id) throw new Error('请先完成当前企业画像')
          },
        },
      ]}
    >
      <Select disabled options={[{ label: current.name, value: current.id }]} />
    </Form.Item>
  )
}
