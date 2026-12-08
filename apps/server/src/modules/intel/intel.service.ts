/**
 * @file 情报服务
 * @description 对外提供情报资料的分页查询。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import type { IntelItem, IntelListQuery, PageResult } from '@knowframe/shared'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { IntelItemEntity } from './entities/intel-item.entity'
import { toIntelItemView } from './intel.mapper'

@Injectable()
export class IntelService {
  constructor(
    @InjectRepository(IntelItemEntity)
    private readonly intelRepository: Repository<IntelItemEntity>,
  ) {}

  async list(query: IntelListQuery): Promise<PageResult<IntelItem>> {
    const [items, total] = await this.intelRepository.findAndCount({
      where: {
        ...(query.sourceType && { sourceType: query.sourceType }),
        ...(query.collectionId && { collectionId: query.collectionId }),
        ...(query.topicId && { topicId: query.topicId }),
        ...(query.market && { market: query.market }),
        ...(query.language && { language: query.language }),
      },
      order: { createdAt: 'DESC' },
      ...toSkipTake(query),
    })
    return toPageResult(items.map(toIntelItemView), total, query)
  }
}
