/**
 * @file 发布平台画像
 * @description 视频工作室使用的发布平台、投放位置、目标市场、受众画像与输出语言数据，以及投放位置到爆款内容版位的映射；前端用于表单选项与提示，后端用于校验和拼装脚本提示词。受众画像只收录有数据来源的市场，其余市场回退到全球通用画像。数据于 PUBLISH_PROFILES_VERIFIED_AT 核对。
 */
import type { SocialPlacement } from '../enums/intel.enum'
import type {
  OutputLanguage,
  PublishMarket,
  PublishPlacement,
  PublishPlatform,
  VideoAspectRatio,
} from '../enums/video-studio.enum'

export const PUBLISH_PROFILES_VERIFIED_AT = '2026-12-02'

export interface SourceReference {
  title: string
  url: string
}

export interface PublishPlatformProfile {
  id: PublishPlatform
  label: string
}

export interface PlacementHabits {
  hook: string
  pacing: string
  captions: string
  audio: string
  safeZone: string
  cta: string
  avoid: string
}

export interface PublishPlacementProfile {
  id: PublishPlacement
  platformId: PublishPlatform
  label: string
  recommended: { durationSec: number; aspectRatio: VideoAspectRatio }
  officialSpec: string
  habits: PlacementHabits
  sources: SourceReference[]
}

export interface PublishMarketProfile {
  id: PublishMarket
  label: string
}

export interface AudienceProfile {
  summary: string
  demographics: string
  interests: string
  tone: string
  culturalNotes: string
  sources: SourceReference[]
}

export interface OutputLanguageProfile {
  id: OutputLanguage
  label: string
  /** 中日韩文字按字计长度，其余语言按字符计 */
  cjk: boolean
}

export const DEFAULT_PUBLISH_PLACEMENT: PublishPlacement = 'tiktok-feed'
export const DEFAULT_PUBLISH_MARKET: PublishMarket = 'global'
export const DEFAULT_OUTPUT_LANGUAGE: OutputLanguage = 'en'

export const PUBLISH_PLATFORMS: readonly PublishPlatformProfile[] = [
  { id: 'tiktok', label: 'TikTok' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'facebook', label: 'Facebook' },
  { id: 'instagram', label: 'Instagram' },
]

export const PUBLISH_PLACEMENTS: readonly PublishPlacementProfile[] = [
  {
    id: 'tiktok-feed',
    platformId: 'tiktok',
    label: 'TikTok 信息流（For You）',
    recommended: { durationSec: 15, aspectRatio: '9:16' },
    officialSpec:
      '推荐 9:16 竖屏（最低 540×960），竞价信息流广告时长上限 10 分钟、单文件 ≤500 MB（MP4/MOV），官方另提供安全区模板防界面遮挡。',
    habits: {
      hook: '前 1–2 秒直接呈现核心主体、反差画面或结果态，避免空白片头与慢热铺垫。',
      pacing: '控制在 15 秒左右，每 2–3 秒推进新画面或信息点，中段不重复同一景别，结尾利落收束。',
      captions: '短句高对比大字，每屏突出 1 组重点词并与动作同步出现，便于用户快速扫读。',
      audio:
        '默认有声信息流环境，用清晰人声或强节拍音轨带动剪辑点，同时保证静音看画面与字幕也能理解。',
      safeZone:
        '主体与字幕居中偏上放置，避开底部账号名、文案、音频条以及右侧互动按钮栏；发布前对照官方安全区模板复核。',
      cta: '结尾 2 秒给出单一明确动作（如收藏、评论对比或查看主页），不堆叠多个引导。',
      avoid: '避免强行搬运横屏加黑边、开场长时间展示 Logo、文字贴底被界面遮挡或冗长口播。',
    },
    sources: [
      {
        title: 'TikTok For Business Help Center - Auction In-Feed Ads',
        url: 'https://ads.tiktok.com/help/article/tiktok-auction-in-feed-ads',
      },
    ],
  },
  {
    id: 'tiktok-stories',
    platformId: 'tiktok',
    label: 'TikTok 快拍（Stories）',
    recommended: { durationSec: 10, aspectRatio: '9:16' },
    officialSpec:
      '采用 9:16 全屏竖屏限时动态形态；官方未在公开规范页统一标注固定时长上限与安全区像素，建议参照 TikTok 竖屏规范做简短单点表达。',
    habits: {
      hook: '开场 1 秒即切入当下场景或单一主题，像即时日常分享而非正式宣传片。',
      pacing: '以 10 秒左右的单镜头或 2–3 个紧凑镜头讲清一件事，避免多线叙事。',
      captions: '使用简短口语化短句标注核心信息，字数精简并放在画面中上区域。',
      audio: '保留自然环境声或轻快背景音乐，口播直白自然，静音观看时靠画面与简短字幕即可读懂。',
      safeZone:
        '避开顶部进度条与账号头像、底部回复输入框及右侧互动按钮区域，关键视觉元素留在画面中上部。',
      cta: '适合轻互动引导（如私信回复、评论互动或点进主页看更多），语气随和不过度推销。',
      avoid: '避免硬广口吻、密集长段落文字、复杂转场以及依赖长时长铺垫的剧情。',
    },
    sources: [
      {
        title: 'TikTok For Business Help Center - Auction In-Feed Ads',
        url: 'https://ads.tiktok.com/help/article/tiktok-auction-in-feed-ads',
      },
    ],
  },
  {
    id: 'youtube-shorts',
    platformId: 'youtube',
    label: 'YouTube Shorts 短视频',
    recommended: { durationSec: 20, aspectRatio: '9:16' },
    officialSpec: '支持 9:16 竖屏或 1:1 方形，时长上限 3 分钟（180 秒）；横屏视频不会归入 Shorts。',
    habits: {
      hook: '前 1–2 秒抛出具体问题、实操结果或对比画面，迅速建立信息价值预期。',
      pacing: '20 秒内保持清晰起承转合，信息密度稳定，删去无效停顿，适合顺畅循环回看。',
      captions: '提炼关键词或步骤编号作为屏幕字幕，清晰易读，帮助用户一眼判断主题。',
      audio: '人声清晰度优先于背景音，解说节奏稳健；背景音乐音量克制，并确保音频版权合规。',
      safeZone:
        '底部会显示频道名、标题与音频入口，右侧有互动按钮栏，字幕和主体应放在画面中上区域并留出边缘余量。',
      cta: '可在结尾顺带引导订阅频道、评论提问或查看关联长视频，语气自然不打断主线。',
      avoid:
        '避免标题党与画面不符、大段铺垫不给结论、把重要字幕压在底部标题区或直接搬运横屏裁切糊片。',
    },
    sources: [
      {
        title: 'YouTube Help - Get started creating YouTube Shorts',
        url: 'https://support.google.com/youtube/answer/10059070',
      },
      {
        title: 'YouTube Official Blog - Tall updates coming to Shorts',
        url: 'https://blog.youtube/news-and-events/tall-updates-coming-to-shorts/',
      },
    ],
  },
  {
    id: 'youtube-video',
    platformId: 'youtube',
    label: 'YouTube 横屏视频（短片/预告）',
    recommended: { durationSec: 30, aspectRatio: '16:9' },
    officialSpec:
      '标准 16:9 横屏，推荐 1920×1080（1080p，亦支持 2K/4K）MP4（H.264 + AAC）；本项目 ≤30 秒限制下按短片或预告片定位制作。',
    habits: {
      hook: '前 3 秒点明主题与核心看点，用稳定清晰的横屏主画面建立可信感与场景空间。',
      pacing:
        '30 秒内按“抛题或悬念—核心展示—结论或预告”三段推进，镜头切换较竖屏更稳，兼顾大屏与移动端观看。',
      captions: '字幕置于画面下方偏中位置且字号适中，不遮挡主体；精简单行长度，便于横屏远距阅读。',
      audio: '默认有声专注观看，配音与环境音效层次分明，避免音量忽大忽小或刺耳转场音效。',
      safeZone:
        '横屏底部留出播放器进度条与控制栏空间，右下角避开频道水印与时间标签，主体按三分法自然排布。',
      cta: '片尾预留 3–4 秒干净收尾画面，配合口头引导订阅、点击简介链接或观看正片。',
      avoid: '避免把竖屏素材直接放进横屏留大黑边、镜头频繁剧烈抖动或在 30 秒内塞入过多无关卖点。',
    },
    sources: [
      {
        title: 'YouTube Help - Video resolution & aspect ratios',
        url: 'https://support.google.com/youtube/answer/6375119',
      },
      {
        title: 'YouTube Help - Recommended upload encoding settings',
        url: 'https://support.google.com/youtube/answer/1722171',
      },
    ],
  },
  {
    id: 'facebook-reels',
    platformId: 'facebook',
    label: 'Facebook Reels 短视频',
    recommended: { durationSec: 15, aspectRatio: '9:16' },
    officialSpec:
      '采用 9:16 全屏竖屏，需避开上、下及左右边缘（以 Meta Ads Manager 的 Safe zone guardrail 为准）；若含免责声明，底部 40% 不放文字与 Logo。',
    habits: {
      hook: '前 2 秒用生活化场景、明确痛点或实用结论抓住注意力，直接告诉观众这条内容与自身相关。',
      pacing:
        '15 秒内单点讲透一个技巧、对比或故事，镜头节奏明快但不凌乱，兼顾中青年与熟龄观众阅读速度。',
      captions: '务必配清晰大号字幕，方便静音浏览与熟龄用户阅读，每屏信息直白易懂。',
      audio: 'Reels 支持有声播放，但信息流入口常先静音预览，需做到有声加分、静音也能完整看懂。',
      safeZone:
        '避开顶部、底部及左右边缘界面遮挡，发布前以 Ads Manager 的 Safe zone guardrail 预览核对；若含免责声明，底部 40% 不放文字与 Logo。',
      cta: '结尾用平实语言引导分享给亲友、留言讨论或点击了解更多，增强社群互动。',
      avoid: '避免过度小众网络梗、字号过小看不清、字幕贴近底部遮挡区或硬切过多导致不适。',
    },
    sources: [
      {
        title:
          'Meta Business Help Center - About text overlays and the safe zone for ads on Facebook and Instagram',
        url: 'https://www.facebook.com/business/help/980593475366490',
      },
    ],
  },
  {
    id: 'facebook-stories',
    platformId: 'facebook',
    label: 'Facebook 快拍（Stories）',
    recommended: { durationSec: 10, aspectRatio: '9:16' },
    officialSpec:
      '采用 9:16 全屏竖屏，需避开上、下及左右边缘以免被界面遮挡（以 Meta Ads Manager 的 Safe zone guardrail 为准），适合单点短时动态表达。',
    habits: {
      hook: '第 1 秒即用直观画面与大字标题交代主题，降低用户在连续点击切换时跳过本条的概率。',
      pacing: '10 秒内只传达一个核心讯息或行动提醒，画面切换干净利落。',
      captions: '以短标题和关键句为主，单屏 1–2 行大字，确保用户快速浏览时一眼扫完。',
      audio: '大量用户静音刷快拍，必须保证无声可读；配轻快不过噪的配乐或简洁旁白即可。',
      safeZone:
        '避开顶部、底部与左右边缘的进度条、账号头像、回复栏及行动按钮区域，以 Safe zone guardrail 预览确认安全范围。',
      cta: '适合单一直接的短引导（如点击链接、私信咨询或参与互动），视觉落点清晰。',
      avoid: '避免信息密度过高、把关键文案贴近屏幕上下边缘或需要长篇背景解释的内容。',
    },
    sources: [
      {
        title:
          'Meta Business Help Center - About text overlays and the safe zone for ads on Facebook and Instagram',
        url: 'https://www.facebook.com/business/help/980593475366490',
      },
    ],
  },
  {
    id: 'instagram-reels',
    platformId: 'instagram',
    label: 'Instagram Reels 短视频',
    recommended: { durationSec: 15, aspectRatio: '9:16' },
    officialSpec:
      '采用 9:16 全屏竖屏，需避开上、下及左右边缘（以 Meta Ads Manager 的 Safe zone guardrail 为准）；若含免责声明，底部 40% 不放文字与 Logo。',
    habits: {
      hook: '前 1–2 秒以高质感构图、鲜明前后对比或精炼标题直接定调，视觉第一印象决定停留。',
      pacing: '15 秒内保持利落的节拍感与审美一致性，镜头干净克制，利于收藏和转发给好友。',
      captions: '排版克制、字体整洁，优先短句关键词并与画面风格统一，避免杂乱贴字。',
      audio: '音乐氛围与转场卡点重要，旁白自然简洁；同时保留字幕以适配通勤等静音观看场景。',
      safeZone:
        '避开顶部、底部及左右边缘的界面文案与互动按钮，以 Safe zone guardrail 预览确认；若含免责声明，底部 40% 不放文字与 Logo。',
      cta: '引导收藏备用、转发给朋友或查看主页链接，表达简洁不生硬。',
      avoid: '避免画质模糊、水印痕迹明显、排版杂乱压过主体画面或过度夸张的叫卖式话术。',
    },
    sources: [
      {
        title:
          'Meta Business Help Center - About text overlays and the safe zone for ads on Facebook and Instagram',
        url: 'https://www.facebook.com/business/help/980593475366490',
      },
    ],
  },
  {
    id: 'instagram-stories',
    platformId: 'instagram',
    label: 'Instagram 快拍（Stories）',
    recommended: { durationSec: 10, aspectRatio: '9:16' },
    officialSpec:
      '采用 9:16 全屏竖屏限时动态形态，需避开上、下及左右边缘界面遮挡（以 Meta Ads Manager 的 Safe zone guardrail 为准）。',
    habits: {
      hook: '首帧画面干净且一眼可读，1 秒内给出主题标签或情境，贴合已关注账号的日常更新感。',
      pacing: '控制在 10 秒左右，聚焦单一瞬间、幕后片段或轻量通知，避免像完整广告片一样拉长节奏。',
      captions: '短句标注重点，留足画面呼吸感，与整体视觉调性协调，便于单手快速浏览。',
      audio: '静音浏览比例高，优先做到看画面和字幕即可懂；人声或轻音乐以自然贴耳为主。',
      safeZone:
        '避开顶部、底部及左右边缘的进度条、账号栏、回复框与贴纸按钮区，主体与文字留在中部安全区并以 Safe zone guardrail 复核。',
      cta: '使用轻量自然引导（如回复关键词、点击贴纸链接或查看刚发布的 Reels）。',
      avoid: '避免满屏密字、强硬推销口吻、把文字放进底部回复栏区域或一次塞入过多主题。',
    },
    sources: [
      {
        title:
          'Meta Business Help Center - About text overlays and the safe zone for ads on Facebook and Instagram',
        url: 'https://www.facebook.com/business/help/980593475366490',
      },
    ],
  },
]

export const PUBLISH_MARKETS: readonly PublishMarketProfile[] = [
  { id: 'global', label: '全球通用' },
  { id: 'us', label: '美国' },
  { id: 'gb', label: '英国' },
  { id: 'ca', label: '加拿大' },
  { id: 'au', label: '澳大利亚' },
  { id: 'de', label: '德国' },
  { id: 'fr', label: '法国' },
  { id: 'es', label: '西班牙' },
  { id: 'it', label: '意大利' },
  { id: 'br', label: '巴西' },
  { id: 'mx', label: '墨西哥' },
  { id: 'jp', label: '日本' },
  { id: 'kr', label: '韩国' },
  { id: 'id', label: '印度尼西亚' },
  { id: 'ph', label: '菲律宾' },
  { id: 'th', label: '泰国' },
  { id: 'vn', label: '越南' },
  { id: 'my', label: '马来西亚' },
  { id: 'sg', label: '新加坡' },
  { id: 'in', label: '印度' },
  { id: 'sa', label: '沙特阿拉伯' },
  { id: 'ae', label: '阿联酋' },
]

/** 各平台的受众画像：global 必填，其余市场只收录有可靠数据来源的，缺失时回退到 global */
export const PUBLISH_AUDIENCES: Record<
  PublishPlatform,
  { global: AudienceProfile } & Partial<Record<PublishMarket, AudienceProfile>>
> = {
  tiktok: {
    global: {
      summary:
        '全球规模庞大的移动优先短视频受众，以娱乐消遣、趋势跟进与轻实用内容消费为主，滑屏决策极快。',
      demographics:
        'DataReportal 截至 2026 年 10 月数据显示，TikTok 全球广告可触达受众为 23.3 亿（广告工具主要按 18 岁以上统计），以年轻群体为核心主力。',
      interests: '生活技巧、美食与穿搭、美妆个护、数码开箱、轻松剧情、旅行打卡、音乐与热梗二创。',
      tone: '真实、直接、去精致化，像同龄人面对面分享，忌端着架子或官腔说教。',
      culturalNotes:
        '跨市场通用表达应优先视觉叙事、直观动作与普适情绪，减少仅限单一地区的俚语和文化冷梗。',
      sources: [
        {
          title: 'DataReportal - Essential TikTok Stats',
          url: 'https://datareportal.com/essential-tiktok-stats',
        },
      ],
    },
    us: {
      summary: '美国受众年轻化特征明显，热衷创作者故事感、实用种草与观点互动，对原生真实感要求高。',
      demographics:
        'Pew 2026 年调查显示 37% 美国成年人使用 TikTok；分年龄 18–29 岁 65%、30–49 岁 45%、50–64 岁 31%、65 岁及以上 11%；女性 43%、男性 31%。',
      interests:
        '产品实测与避坑、日常 Vlog、个人效率与理财技巧、美食食谱、影视娱乐讨论与热点话题。',
      tone: '口语化美式表达，坦诚、有节奏感但不过度浮夸，善用具体细节和个人体验切入。',
      culturalNotes:
        '美国观众对硬广口吻和夸大承诺敏感，更认可透明体验与明确价值点；善用贴近日常生活的直观对比。',
      sources: [
        {
          title: 'Pew Research Center - Social Media Fact Sheet',
          url: 'https://www.pewresearch.org/internet/fact-sheet/social-media/',
        },
      ],
    },
  },
  youtube: {
    global: {
      summary:
        '全球覆盖最广的综合视频受众，兼具主动搜索学习与信息流发现习惯，重视信息密度与内容完整度。',
      demographics:
        'DataReportal 截至 2026 年 10 月数据显示，YouTube 全球广告可触达受众为 27.7 亿，覆盖全年龄段成年人，全球广告受众中男性占 51.8%、女性占 48.2%。',
      interests: '教程攻略、产品评测、科技与汽车、知识科普、游戏与体育、音乐影视及生活记录。',
      tone: '清晰、可信、有结构感，兼顾专业度与易懂性，不靠空洞噱头留人。',
      culturalNotes:
        '全球受众常跨语种观看教程与评测，画面步骤演示和直观对比比复杂文字双关更容易跨文化理解。',
      sources: [
        {
          title: 'DataReportal - Essential YouTube Stats',
          url: 'https://datareportal.com/essential-youtube-stats',
        },
      ],
    },
    us: {
      summary:
        '美国覆盖率最高的视频平台受众，从年轻群体到中老年均高频使用，习惯在手机与客厅电视端观看。',
      demographics:
        'Pew 2026 年调查显示 84% 美国成年人使用 YouTube；分年龄 18–29 岁 95%、30–49 岁 91%、50–64 岁 85%、65 岁及以上 65%；男性 85%、女性 83%。',
      interests:
        '深度评测、DIY 与居家改善、财经与科技资讯、播客切片、体育集锦、教育技能与娱乐短片。',
      tone: '真诚、条理清楚、注重事实依据，短片内也能给出明确判断或实用结论。',
      culturalNotes:
        '美国观众注重透明与实用回报，开篇直奔主题、少废话更受认可；兼顾大屏与手机观看时字幕应清晰精炼。',
      sources: [
        {
          title: 'Pew Research Center - Social Media Fact Sheet',
          url: 'https://www.pewresearch.org/internet/fact-sheet/social-media/',
        },
      ],
    },
  },
  facebook: {
    global: {
      summary:
        '全球成熟度高的大众社交受众，以熟人关系、兴趣群组与本地资讯为纽带，偏好通俗实用与易分享内容。',
      demographics:
        'DataReportal 截至 2026 年 10 月数据显示，Facebook 全球广告可触达受众为 23.2 亿，中青年与熟龄留存稳固，全球广告受众中男性占 56.3%、女性占 43.1%。',
      interests: '家庭生活、实用窍门、本地资讯、美食做法、健康养生、情感故事与高性价比好物。',
      tone: '亲切、通俗、贴近日常生活，注重共鸣与可转发价值，避免晦涩行话。',
      culturalNotes:
        '跨地域受众文化差异大，聚焦家庭、美食、实用技巧和普适情感更容易引发跨文化点赞与分享。',
      sources: [
        {
          title: 'DataReportal - Essential Facebook Stats',
          url: 'https://datareportal.com/essential-facebook-stats',
        },
      ],
    },
    us: {
      summary: '美国主流成年与熟龄用户核心阵地，重视实用信息、本地社区讨论以及可转发给亲友的内容。',
      demographics:
        'Pew 2026 年调查显示 70% 美国成年人使用 Facebook；分年龄 18–29 岁 69%、30–49 岁 78%、50–64 岁 71%、65 岁及以上 59%；女性 77%、男性 63%。',
      interests: '家庭与育儿、居家园艺、本地社区动态、生活省钱攻略、怀旧内容、实用教程与好物分享。',
      tone: '友善、清晰、务实，带一定人情味与生活感，信息表达直接易读。',
      culturalNotes:
        '美国 Facebook 用户中熟龄群体与家庭决策者比例高，字体与字幕需清晰易读，避免夸张或低可信度标题。',
      sources: [
        {
          title: 'Pew Research Center - Social Media Fact Sheet',
          url: 'https://www.pewresearch.org/internet/fact-sheet/social-media/',
        },
      ],
    },
  },
  instagram: {
    global: {
      summary:
        '以视觉审美、生活方式与品牌探索为核心的全球年轻受众，偏好高质感画面、简洁排版与灵感型内容。',
      demographics:
        'DataReportal 截至 2026 年 10 月数据显示，Instagram 全球广告可触达受众为 19.6 亿，以青年及年轻职场群体为主，全球广告受众中男性占 52.5%、女性占 46.6%。',
      interests: '时尚穿搭、美妆护肤、旅行摄影、家居设计、咖啡美食、健身塑形与创意设计灵感。',
      tone: '克制、有审美感、轻快精致而不做作，重视觉叙事与氛围营造。',
      culturalNotes:
        '视觉语言本身是核心沟通载体，干净构图、统一色调与简短直观文案比长段解释更具全球通用性。',
      sources: [
        {
          title: 'DataReportal - Essential Instagram Stats',
          url: 'https://datareportal.com/essential-instagram-stats',
        },
      ],
    },
    us: {
      summary:
        '美国年轻与都市消费主力活跃阵地，习惯通过 Reels 发现灵感与品牌，通过 Stories 保持日常关注。',
      demographics:
        'Pew 2026 年调查显示 51% 美国成年人使用 Instagram；分年龄 18–29 岁 79%、30–49 岁 64%、50–64 岁 41%、65 岁及以上 21%；女性 56%、男性 45%。',
      interests: '审美生活方式、时尚美妆、健身与健康饮食、餐饮探店、室内设计与创作者个人品牌。',
      tone: '现代、清爽、自信且克制，兼顾视觉美感与真实生活细节。',
      culturalNotes:
        '美国 Instagram 受众对视觉品质、原创度与审美一致性敏感，忌廉价感排版或生硬广告腔，适合用场景化展示自然带出卖点。',
      sources: [
        {
          title: 'Pew Research Center - Social Media Fact Sheet',
          url: 'https://www.pewresearch.org/internet/fact-sheet/social-media/',
        },
      ],
    },
  },
}

export const OUTPUT_LANGUAGE_OPTIONS: readonly OutputLanguageProfile[] = [
  { id: 'en', label: 'English', cjk: false },
  { id: 'zh-CN', label: '简体中文', cjk: true },
  { id: 'es', label: 'Español', cjk: false },
  { id: 'pt-BR', label: 'Português (Brasil)', cjk: false },
  { id: 'id', label: 'Bahasa Indonesia', cjk: false },
  { id: 'ja', label: '日本語', cjk: true },
  { id: 'ko', label: '한국어', cjk: true },
  { id: 'fr', label: 'Français', cjk: false },
  { id: 'de', label: 'Deutsch', cjk: false },
]

export function findPublishPlacement(id: string): PublishPlacementProfile | undefined {
  return PUBLISH_PLACEMENTS.find(item => item.id === id)
}

export function findPublishPlatform(id: string): PublishPlatformProfile | undefined {
  return PUBLISH_PLATFORMS.find(item => item.id === id)
}

export function findPublishMarket(id: string): PublishMarketProfile | undefined {
  return PUBLISH_MARKETS.find(item => item.id === id)
}

export function findOutputLanguage(id: string): OutputLanguageProfile | undefined {
  return OUTPUT_LANGUAGE_OPTIONS.find(item => item.id === id)
}

/** 该平台在该市场的受众画像；没有该市场的数据时回退到平台的全球通用画像 */
export function findAudience(
  platformId: PublishPlatform,
  marketId: PublishMarket,
): AudienceProfile {
  const audiences = PUBLISH_AUDIENCES[platformId]
  return audiences[marketId] ?? audiences.global
}

/** 该平台是否收录了该市场专属的受众画像；为 false 时 findAudience 返回的是全球通用画像 */
export function hasMarketAudience(platformId: PublishPlatform, marketId: PublishMarket): boolean {
  return PUBLISH_AUDIENCES[platformId][marketId] !== undefined
}

/** 发布投放位置可参考的爆款内容版位，按参考优先级排列；快拍没有对应的爆款版位，参考同平台的短视频 */
export const PUBLISH_TO_SOCIAL_PLACEMENTS: Record<PublishPlacement, readonly SocialPlacement[]> = {
  'youtube-shorts': ['youtube-shorts'],
  'youtube-video': ['youtube-video'],
  'tiktok-feed': ['tiktok-feed'],
  'tiktok-stories': ['tiktok-feed'],
  'instagram-reels': ['instagram-reels', 'instagram-post'],
  'instagram-stories': ['instagram-reels', 'instagram-post'],
  'facebook-reels': ['facebook-reels', 'facebook-video'],
  'facebook-stories': ['facebook-reels', 'facebook-video'],
}

/** 发布投放位置对应的爆款内容版位（按优先级） */
export function socialPlacementsForPublish(
  placement: PublishPlacement,
): readonly SocialPlacement[] {
  return PUBLISH_TO_SOCIAL_PLACEMENTS[placement]
}
