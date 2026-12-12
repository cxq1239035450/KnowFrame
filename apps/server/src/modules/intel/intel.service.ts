/**
 * @file 情报服务
 * @description 对外提供情报资料的分页查询：按来源类型、采集批次、行业采集配置、市场与语言精确筛选，按关键词在标题与正文中做不区分大小写的包含匹配。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { type FindOptionsWhere, ILike, Repository } from 'typeorm'
import type { IntelItem, IntelListQuery, PageResult } from '@knowframe/shared'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { IntelItemEntity } from './entities/intel-item.entity'
import { toIntelItemView } from './intel.mapper'

/** 关键词里的 LIKE 通配符按字面匹配 */
function likePattern(keyword: string): string {
  return `%${keyword.replace(/[\\%_]/g, char => `\\${char}`)}%`
}

/** 列表查询条件；有关键词时标题或正文命中其一即可（TypeORM 的数组条件是 OR） */
export function buildIntelListWhere(
  query: IntelListQuery,
): FindOptionsWhere<IntelItemEntity> | FindOptionsWhere<IntelItemEntity>[] {
  const base: FindOptionsWhere<IntelItemEntity> = {
    ...(query.sourceType && { sourceType: query.sourceType }),
    ...(query.collectionId && { collectionId: query.collectionId }),
    ...(query.topicId && { topicId: query.topicId }),
    ...(query.market && { market: query.market }),
    ...(query.language && { language: query.language }),
  }
  if (!query.keyword) return base
  const pattern = likePattern(query.keyword)
  return [
    { ...base, title: ILike(pattern) },
    { ...base, content: ILike(pattern) },
  ]
}

@Injectable()
export class IntelService {
  constructor(
    @InjectRepository(IntelItemEntity)
    private readonly intelRepository: Repository<IntelItemEntity>,
  ) {}

  async list(query: IntelListQuery): Promise<PageResult<IntelItem>> {
    const [items, total] = await this.intelRepository.findAndCount({
      where: buildIntelListWhere(query),
      order: { createdAt: 'DESC' },
      ...toSkipTake(query),
    })
    return toPageResult(items.map(toIntelItemView), total, query)
  }
}
