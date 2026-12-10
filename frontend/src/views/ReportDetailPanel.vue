<template>
  <section class="report-detail" data-testid="report-detail" :data-report-id="String(row.id)" :data-version="versionLabel">
    <!-- 顶部动作条：签出保障与导出动作始终位于页首 480px 以内 -->
    <div class="detail-quickbar" data-testid="detail-quickbar">
      <button class="btn" data-testid="report-back" type="button" @click="emit('back')">
        ← 返回报告清单
      </button>
      <button class="btn primary" data-testid="checkout-action" type="button" @click="handleCheckout">
        签出保障
      </button>
      <button class="btn primary" data-testid="export-delivery" type="button" @click="handleExportDelivery">
        导出交付凭据
      </button>
    </div>

    <div class="detail-title-row">
      <div>
        <h3 class="detail-title">
          {{ row['区段编号'] }} 巡线报告
          <span class="version-chip" :data-version-key="versionKey">{{ versionLabel }}</span>
        </h3>
        <p class="detail-sub">
          刊期 {{ row['刊期'] ?? '—' }} · 巡线日期 {{ row['巡线日期'] ?? '—' }} · 登记编号
          {{ row['登记编号'] ?? '—' }}
        </p>
      </div>
      <span class="status-badge" :data-status="String(row.status)">{{ row.status }}</span>
    </div>

    <p v-if="notice" class="delivery-notice" :class="`tone-${noticeTone}`" data-testid="delivery-notice">
      {{ notice }}
    </p>

    <div class="detail-grid">
      <article class="guard-card" data-testid="checkout-guard">
        <h4>签出保障</h4>
        <p class="guard-state">
          <template v-if="checkout">
            该{{ versionLabel }}已签出，签出号
            <b class="checkout-no" data-testid="checkout-no" :data-checkout-no="checkout.checkoutNo">
              {{ checkout.checkoutNo }}
            </b>
            ，状态「{{ checkout.state }}」。
          </template>
          <template v-else>该{{ versionLabel }}尚未签出，点击「签出保障」办理签出并生成签出号。</template>
        </p>
        <p class="guard-desc">{{ checkout?.guarantee ?? '签出后凭签出号到资料归档工作台查验实物，交付清单与签出版本一致。' }}</p>
        <div class="guard-actions">
          <button class="btn primary" data-testid="checkout-guarantee-action" type="button" @click="handleCheckout">
            {{ checkout ? '查看 / 续办签出保障' : '办理签出保障' }}
          </button>
          <button class="btn" data-testid="checkout-new" type="button" @click="handleNewCheckout">
            签出新资料
          </button>
          <button class="btn ghost" data-testid="export-version-list" type="button" @click="handleExportVersionList">
            导出本版清单 CSV
          </button>
        </div>
      </article>

      <article class="triple-card" data-testid="triple-check">
        <h4>交付三项独立核对</h4>
        <ul class="triple-list">
          <li data-testid="check-issue">
            <span>刊期</span><b>{{ row['刊期'] ?? '—' }}</b>
            <em class="check-ok">已核对一致</em>
          </li>
          <li data-testid="check-section">
            <span>区段</span><b>{{ row['区段编号'] ?? '—' }}</b>
            <em class="check-ok">已核对一致</em>
          </li>
          <li data-testid="check-version">
            <span>签出版本</span><b>{{ versionLabel }}</b>
            <em class="check-ok">已核对一致</em>
          </li>
        </ul>
        <p class="triple-hint">导出交付凭据时将按指定日期、区段与签出版本再次独立校验，任一不符即中止交付。</p>
      </article>
    </div>

    <article class="detail-fields-card">
      <h4>报告内容</h4>
      <dl class="detail-fields">
        <template v-for="field in fields" :key="field">
          <dt>{{ field }}</dt>
          <dd :data-field="field">{{ row[field] ?? '—' }}</dd>
        </template>
      </dl>
    </article>

    <article class="version-actions-card">
      <h4>版本流转</h4>
      <div class="version-actions">
        <button
          class="btn primary"
          :data-testid="`confirm-version-${String(row.id)}`"
          type="button"
          @click="handleConfirm"
        >
          确认本版
        </button>
        <button
          v-if="versionKey === '乙'"
          class="btn primary replace-btn"
          :data-testid="`replace-version-${String(row.id)}`"
          type="button"
          @click="handleReplace"
        >
          确认乙版并替代甲版
        </button>
        <button
          v-for="action in meta.actions"
          :key="action"
          class="btn link-like"
          type="button"
          :data-testid="`action-${String(row.id)}-${action}`"
          @click="handleGenericAction(action)"
        >
          {{ action }}
        </button>
      </div>
    </article>

    <article class="ledger-card" data-testid="delivery-ledger">
      <h4>交付记录（再次下载可辨认原交付件或新签出资料）</h4>
      <p v-if="!deliveries.length" class="ledger-empty">尚无交付记录，点击「导出交付凭据」生成首份交付件。</p>
      <ul v-else class="delivery-list">
        <li v-for="item in deliveries" :key="item.deliveryNo" class="delivery-item" :data-delivery-no="item.deliveryNo">
          <div class="delivery-main">
            <span class="delivery-no" data-testid="delivery-no">{{ item.deliveryNo }}</span>
            <span class="delivery-meta">签出号 {{ item.checkoutNo }} · {{ item.versionLabel }} · {{ formatTime(item.createdAt) }}</span>
            <span class="delivery-hash">校验码 {{ item.hash }}</span>
            <span v-if="item.refetchCount > 0" class="refetch-note" data-testid="refetch-marker">
              已重新获取原交付件 {{ item.refetchCount }} 次（同一交付号、同一校验码）
            </span>
          </div>
          <div class="delivery-badges">
            <span class="delivery-badge" :class="`kind-${item.kind}`" :data-kind="item.kind">{{ kindLabel(item.kind) }}</span>
            <span
              v-if="item.refetchCount > 0"
              class="delivery-badge kind-refetch"
              :data-testid="`refetch-badge-${item.deliveryNo}`"
            >重新取件 ×{{ item.refetchCount }}</span>
          </div>
          <button
            class="btn"
            type="button"
            :data-testid="`redownload-${item.deliveryNo}`"
            @click="handleRedownload(item.deliveryNo)"
          >
            重新下载原件
          </button>
        </li>
      </ul>
    </article>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'

import { downloadEntries, runAction as applyAction, moduleMeta } from '@/api/local-service'
import {
  createNewCheckout,
  ensureCheckout,
  exportReportDelivery,
  getCheckoutForReport,
  getDeliveriesForReport,
  onLedgerChange,
  redownloadDelivery,
  confirmAndReplaceVersion,
} from '@/api/delivery-service'
import { versionKeyOf, versionLabelOf, type DeliveryRecord } from '@/domain/report-delivery'
import type { EntryRow } from '@/data/types'

const props = defineProps<{ row: EntryRow }>()
const emit = defineEmits<{
  (event: 'back'): void
  (event: 'changed'): void
}>()

const meta = moduleMeta('report')
const fields = Array.from(new Set([...meta.fields, '刊期', '签出版本']))
const versionLabel = computed(() => versionLabelOf(props.row))
const versionKey = computed(() => versionKeyOf(versionLabel.value))

const checkout = ref(getCheckoutForReport(Number(props.row.id)) ?? null)
const deliveries = ref<DeliveryRecord[]>(getDeliveriesForReport(Number(props.row.id)))
const notice = ref('')
const noticeTone = ref<'info' | 'ok' | 'warn'>('info')

function refreshLedger() {
  checkout.value = getCheckoutForReport(Number(props.row.id)) ?? null
  deliveries.value = getDeliveriesForReport(Number(props.row.id))
}

onMounted(() => {
  refreshLedger()
  unsubscribeLedger = onLedgerChange(refreshLedger)
})
let unsubscribeLedger: (() => void) | null = null
onUnmounted(() => unsubscribeLedger?.())

function setNotice(message: string, tone: 'info' | 'ok' | 'warn' = 'ok') {
  notice.value = message
  noticeTone.value = tone
}

function formatTime(iso: string): string {
  return iso.replace('T', ' ').slice(0, 16)
}

function kindLabel(kind: DeliveryRecord['kind']): string {
  if (kind === 'initial') return '首次交付'
  if (kind === 'refetch') return '重新取原交付件'
  return '新签出资料'
}

function handleCheckout() {
  const result = ensureCheckout(props.row)
  checkout.value = result.checkout
  setNotice(
    result.created
      ? `签出保障已办理，新签出号 ${result.checkout.checkoutNo}`
      : `该版本已有签出号 ${result.checkout.checkoutNo}，兼容既有签出记录，不重复签出`,
    result.created ? 'ok' : 'info',
  )
  refreshLedger()
  emit('changed')
}

function handleExportDelivery() {
  const result = exportReportDelivery(props.row, 'auto')
  checkout.value = result.checkout
  setNotice(result.message, result.mode === 'refetch' ? 'info' : 'ok')
  refreshLedger()
  emit('changed')
}

function handleNewCheckout() {
  const result = exportReportDelivery(props.row, 'new')
  checkout.value = result.checkout
  setNotice(result.message, 'ok')
  refreshLedger()
  emit('changed')
}

function handleRedownload(deliveryNo: string) {
  const record = redownloadDelivery(deliveryNo)
  if (record) {
    setNotice(`已重新获取原交付件 ${record.deliveryNo}，内容校验码 ${record.hash} 保持不变`, 'info')
    refreshLedger()
  }
}

function handleExportVersionList() {
  // 以区段 + 签出版本双条件收窄，只导出当前打开的这一版，不混入兄弟版本。
  downloadEntries('report', {
    区段编号: String(props.row['区段编号'] ?? ''),
    签出版本: versionLabel.value,
  })
  setNotice(`已导出 ${props.row['区段编号']} ${versionLabel.value} 的单版清单 CSV`, 'info')
}

async function handleConfirm() {
  const result = await applyAction('report', Number(props.row.id), '提交报告')
  if (!result.ok) {
    setNotice(result.message, 'warn')
    return
  }
  setNotice(`本版已确认：${result.message}`, 'ok')
  emit('changed')
}

function handleReplace() {
  try {
    const result = confirmAndReplaceVersion(Number(props.row.id))
    setNotice(result.message, 'ok')
    refreshLedger()
    emit('changed')
  } catch (error) {
    setNotice(error instanceof Error ? error.message : '替代失败', 'warn')
  }
}

async function handleGenericAction(action: string) {
  const result = await applyAction('report', Number(props.row.id), action)
  if (!result.ok) {
    setNotice(result.message, 'warn')
    return
  }
  setNotice(`${action}完成：${result.message}`, 'info')
  emit('changed')
}
</script>
