/**
 * @file 工作空间路由标记
 * @description 仅健康检查、企业目录、新建和删除企业使用特殊规则，其他控制器默认必须绑定单个工作空间。
 */
import { Reflector } from '@nestjs/core'

export const WorkspaceRoute = Reflector.createDecorator<
  'health' | 'directory' | 'create' | 'delete'
>()
