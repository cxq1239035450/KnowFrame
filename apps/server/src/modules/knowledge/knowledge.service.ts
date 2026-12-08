/**
 * @file 知识库查询服务
 * @description 提供知识条目分页列表与版本历史查询。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import type {
  KnowledgeEntry,
  KnowledgeListQuery,
  KnowledgeVersion,
  PageResult,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { KnowledgeEntryEntity } from './entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from './entities/knowledge-version.entity'
import { toKnowledgeEntryView, toKnowledgeVersionView } from './knowledge.mapper'

@Injectable()
export class KnowledgeService {
  constructor(
    @InjectRepository(KnowledgeEntryEntity)
    private readonly entryRepository: Repository<KnowledgeEntryEntity>,
    @InjectRepository(KnowledgeVersionEntity)
    private readonly versionRepository: Repository<KnowledgeVersionEntity>,
  ) {}

  async list(query: KnowledgeListQuery): Promise<PageResult<KnowledgeEntry>> {
    const [entries, total] = await this.entryRepository.findAndCount({
      where: query.kind ? { kind: query.kind } : {},
      order: { createdAt: 'DESC' },
      ...toSkipTake(query),
    })
    return toPageResult(entries.map(toKnowledgeEntryView), total, query)
  }

  async listVersions(entryId: string): Promise<KnowledgeVersion[]> {
    if (!(await this.entryRepository.exists({ where: { id: entryId } }))) {
      throw BusinessException.notFound('知识条目', entryId)
    }
    const versions = await this.versionRepository.find({
      where: { entryId },
      order: { version: 'DESC' },
    })
    return versions.map(toKnowledgeVersionView)
  }
}
