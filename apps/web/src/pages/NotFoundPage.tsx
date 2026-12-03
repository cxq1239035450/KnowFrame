/**
 * @file 404 页面
 * @description 未匹配到路由时展示。
 */
import { Result } from 'antd'
import { Link } from 'react-router'

export function NotFoundPage(): React.JSX.Element {
  return <Result status="404" title="页面不存在" extra={<Link to="/tasks">返回任务列表</Link>} />
}
