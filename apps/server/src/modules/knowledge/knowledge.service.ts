/**
 * @file 知识库查询服务
 * @description 提供当前企业的知识条目分页、图谱和版本历史查询。图谱按条目当前版本批量提取来源和引用。
 */
import { Injectable } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { ILike, Repository } from 'typeorm'
import {
  KNOWLEDGE_GRAPH_LIMIT,
  type KnowledgeEntry,
  type KnowledgeGraph,
  type KnowledgeGraphQuery,
  type KnowledgeListQuery,
  type KnowledgeVersion,
  type PageResult,
} from '@knowframe/shared'
import { BusinessException } from '@exceptions/business.exception'
import { toPageResult, toSkipTake } from '@utils/pagination.util'
import { KnowledgeEntryEntity } from './entities/knowledge-entry.entity'
import { KnowledgeVersionEntity } from './entities/knowledge-version.entity'
import {
  toKnowledgeEntryView,
  toKnowledgeGraphView,
  toKnowledgeVersionView,
} from './knowledge.mapper'
import { scopeToProfile } from './knowledge-profile-scope'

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
      where: scopeToProfile<KnowledgeEntryEntity>(
        query.kind ? { kind: query.kind } : {},
        query.profileId,
      ),
      order: { createdAt: 'DESC' },
      ...toSkipTake(query),
    })
    return toPageResult(entries.map(toKnowledgeEntryView), total, query)
  }

  async graph(query: KnowledgeGraphQuery): Promise<KnowledgeGraph> {
    // 关键词中的 PostgreSQL 通配符作为普通标题字符匹配。
    const keyword = query.keyword?.replace(/[\\%_]/g, char => `\\${char}`)
    const [entries, total] = await this.entryRepository.findAndCount({
      where: scopeToProfile<KnowledgeEntryEntity>(
        {
          ...(query.kind && { kind: query.kind }),
          ...(keyword && { title: ILike(`%${keyword}%`) }),
        },
        query.profileId,
      ),
      order: { updatedAt: 'DESC', id: 'DESC' },
      take: KNOWLEDGE_GRAPH_LIMIT,
    })
    if (!entries.length) return { total, entries: [] }

    // 槽位条目可能追加了非生效版本，必须按每个条目的 currentVersion 读取。
    const versions = await this.versionRepository.find({
      select: { entryId: true, sourceUrl: true, metadata: true },
      where: entries.map(entry => ({ entryId: entry.id, version: entry.currentVersion })),
    })
    return toKnowledgeGraphView(entries, versions, total)
  }

  async listVersions(entryId: string): Promise<KnowledgeVersion[]> {
    const where = scopeToProfile<KnowledgeEntryEntity>({ id: entryId })
    if (!(await this.entryRepository.exists({ where }))) {
      throw BusinessException.notFound('知识条目', entryId)
    }
    const versions = await this.versionRepository.find({
      where: { entryId },
      order: { version: 'DESC' },
    })
    return versions.map(toKnowledgeVersionView)
  }
}
