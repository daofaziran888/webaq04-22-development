# 光缆巡检记录

登记光缆区段与杆塔信息，管理光时域测试与故障定位，生成巡线报告与统计。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 光缆区段 | `segment` | 光缆区段 | 区段编号、起点位置、终点位置 |
| 杆塔记录 | `pole` | 杆塔记录 | 杆塔编号、杆塔类型、经纬坐标 |
| 光时域测试 | `ot` | 光时域测试 | 区段编号、测试波长、衰减值 |
| 接头记录 | `splice` | 接头记录 | 接头编号、接头位置、熔接损耗 |
| 路径变更 | `route` | 路径变更 | 原路径、新路径、变更原因 |
| 故障定位 | `fault` | 故障定位 | 区段编号、断点距离、发现时间 |
| 抢修记录 | `recover` | 抢修记录 | 故障编号、抢修方案、恢复时间 |
| 余量记录 | `margin` | 余量记录 | 区段编号、备缆长度、盘留位置 |
| 仪器台账 | `device` | 仪器台账 | 仪器编号、仪器型号、校准日期 |
| 现场照片 | `photo` | 现场照片 | 照片编号、拍摄对象、杆塔编号 |
| 鸟害记录 | `colony` | 鸟害记录 | 区段编号、鸟粪等级、防护措施 |
| 标识标记 | `posted` | 标识标记 | 标桩编号、标桩类型、位置描述 |
| 巡线合同 | `contract` | 巡线合同 | 合同文档号、巡线范围、服务商名 |
| 巡线安排 | `plan` | 巡线安排 | 区段编号、计划日期、巡线人员 |
| 巡线报告 | `report` | 巡线报告 | 巡线日期、区段编号、发现问题 |
| 资料归档 | `archive` | 资料归档 | 档案编号、归档日期、档案类型 |
| 统计数据 | `stats` | 统计数据 | 统计月份、巡线里程、故障次数 |
| 巡线交接 | `handover` | 巡线交接 | 交出人员、接手人员、交接区段 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `fiber-patrol-desk:entries` 这一项，或调用 `resetModule(模块)`。

## 巡线报告导出交付与资料归档核查

巡线报告（`/report`）在通用清单导出之外，新增了**导出交付凭据**链路：

- 首次打开即播种 **62 份巡线报告**（`src/data/report-seed.ts`），其中 `FT-7` 为
  甲版（已撤回，id 61）/乙版（已确认，id 62）两行，`R-7` 为甲版（id 59，已带既有
  签出号 `QC-R7-A-20261203-001` 与原始交付件）与乙版（id 60）。
- 交付前由 `src/domain/report-delivery.ts` 独立核对**刊期、区段、签出版本**三项，
  交付件只绑定单个报告版本（单个 report id），甲乙并发确认也不会混单；凭据含
  交付号、签出号、三项核对值与内容校验码（哈希）。
- 报告详情（点击行或「打开报告」，支持 `/report?reportId=<id>` 深链）顶部即为
  「签出保障」与「导出交付凭据」动作区；同一签出再次导出返回**同一原交付件**
  （同交付号、同哈希，台账记录重新取件次数），「签出新资料」则生成新签出号与新交付号。
- 资料归档工作台（`/archive`，`src/views/ArchiveWorkbench.vue`）可凭甲版签出号
  **查验实物**（兼容既有签出的甲版，甲版记录不会被乙版替代改写）；乙版确认并替代
  甲版后幂等生成确切档号（如 `DA-2026-R7-B-0001`）的归档待办与归档登记行。
- 交付台账持久化在 `fiber-patrol-desk:report-checkouts`、
  `fiber-patrol-desk:report-deliveries`、`fiber-patrol-desk:archive-todos`、
  `fiber-patrol-desk:series-supersessions`；多页面同源共享并通过 `storage` 事件实时刷新。
- 不变量测试见 `frontend/tests/report-delivery.test.ts`（`npm test`）。

