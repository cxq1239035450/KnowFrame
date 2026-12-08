/**
 * @file 情报控制器
 * @description 提供情报资料分页查询接口（可按来源类型、采集批次、行业采集配置、市场与语言过滤）；只做参数接收与结果返回。
 */
import { Controller, Get, Query } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import type { IntelItem, PageResult } from '@knowframe/shared'
import { IntelItemPageDto, IntelListQueryDto } from './dto/intel.dto'
import { IntelService } from './intel.service'

@ApiTags('情报中心')
@Controller('intel-items')
export class IntelController {
  constructor(private readonly intelService: IntelService) {}

  @ApiOperation({ summary: '情报资料列表' })
  @ApiOkResponse({ type: IntelItemPageDto })
  @Get()
  list(@Query() query: IntelListQueryDto): Promise<PageResult<IntelItem>> {
    return this.intelService.list(query)
  }
}
