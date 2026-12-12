/**
 * @file 数据库命名策略
 * @description 将实体属性名转换为 snake_case，工作空间外键名与既有迁移一致，避免后续生成迁移时删除企业约束。
 */
import { DefaultNamingStrategy, type NamingStrategyInterface, type Table } from 'typeorm'
import { snakeCase } from 'typeorm/util/StringUtils'

export class SnakeNamingStrategy extends DefaultNamingStrategy implements NamingStrategyInterface {
  override columnName(
    propertyName: string,
    customName: string | undefined,
    embeddedPrefixes: string[],
  ): string {
    return customName ?? snakeCase([...embeddedPrefixes, propertyName].join('_'))
  }

  override foreignKeyName(
    table: Table | string,
    columns: string[],
    target?: string,
    referencedColumns?: string[],
  ): string {
    if (
      target === 'enterprise_profiles' &&
      columns.length === 1 &&
      ['workspace_id', 'profile_id', 'enterprise_profile_id'].includes(columns[0]!)
    ) {
      return `fk_${typeof table === 'string' ? table : table.name}_workspace`
    }
    return super.foreignKeyName(table, columns, target, referencedColumns)
  }

  override joinColumnName(relationName: string, referencedColumnName: string): string {
    return snakeCase(`${relationName}_${referencedColumnName}`)
  }
}
