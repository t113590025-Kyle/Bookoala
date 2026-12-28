<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useAuthStore } from '../stores/authStore'
import { useCartStore } from '../stores/cartStore'
import { apiRequest } from '../api/client'
import {
  BookOpen, ArrowLeft, User, ShoppingCart, Check, LogOut, KeyRound,
  ClipboardList, RefreshCw, XCircle, Star, X, CreditCard, ShieldCheck
} from 'lucide-vue-next'

const props = defineProps({
  initialTab: {
    type: String,
    default: 'profile'
  }
})

const emit = defineEmits(['go-home', 'open-cart'])
const authStore = useAuthStore()
const cartStore = useCartStore()

const activeTab = ref(props.initialTab || 'profile') // 'profile' | 'orders'

watch(
  () => props.initialTab,
  (tab) => {
    if (tab) activeTab.value = tab
  }
)

// ==================== 個人資料 (AMMS) ====================
const profileForm = ref({
  email: '',
  name: '',
  phone_no: '',
  address: ''
})
const errorMsg = ref('')

const passwordForm = ref({
  current_password: '',
  new_password: '',
  confirm_password: ''
})
const passwordError = ref('')
const isSavingPassword = ref(false)
const showPasswordSection = ref(false)

watch(
  () => authStore.user,
  (u) => {
    if (u) {
      profileForm.value = {
        email: u.email || '',
        name: u.name || '',
        phone_no: u.phone_no || '',
        address: u.address || ''
      }
    }
  },
  { immediate: true }
)

const saveProfile = async () => {
  errorMsg.value = ''
  if (!profileForm.value.email.trim()) {
    errorMsg.value = '電子郵件不可為空'
    return
  }
  if (!profileForm.value.name.trim()) {
    errorMsg.value = '姓名不可為空'
    return
  }
  try {
    await authStore.updateProfile({
      email: profileForm.value.email.trim(),
      name: profileForm.value.name.trim(),
      phone_no: profileForm.value.phone_no.trim() || undefined,
      address: profileForm.value.address.trim() || undefined
    })
    cartStore.showToast('個人資料已成功更新')
  } catch (err) {
    errorMsg.value = err.message || '更新失敗'
  }
}

const savePassword = async () => {
  passwordError.value = ''
  if (passwordForm.value.new_password.length < 6) {
    passwordError.value = '新密碼至少需 6 個字元'
    return
  }
  if (passwordForm.value.new_password !== passwordForm.value.confirm_password) {
    passwordError.value = '兩次輸入的新密碼不一致'
    return
  }
  isSavingPassword.value = true
  try {
    await apiRequest('/auth/password', {
      method: 'PATCH',
      body: JSON.stringify({
        current_password: passwordForm.value.current_password,
        new_password: passwordForm.value.new_password
      })
    })
    passwordForm.value = {
      current_password: '',
      new_password: '',
      confirm_password: ''
    }
    cartStore.showToast('密碼已成功修改')
    showPasswordSection.value = false
  } catch (err) {
    passwordError.value = err.message || '修改密碼失敗'
  } finally {
    isSavingPassword.value = false
  }
}

// ==================== 歷史訂單與物流追蹤 (OLMS / BBS-F-007) ====================
const myOrders = ref([])
const isLoadingOrders = ref(false)
const statusFilter = ref('all')

const orderStatusMap = {
  0: { text: '待出貨', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  1: { text: '待取貨', cls: 'bg-sky-100 text-sky-800 border-sky-300' },
  2: { text: '已取貨', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  3: { text: '已取消', cls: 'bg-rose-100 text-rose-800 border-rose-300' }
}

const paymentStatusMap = {
  0: '未付款',
  1: '已付款',
  2: '付款失敗',
  3: '已退款'
}

const filteredOrders = computed(() => {
  if (statusFilter.value === 'all') return myOrders.value
  return myOrders.value.filter((o) => o.status === Number(statusFilter.value))
})

const fetchMyOrders = async () => {
  isLoadingOrders.value = true
  try {
    const data = await apiRequest('/orders/my')
    myOrders.value = data.items || []
  } catch (err) {
    cartStore.showToast(err.message || '載入歷史訂單失敗')
  } finally {
    isLoadingOrders.value = false
  }
}

const cancelOrder = async (order) => {
  if (!confirm(`確定要取消訂單 #${order.order_id} 嗎？取消後將自動回補商品庫存。`)) {
    return
  }
  try {
    await apiRequest(`/orders/${order.order_id}/cancel`, { method: 'PATCH' })
    cartStore.showToast(`訂單 #${order.order_id} 已取消`)
    await Promise.all([fetchMyOrders(), cartStore.fetchBooksAndCategories()])
  } catch (err) {
    cartStore.showToast(err.message || '取消訂單失敗')
  }
}

watch(activeTab, (tab) => {
  if (tab === 'orders') {
    fetchMyOrders()
  }
})

onMounted(() => {
  if (activeTab.value === 'orders') {
    fetchMyOrders()
  }
})

const formatDate = (iso) => {
  if (!iso) return ''
  return new Date(iso).toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

// ==================== 書評撰寫 (BRMS / BBS-B-806) ====================
const reviewTargetItem = ref(null)
const reviewForm = ref({
  rating: 5,
  comment: ''
})
const reviewError = ref('')
const isSubmittingReview = ref(false)
const reviewBackdropDown = ref(false)

const openReviewModal = (item) => {
  reviewTargetItem.value = item
  reviewForm.value = { rating: 5, comment: '' }
  reviewError.value = ''
}

const submitReview = async () => {
  if (!reviewTargetItem.value) return
  reviewError.value = ''
  isSubmittingReview.value = true
  try {
    await apiRequest('/reviews', {
      method: 'POST',
      body: JSON.stringify({
        order_item_id: Number(reviewTargetItem.value.order_item_id),
        rating: reviewForm.value.rating,
        comment: reviewForm.value.comment.trim() || undefined
      })
    })
    cartStore.showToast('感謝您的書評與評分！')
    reviewTargetItem.value = null
    await fetchMyOrders()
  } catch (err) {
    reviewError.value = err.message || '送出書評失敗'
  } finally {
    isSubmittingReview.value = false
  }
}

// ==================== 模擬線上付款 (FMS) ====================
const payTargetOrder = ref(null)
const isPayingOrder = ref(false)

const submitOrderPayment = async (success) => {
  if (!payTargetOrder.value) return
  isPayingOrder.value = true
  try {
    await apiRequest(`/orders/${payTargetOrder.value.order_id}/pay`, {
      method: 'POST',
      body: JSON.stringify({ success })
    })
    cartStore.showToast(success ? '線上付款成功！' : '模擬付款失敗')
    payTargetOrder.value = null
    await fetchMyOrders()
  } catch (err) {
    cartStore.showToast(err.message || '付款處理失敗')
  } finally {
    isPayingOrder.value = false
  }
}

const handleLogout = () => {
  authStore.logout()
  cartStore.clearLocalCart()
  emit('go-home')
}
</script>

<template>
  <div class="flex-1 flex flex-col bg-[#f5f5f0]">
    <!-- 頂部列 -->
    <header class="bg-white border-b-2 border-emerald-700">
      <div class="max-w-[1140px] mx-auto px-4 h-18 flex items-center justify-between gap-4">
        <div @click="emit('go-home')" class="flex items-center gap-2.5 cursor-pointer">
          <div class="w-9 h-9 rounded bg-emerald-700 text-white flex items-center justify-center">
            <BookOpen class="w-5 h-5" />
          </div>
          <div>
            <div class="text-xl font-extrabold tracking-tight text-emerald-800 leading-none">Bookoala</div>
            <div class="text-[11px] text-stone-400 mt-0.5">會員中心</div>
          </div>
        </div>

        <div class="flex items-center gap-3">
          <button
            @click="emit('go-home')"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-stone-300 rounded bg-stone-50 hover:bg-white text-stone-700 cursor-pointer"
          >
            <ArrowLeft class="w-3.5 h-3.5" />
            <span>返回書城</span>
          </button>
          <button
            @click="emit('open-cart')"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold rounded cursor-pointer"
          >
            <ShoppingCart class="w-3.5 h-3.5" />
            <span>購物車 ({{ cartStore.totalCount }})</span>
          </button>
          <button
            @click="handleLogout"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-stone-300 rounded hover:text-rose-600 bg-white cursor-pointer"
          >
            <LogOut class="w-3.5 h-3.5" />
            <span>登出</span>
          </button>
        </div>
      </div>
    </header>

    <!-- 會員中心 Tabs -->
    <div class="bg-white border-b border-stone-200">
      <div class="max-w-[1140px] mx-auto px-4 flex gap-6 text-sm font-bold">
        <button
          @click="activeTab = 'profile'"
          :class="[
            'py-3.5 border-b-2 flex items-center gap-2 cursor-pointer transition',
            activeTab === 'profile'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          ]"
        >
          <User class="w-4 h-4" />
          <span>個人資料</span>
        </button>
        <button
          @click="activeTab = 'orders'"
          :class="[
            'py-3.5 border-b-2 flex items-center gap-2 cursor-pointer transition',
            activeTab === 'orders'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          ]"
        >
          <ClipboardList class="w-4 h-4" />
          <span>我的訂單</span>
        </button>
      </div>
    </div>

    <main class="flex-1 max-w-[1140px] w-full mx-auto px-4 py-8 space-y-6">
      <!-- ==================== Tab 1：個人資料 ==================== -->
      <template v-if="activeTab === 'profile'">
        <div class="bg-white border border-stone-200 shadow-2xs max-w-2xl mx-auto">
          <div class="bg-[#3b3b3b] text-white px-6 py-3.5 flex items-center gap-2 text-sm font-bold">
            <User class="w-4 h-4 text-emerald-400" />
            <span>個人資料設定（對應資料表：users）</span>
          </div>

          <form @submit.prevent="saveProfile" class="p-6 space-y-4">
            <div
              v-if="errorMsg"
              class="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3 py-2 rounded-xs"
            >
              {{ errorMsg }}
            </div>

            <div>
              <label class="block text-xs text-stone-600 mb-1">電子郵件 (Email) *</label>
              <input
                v-model="profileForm.email"
                type="email"
                required
                class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
              />
            </div>

            <div>
              <label class="block text-xs text-stone-600 mb-1">會員姓名 *</label>
              <input
                v-model="profileForm.name"
                type="text"
                required
                class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
              />
            </div>

            <div>
              <label class="block text-xs text-stone-600 mb-1">聯絡手機 (phone_no)</label>
              <input
                v-model="profileForm.phone_no"
                type="text"
                placeholder="0912-345-678"
                class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
              />
            </div>

            <div>
              <label class="block text-xs text-stone-600 mb-1">預設配送地址 (address)</label>
              <input
                v-model="profileForm.address"
                type="text"
                placeholder="請輸入完整配送地址"
                class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
              />
            </div>

            <div class="pt-2 flex items-center justify-between">
              <button
                type="button"
                @click="showPasswordSection = !showPasswordSection"
                class="px-6 py-2.5 border border-stone-300 bg-stone-50 hover:bg-stone-100 text-stone-800 text-sm font-bold rounded-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound class="w-4 h-4" />
                <span>{{ showPasswordSection ? '收合更改密碼' : '更改密碼' }}</span>
              </button>

              <button
                type="submit"
                :disabled="authStore.isAuthLoading"
                class="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-bold rounded-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Check class="w-4 h-4" />
                <span>{{ authStore.isAuthLoading ? '儲存中...' : '儲存個人資料' }}</span>
              </button>
            </div>
          </form>
        </div>

        <!-- 修改密碼 -->
        <div v-if="showPasswordSection" class="bg-white border border-stone-200 shadow-2xs max-w-2xl mx-auto">
          <div class="bg-[#3b3b3b] text-white px-6 py-3.5 flex items-center gap-2 text-sm font-bold">
            <KeyRound class="w-4 h-4 text-amber-400" />
            <span>修改密碼 (BBS-F-001)</span>
          </div>

          <form @submit.prevent="savePassword" class="p-6 space-y-4">
            <div
              v-if="passwordError"
              class="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3 py-2 rounded-xs"
            >
              {{ passwordError }}
            </div>

            <div>
              <label class="block text-xs text-stone-600 mb-1">目前密碼 *</label>
              <input
                v-model="passwordForm.current_password"
                type="password"
                required
                autocomplete="current-password"
                placeholder="請輸入目前的密碼"
                class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
              />
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label class="block text-xs text-stone-600 mb-1">新密碼（至少 6 碼）*</label>
                <input
                  v-model="passwordForm.new_password"
                  type="password"
                  required
                  minlength="6"
                  autocomplete="new-password"
                  placeholder="至少 6 個字元"
                  class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
                />
              </div>
              <div>
                <label class="block text-xs text-stone-600 mb-1">確認新密碼 *</label>
                <input
                  v-model="passwordForm.confirm_password"
                  type="password"
                  required
                  minlength="6"
                  autocomplete="new-password"
                  placeholder="再次輸入新密碼"
                  class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
                />
              </div>
            </div>

            <div class="pt-2 flex justify-end">
              <button
                type="submit"
                :disabled="isSavingPassword"
                class="px-6 py-2.5 bg-stone-800 hover:bg-stone-900 disabled:opacity-50 text-white text-sm font-bold rounded-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound class="w-4 h-4" />
                <span>{{ isSavingPassword ? '更新中...' : '更新密碼' }}</span>
              </button>
            </div>
          </form>
        </div>
      </template>

      <!-- ==================== Tab 2：我的訂單 (OLMS / BBS-F-007) ==================== -->
      <template v-else>
        <div class="bg-white border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2 text-xs">
            <span class="font-bold text-stone-700">訂單狀態篩選：</span>
            <select v-model="statusFilter" class="border border-stone-300 rounded px-2.5 py-1.5 outline-none">
              <option value="all">全部訂單 ({{ myOrders.length }})</option>
              <option value="0">待出貨</option>
              <option value="1">待取貨</option>
              <option value="2">已取貨</option>
              <option value="3">已取消</option>
            </select>
          </div>
          <button
            @click="fetchMyOrders"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-stone-300 rounded hover:bg-stone-50 cursor-pointer"
          >
            <RefreshCw class="w-3.5 h-3.5" />
            <span>重新整理</span>
          </button>
        </div>

        <div v-if="isLoadingOrders" class="bg-white border border-stone-200 p-12 text-center text-sm text-stone-400">
          歷史訂單載入中...
        </div>

        <div v-else-if="filteredOrders.length === 0" class="bg-white border border-stone-200 p-12 text-center space-y-3">
          <p class="text-sm text-stone-500">目前沒有符合條件的訂單紀錄</p>
          <button
            @click="emit('go-home')"
            class="px-5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded cursor-pointer"
          >
            前往書城逛逛
          </button>
        </div>

        <div v-else class="space-y-4">
          <div
            v-for="order in filteredOrders"
            :key="order.order_id"
            class="bg-white border border-stone-200 shadow-2xs p-5 space-y-4"
          >
            <!-- 訂單標頭 -->
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3">
              <div class="flex flex-wrap items-center gap-3 text-sm">
                <span class="font-mono font-bold text-stone-900">訂單 #{{ order.order_id }}</span>
                <span :class="['text-xs font-bold px-2 py-0.5 border rounded-xs', orderStatusMap[order.status]?.cls]">
                  {{ orderStatusMap[order.status]?.text }}
                </span>
                <span class="text-xs px-2 py-0.5 bg-stone-100 text-stone-700 rounded-xs">
                  {{ order.payment_method === 0 ? '線上支付' : '貨到付款' }}・{{ paymentStatusMap[order.payment_status] }}
                </span>
                <span class="text-xs text-stone-400">{{ formatDate(order.created_at) }}</span>
              </div>

              <div class="flex items-center gap-3">
                <span class="text-base font-extrabold text-[#9e2a2b]">
                  總計 ${{ Number(order.total_price).toLocaleString() }}
                </span>
                <button
                  v-if="order.payment_method === 0 && (order.payment_status === 0 || order.payment_status === 2) && order.status !== 3"
                  @click="payTargetOrder = order"
                  class="inline-flex items-center gap-1 px-3 py-1.5 text-xs bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold rounded-xs cursor-pointer"
                >
                  <CreditCard class="w-3.5 h-3.5" />
                  <span>前往線上付款</span>
                </button>
                <button
                  v-if="order.status === 0"
                  @click="cancelOrder(order)"
                  class="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-rose-300 text-rose-600 hover:bg-rose-50 font-bold rounded-xs cursor-pointer"
                >
                  <XCircle class="w-3.5 h-3.5" />
                  <span>取消訂單</span>
                </button>
              </div>
            </div>

            <!-- 物流進度條 (未取消時顯示) -->
            <div v-if="order.status !== 3" class="flex items-center text-xs pt-1">
              <div class="flex items-center gap-1.5">
                <span :class="['w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold', order.status >= 0 ? 'bg-emerald-700 text-white' : 'bg-stone-200 text-stone-500']">1</span>
                <span :class="order.status === 0 ? 'font-bold text-emerald-800' : 'text-stone-600'">待出貨</span>
              </div>
              <div :class="['flex-1 h-[2px] mx-3', order.status >= 1 ? 'bg-emerald-700' : 'bg-stone-200']"></div>
              <div class="flex items-center gap-1.5">
                <span :class="['w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold', order.status >= 1 ? 'bg-emerald-700 text-white' : 'bg-stone-200 text-stone-500']">2</span>
                <span :class="order.status === 1 ? 'font-bold text-emerald-800' : 'text-stone-600'">待取貨</span>
              </div>
              <div :class="['flex-1 h-[2px] mx-3', order.status >= 2 ? 'bg-emerald-700' : 'bg-stone-200']"></div>
              <div class="flex items-center gap-1.5">
                <span :class="['w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-bold', order.status >= 2 ? 'bg-emerald-700 text-white' : 'bg-stone-200 text-stone-500']">3</span>
                <span :class="order.status === 2 ? 'font-bold text-emerald-800' : 'text-stone-600'">已取貨</span>
              </div>
            </div>

            <!-- 購買書籍明細 -->
            <div class="bg-stone-50 border border-stone-200 rounded-xs divide-y divide-stone-200">
              <div
                v-for="item in order.items"
                :key="item.order_item_id"
                class="p-3 flex items-center justify-between gap-4 text-xs"
              >
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-12 h-12 shrink-0 bg-white border border-stone-200 rounded-xs flex items-center justify-center overflow-hidden p-1">
                    <img
                      v-if="item.cover_image && item.cover_image.startsWith('http')"
                      :src="item.cover_image"
                      :alt="item.title"
                      class="w-full h-full object-contain"
                    />
                    <BookOpen v-else class="w-5 h-5 text-emerald-700" />
                  </div>
                  <div class="min-w-0">
                    <div class="font-bold text-stone-900 truncate">{{ item.title }}</div>
                    <div class="text-stone-500 font-mono">ISBN {{ item.isbn }}</div>
                  </div>
                </div>
                <div class="text-right shrink-0 space-y-1">
                  <div class="text-stone-700">${{ Number(item.unit_price).toLocaleString() }} × {{ item.quantity }}</div>
                  <div class="font-bold text-[#9e2a2b]">${{ (Number(item.unit_price) * item.quantity).toLocaleString() }}</div>
                  <div v-if="order.status === 2" class="pt-0.5">
                    <span
                      v-if="item.has_review"
                      class="inline-block text-[11px] px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-xs font-medium"
                    >
                      已評價
                    </span>
                    <button
                      v-else
                      @click="openReviewModal(item)"
                      class="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold rounded-xs cursor-pointer"
                    >
                      <Star class="w-3 h-3" />
                      <span>撰寫書評</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </template>
    </main>

    <!-- 撰寫書評彈窗 (BRMS / BBS-B-806) -->
    <div
      v-if="reviewTargetItem"
      class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      @mousedown="reviewBackdropDown = $event.target === $event.currentTarget"
      @mouseup="if (reviewBackdropDown && $event.target === $event.currentTarget) reviewTargetItem = null; reviewBackdropDown = false"
    >
      <div class="bg-white w-full max-w-md rounded-sm shadow-xl border border-stone-200 p-5 space-y-4">
        <div class="flex items-center justify-between border-b border-stone-200 pb-3">
          <h3 class="text-sm font-bold text-stone-900">撰寫書評 (BBS-F-008)</h3>
          <button @click="reviewTargetItem = null" class="text-stone-400 hover:text-stone-700 cursor-pointer">
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="text-xs text-stone-600">
          書籍：<strong class="text-stone-900">{{ reviewTargetItem.title }}</strong>
        </div>

        <div
          v-if="reviewError"
          class="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3 py-2 rounded-xs"
        >
          {{ reviewError }}
        </div>

        <div class="space-y-1.5">
          <label class="block text-xs text-stone-600">星等評分（1 ~ 5 星）*</label>
          <div class="flex items-center gap-1.5">
            <button
              v-for="s in 5"
              :key="s"
              type="button"
              @click="reviewForm.rating = s"
              class="p-1 cursor-pointer hover:scale-110 transition"
            >
              <Star
                class="w-6 h-6"
                :class="s <= reviewForm.rating ? 'fill-amber-400 text-amber-500' : 'text-stone-300'"
              />
            </button>
            <span class="text-xs font-bold text-amber-700 ml-2">{{ reviewForm.rating }} 顆星</span>
          </div>
        </div>

        <div class="space-y-1.5">
          <label class="block text-xs text-stone-600">書評內容（選填）</label>
          <textarea
            v-model="reviewForm.comment"
            rows="4"
            placeholder="分享您的閱讀心得..."
            class="w-full border border-stone-300 rounded-xs px-3 py-2 text-sm outline-none focus:border-emerald-700"
          ></textarea>
        </div>

        <div class="flex justify-end gap-2 pt-2">
          <button
            type="button"
            @click="reviewTargetItem = null"
            class="px-4 py-2 text-xs border border-stone-300 rounded cursor-pointer"
          >
            取消
          </button>
          <button
            type="button"
            @click="submitReview"
            :disabled="isSubmittingReview"
            class="px-5 py-2 text-xs bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold rounded cursor-pointer"
          >
            {{ isSubmittingReview ? '送出中...' : '送出書評' }}
          </button>
        </div>
      </div>
    </div>

    <!-- 模擬第三方線上金流閘道彈窗 (FMS) -->
    <div v-if="payTargetOrder" class="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div class="bg-white w-full max-w-md rounded-sm shadow-2xl border border-stone-200 overflow-hidden">
        <div class="bg-stone-900 text-white px-5 py-3.5 flex items-center justify-between">
          <div class="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck class="w-4 h-4 text-emerald-400" />
            <span>模擬第三方金流閘道 (FMS)</span>
          </div>
          <button @click="payTargetOrder = null" class="text-stone-400 hover:text-white cursor-pointer">
            <X class="w-4 h-4" />
          </button>
        </div>

        <div class="p-6 space-y-4 text-xs">
          <div class="bg-stone-50 border border-stone-200 p-4 rounded-xs space-y-1.5">
            <div class="flex justify-between">
              <span class="text-stone-500">訂單編號</span>
              <span class="font-mono font-bold text-stone-900">#{{ payTargetOrder.order_id }}</span>
            </div>
            <div class="flex justify-between text-sm pt-1.5 border-t border-stone-200">
              <span class="text-stone-600 font-bold">應付金額</span>
              <span class="font-extrabold text-[#9e2a2b]">NT$ {{ Number(payTargetOrder.total_price).toLocaleString() }}</span>
            </div>
          </div>

          <div class="grid grid-cols-2 gap-3 pt-2">
            <button
              @click="submitOrderPayment(false)"
              :disabled="isPayingOrder"
              class="py-2.5 border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold rounded-xs cursor-pointer disabled:opacity-50"
            >
              模擬付款失敗
            </button>
            <button
              @click="submitOrderPayment(true)"
              :disabled="isPayingOrder"
              class="py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xs cursor-pointer disabled:opacity-50"
            >
              {{ isPayingOrder ? '處理中...' : '模擬付款成功' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
