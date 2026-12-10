import type { EntryRow } from './types'

/**
 * 巡线报告专项播种数据。
 *
 * 实际构建首开时写入 62 份巡线报告：
 * - 1..58 为常规巡线报告，覆盖多个区段、刊期与状态；
 * - 59/60 为 R-7 区段同一份报告的甲版（已签出、已下载）与乙版（待确认修订稿）；
 * - 61/62 为 FT-7 区段的甲版（已撤回）与乙版（已确认），
 *   检索 FT-7 时恰好命中这 2 行；未检索时末条 FT-7 即 id=62。
 *
 * 所有编号、日期、档号规则都保持确定，便于构建后以 390×844 复现布局锚点。
 */

const INSPECTORS = [
  '周建平', '林秀兰', '陈志强', '黄晓梅', '吴海涛',
  '郑立群', '冯国栋', '褚卫华', '蒋春燕', '沈立军',
  '韩雪松', '杨光明',
]

const ROUTINE_ISSUES = [
  '例行巡线，光缆外皮完好，标识清晰',
  '杆路与标桩无倾斜，通道净空正常',
  '接头盒密封良好，熔接损耗复测合格',
  '个别标识桩漆面脱落，已登记补刷',
  '鸟害防护装置完好，未见鸟巢',
  '沿线施工点已看护，光缆无外露',
  '光时域测试曲线正常，衰减在阈值内',
  '余缆盘留规整，盘留架牢固',
  '跨路段落护槽完好，警示标识齐全',
  '汛期后复查，河床段光缆埋深正常',
]

const STATUS_CYCLE: Array<EntryRow['status']> = ['已确认', '已确认', '待确认', '草稿', '已撤回']

function pad(value: number, length = 4): string {
  return String(value).padStart(length, '0')
}

/** 以公历日期估算刊期（ISO 周序号），形如 2026年第49期。 */
export function issuePeriodOf(dateText: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText)
  if (!match) return '2026年第49期'
  const year = Number(match[1])
  const date = new Date(year, Number(match[2]) - 1, Number(match[3]))
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = (target.getUTCDay() + 6) % 7
  target.setUTCDate(target.getUTCDate() - dayNum + 3)
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4))
  const week =
    1 +
    Math.round(
      (target.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000),
    )
  return `${year}年第${pad(week, 2)}期`
}

function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`
}

function makeRow(partial: EntryRow): EntryRow {
  return { ...partial }
}

export function buildReportRows(): EntryRow[] {
  const rows: EntryRow[] = []

  // 1..58：常规报告。日期从 2026-09-01 起按固定步长铺开，保证顺序与高度可复现。
  for (let i = 1; i <= 58; i += 1) {
    const dayOffset = (i * 3) % 99
    const date = new Date(2026, 8, 1 + dayOffset)
    const dateText = formatDate(date)
    const section = `SEC-${pad(((i - 1) % 16) + 1, 2)}`
    const status = STATUS_CYCLE[i % STATUS_CYCLE.length]
    const issue = issuePeriodOf(dateText)
    const abnormal = status === '已撤回' || (status === '待确认' && i % 3 === 0)
    const pending = status === '草稿' || status === '待确认'
    rows.push(
      makeRow({
        id: i,
        status,
        pending,
        abnormal,
        巡线日期: dateText,
        区段编号: section,
        发现问题: ROUTINE_ISSUES[i % ROUTINE_ISSUES.length],
        刊期: issue,
        登记编号: `REPO-${pad(i)}`,
        负责人: INSPECTORS[i % INSPECTORS.length],
        生效版本: '正本',
        签出版本: '正本',
        附注: i % 4 === 0 ? '已纳入月度巡线台账' : '常规巡线归档资料',
      }),
    )
  }

  // 59：R-7 甲版 —— 既有签出、既有下载交付，归档台凭签出号查验实物。
  rows.push(
    makeRow({
      id: 59,
      status: '已确认',
      pending: false,
      abnormal: false,
      巡线日期: '2026-12-03',
      区段编号: 'R-7',
      发现问题: 'R-7区段例行巡线：北岭步道三段观察路线复测完成，甲版记录现场签出',
      刊期: '2026年第49期',
      登记编号: 'REPO-59',
      负责人: '周建平',
      生效版本: '甲版',
      签出版本: '甲版',
      附注: '甲版已签出并下载交付件，签出号 QC-R7-A-20261203-001',
    }),
  )

  // 60：R-7 乙版 —— 替代甲版的修订稿，初始待确认，确认并替代后生成确切档号的归档待办。
  rows.push(
    makeRow({
      id: 60,
      status: '待确认',
      pending: true,
      abnormal: false,
      巡线日期: '2026-12-03',
      区段编号: 'R-7',
      发现问题: 'R-7区段复核修订：乙版修正东谷段标高与剖面里程，待确认后替代甲版发布',
      刊期: '2026年第49期',
      登记编号: 'REPO-60',
      负责人: '林秀兰',
      生效版本: '乙版',
      签出版本: '乙版',
      附注: '乙版为甲版的替代修订稿，确认后另立归档档号',
    }),
  )

  // 61：FT-7 甲版 —— 已撤回。
  rows.push(
    makeRow({
      id: 61,
      status: '已撤回',
      pending: false,
      abnormal: true,
      巡线日期: '2026-12-05',
      区段编号: 'FT-7',
      发现问题: 'FT-7区段甲版报告：标识桩偏移记录有误，甲版撤回作废，等待乙版复核',
      刊期: '2026年第49期',
      登记编号: 'REPO-61',
      负责人: '陈志强',
      生效版本: '甲版',
      签出版本: '甲版',
      附注: '甲版撤回，不再作为归档依据',
    }),
  )

  // 62：FT-7 乙版 —— 已确认，同时是未检索列表中的末条 FT-7 报告。
  rows.push(
    makeRow({
      id: 62,
      status: '已确认',
      pending: false,
      abnormal: false,
      巡线日期: '2026-12-05',
      区段编号: 'FT-7',
      发现问题: 'FT-7区段乙版报告：复核标识桩位置并修正坐标，乙版确认，为FT-7现行有效版本',
      刊期: '2026年第49期',
      登记编号: 'REPO-62',
      负责人: '黄晓梅',
      生效版本: '乙版',
      签出版本: '乙版',
      附注: '乙版确认，替代已撤回的甲版',
    }),
  )

  return rows
}

/** FT-7 检索应命中的两行（甲撤回、乙确认）。 */
export const FT7_VERSION_IDS = [61, 62] as const
/** R-7 甲乙两版对应的报告 id。 */
export const R7_VERSION_IDS = { 甲: 59, 乙: 60 } as const
