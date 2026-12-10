<template>
  <section class="page report-page" :data-module="meta.key" :data-count="String(total)">
    <ReportDetailPanel
      v-if="selectedRow"
      :key="`detail-${selectedRow.id}`"
      :row="selectedRow"
      @back="closeDetail"
      @changed="reload"
    />

    <template v-else>
      <header class="page-head">
        <div>
          <h2>{{ meta.name }}</h2>
          <p class="page-desc">{{ meta.desc }}</p>
        </div>
        <div class="page-actions">
          <button class="btn" data-testid="open-delivery" type="button" @click="deliveryOpen = true">
            导出交付凭据
          </button>
          <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
            登记{{ meta.entity }}
          </button>
          <button class="btn" data-testid="export" type="button" @click="exportRows">
            导出{{ meta.name }}清单
          </button>
        </div>
      </header>

      <div class="stat-row">
        <article v-for="item in stats" :key="item.label" class="stat-card">
          <span class="stat-label">{{ item.label }}</span>
          <strong class="stat-value">{{ item.value }}</strong>
        </article>
      </div>

      <p class="status-legend">
        <span v-for="item in statusSummary" :key="item.status" class="legend-item">
          {{ item.status }}：{{ item.count }}
        </span>
      </p>

      <form class="filter-bar" @submit.prevent="reload">
        <label v-for="field in filterFields" :key="field" class="filter-item">
          <span>{{ field }}</span>
          <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
        </label>
        <button class="btn" data-testid="query" type="submit">查询</button>
        <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
      </form>

      <div class="table-scroll">
        <table class="data-table report-table">
          <thead>
            <tr>
              <th v-for="column in meta.fields" :key="column">{{ column }}</th>
              <th>当前状态</th>
              <th>可执行动作</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="row in rows"
              :key="String(row.id)"
              :data-testid="`row-${row.id}`"
              :data-status="String(row.status)"
              class="report-row"
              @click="openReport(row)"
            >
              <td v-for="column in meta.fields" :key="column">{{ row[column] ?? '—' }}</td>
              <td class="status-cell">
                <span class="status-text">{{ row.status }}</span>
                <button
                  class="link open-inline"
                  type="button"
                  :data-testid="`open-report-${row.id}`"
                  @click.stop="openReport(row)"
                >
                  打开报告
                </button>
              </td>
              <td class="row-actions" @click.stop>
                <button
                  v-for="action in meta.actions"
                  :key="action"
                  class="link"
                  type="button"
                  :data-testid="`action-${row.id}-${action}`"
                  @click="runAction(action, row)"
                >
                  {{ action }}
                </button>
              </td>
            </tr>
            <tr v-if="!rows.length">
              <td :colspan="meta.fields.length + 2" class="empty-state">
                暂无{{ meta.name }}数据，可先登记{{ meta.entity }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
        <form class="modal" @submit.prevent="submitCreate">
          <h3>登记{{ meta.entity }}</h3>
          <label v-for="field in meta.fields" :key="field" class="create-field">
            <span>{{ field }}</span>
            <input
              v-model="createValues[field]"
              :data-testid="`create-${field}`"
              :required="meta.fields.slice(0, 3).includes(field)"
            />
          </label>
          <div class="page-actions">
            <button class="btn" type="button" @click="showCreate = false">取消</button>
            <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
              {{ creating ? '提交中…' : '确认登记' }}
            </button>
          </div>
        </form>
      </div>

      <ReportDeliveryDialog v-if="deliveryOpen" @close="deliveryOpen = false" @generated="reload" />

      <footer class="page-foot">
        <span>共 {{ total }} 条{{ meta.name }}记录</span>
        <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
      </footer>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import {
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import { ensureLedgerSeed } from '@/api/delivery-service'
import ReportDetailPanel from '@/views/ReportDetailPanel.vue'
import ReportDeliveryDialog from '@/views/ReportDeliveryDialog.vue'
import type { EntryRow } from '@/data/types'

const meta = moduleMeta('report')
const route = useRoute()
const router = useRouter()

const rows = ref<EntryRow[]>([])
const total = ref(0)
const errorMessage = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})
const deliveryOpen = ref(false)
const selectedId = ref<number | null>(null)

const selectedRow = computed<EntryRow | null>(() => {
  if (selectedId.value === null) return null
  return rows.value.find((row) => Number(row.id) === selectedId.value) ?? null
})

const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: rows.value.filter((row) => row.status === meta.statuses[1]).length },
  {
    label: meta.metrics[2],
    value: rows.value.filter((row) => row.status === '已确认').length,
  },
])

const statusSummary = computed(() =>
  meta.statuses.map((status) => ({
    status,
    count: rows.value.filter((row) => String(row.status) === status).length,
  })),
)

function resetFilters() {
  filters.value = {}
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function openCreate() {
  createValues.value = Object.fromEntries(meta.fields.map((field) => [field, '']))
  errorMessage.value = ''
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

async function runAction(action: string, row: EntryRow) {
  errorMessage.value = ''
  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

function openReport(row: EntryRow) {
  selectedId.value = Number(row.id)
  void router.replace({ query: { reportId: String(row.id) } })
  if (typeof window !== 'undefined') window.scrollTo(0, 0)
}

function closeDetail() {
  selectedId.value = null
  void router.replace({ query: {} })
  if (typeof window !== 'undefined') window.scrollTo(0, 0)
}

let requestNumber = 0
async function reload() {
  const current = ++requestNumber
  errorMessage.value = ''
  try {
    const payload = await listEntries(meta.key, filters.value)
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
    syncSelectionFromQuery()
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

function syncSelectionFromQuery() {
  const raw = route.query.reportId
  const id = Array.isArray(raw) ? raw[0] : raw
  if (id && /^\d+$/.test(String(id))) {
    const numeric = Number(id)
    if (rows.value.some((row) => Number(row.id) === numeric)) selectedId.value = numeric
  }
}

watch(
  () => route.query.reportId,
  () => {
    if (selectedId.value === null) syncSelectionFromQuery()
  },
)

onMounted(() => {
  ensureLedgerSeed()
  void reload()
})
</script>
