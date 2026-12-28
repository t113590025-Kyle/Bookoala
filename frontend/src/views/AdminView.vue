<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useAuthStore } from '../stores/authStore'
import { useCartStore } from '../stores/cartStore'
import { apiRequest } from '../api/client'
import {
  BookOpen, ArrowLeft, Package, ClipboardList, Plus, Trash2, Check, LogOut, RefreshCw, Users, BarChart3, AlertTriangle
} from 'lucide-vue-next'

const emit = defineEmits(['go-home'])
const authStore = useAuthStore()
const cartStore = useCartStore()

const activeTab = ref('orders') // 'orders' | 'books'
const isLoading = ref(false)

// ==================== OLMS 訂單管理 ====================
const orders = ref([])
const orderStatusFilter = ref('all')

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

const actionTypeMap = {
  0: '確認訂單',
  1: '包裝中',
  2: '已出貨',
  3: '處理退款',
  4: '取消訂單'
}

const editingOrder = ref(null)
const orderUpdateForm = ref({
  status: 0,
  payment_status: 0,
  action_type: 0,
  note: ''
})

const filteredOrders = computed(() => {
  if (orderStatusFilter.value === 'all') return orders.value
  return orders.value.filter((o) => o.status === Number(orderStatusFilter.value))
})

const fetchOrders = async () => {
  isLoading.value = true
  try {
    const data = await apiRequest('/orders')
    orders.value = data.items || []
  } catch (err) {
    cartStore.showToast(err.message || '載入訂單失敗')
  } finally {
    isLoading.value = false
  }
}

const openOrderEdit = (order) => {
  editingOrder.value = order
  orderUpdateForm.value = {
    status: order.status,
    payment_status: order.payment_status,
    action_type: order.status === 3 ? 4 : order.status,
    note: ''
  }
}

const saveOrderStatus = async () => {
  if (!editingOrder.value) return
  try {
    await apiRequest(`/orders/${editingOrder.value.order_id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(orderUpdateForm.value)
    })
    cartStore.showToast(`訂單 #${editingOrder.value.order_id} 狀態已更新`)
    editingOrder.value = null
    await Promise.all([fetchOrders(), cartStore.fetchBooksAndCategories()])
  } catch (err) {
    cartStore.showToast(err.message || '更新訂單狀態失敗')
  }
}

// ==================== BMS 書籍與庫存管理 ====================
const bookSearch = ref('')
const selectedBookIds = ref([])
const batchStatus = ref(0)
const showBookModal = ref(false)
const editingBookId = ref(null)
const metaOptions = ref({ publishers: [], authors: [], categories: [] })

const bookForm = ref({
  title: '',
  isbn: '',
  publisher_id: '',
  price: 0,
  quantity: 0,
  status: 0,
  cover_image: '',
  description: '',
  author_ids: [],
  category_ids: []
})

const filteredAdminBooks = computed(() => {
  const q = bookSearch.value.trim().toLowerCase()
  if (!q) return cartStore.books
  return cartStore.books.filter(
    (b) =>
      b.title.toLowerCase().includes(q) ||
      b.isbn.includes(q) ||
      b.author.toLowerCase().includes(q)
  )
})

const fetchMetaOptions = async () => {
  try {
    metaOptions.value = await apiRequest('/books/meta/options')
  } catch (err) {
    console.error('載入選項失敗:', err)
  }
}

const openCreateBook = async () => {
  if (metaOptions.value.publishers.length === 0) {
    await fetchMetaOptions()
  }
  editingBookId.value = null
  bookForm.value = {
    title: '',
    isbn: '',
    publisher_id: metaOptions.value.publishers[0]?.publisher_id || '',
    price: 350,
    quantity: 10,
    status: 0,
    cover_image: '',
    description: '',
    author_ids: [],
    category_ids: []
  }
  showBookModal.value = true
}

const openEditBook = async (book) => {
  if (metaOptions.value.publishers.length === 0) {
    await fetchMetaOptions()
  }
  editingBookId.value = book.book_id
  bookForm.value = {
    title: book.title,
    isbn: book.isbn,
    publisher_id: book.publisher_id,
    price: book.price,
    quantity: book.quantity,
    status: book.status,
    cover_image: book.coverUrl || '',
    description: book.description || '',
    author_ids: [...(book.author_ids || [])],
    category_ids: [...(book.category_ids || [])]
  }
  showBookModal.value = true
}

const saveBook = async () => {
  try {
    const payload = {
      title: bookForm.value.title,
      isbn: bookForm.value.isbn,
      publisher_id: Number(bookForm.value.publisher_id),
      price: Number(bookForm.value.price),
      quantity: Number(bookForm.value.quantity),
      status: Number(bookForm.value.status),
      cover_image: bookForm.value.cover_image || undefined,
      description: bookForm.value.description || undefined,
      author_ids: bookForm.value.author_ids.map(Number),
      category_ids: bookForm.value.category_ids.map(Number)
    }

    if (editingBookId.value) {
      await apiRequest(`/books/${editingBookId.value}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      })
      cartStore.showToast('書籍資料已更新')
    } else {
      await apiRequest('/books', {
        method: 'POST',
        body: JSON.stringify(payload)
      })
      cartStore.showToast('新書籍已建立')
    }
    showBookModal.value = false
    await cartStore.fetchBooksAndCategories()
  } catch (err) {
    cartStore.showToast(err.message || '儲存書籍失敗')
  }
}

const showBatchStatusModal = ref(false)

const openBatchStatusModal = () => {
  if (selectedBookIds.value.length === 0) {
    cartStore.showToast('請先勾選要批次調整的書籍')
    return
  }
  showBatchStatusModal.value = true
}

const applyBatchStatus = async () => {
  if (selectedBookIds.value.length === 0) {
    cartStore.showToast('請先勾選要批次調整的書籍')
    return
  }
  try {
    const res = await apiRequest('/books/batch-status', {
      method: 'PATCH',
      body: JSON.stringify({
        book_ids: selectedBookIds.value,
        status: Number(batchStatus.value)
      })
    })
    cartStore.showToast(`已批次更新 ${res.updated_count} 本書籍狀態`)
    selectedBookIds.value = []
    showBatchStatusModal.value = false
    await cartStore.fetchBooksAndCategories()
  } catch (err) {
    cartStore.showToast(err.message || '批次更新失敗')
  }
}

const softDeleteBook = async (book) => {
  if (!confirm(`確定要下架（軟刪除）《${book.title}》嗎？`)) return
  try {
    await apiRequest(`/books/${book.book_id}`, { method: 'DELETE' })
    cartStore.showToast(`已下架《${book.title}》`)
    await cartStore.fetchBooksAndCategories()
  } catch (err) {
    cartStore.showToast(err.message || '下架失敗')
  }
}

// ==================== MMS 會員管理 ====================
const members = ref([])
const memberSearch = ref('')
const memberStatusFilter = ref('all')
const isLoadingMembers = ref(false)

const memberStatusMap = {
  0: { text: '停用 / 黑名單', cls: 'bg-rose-100 text-rose-800' },
  1: { text: '正常', cls: 'bg-emerald-100 text-emerald-800' },
  2: { text: '未驗證', cls: 'bg-amber-100 text-amber-800' },
  3: { text: '已刪除', cls: 'bg-stone-200 text-stone-700' }
}

const filteredMembers = computed(() => {
  const q = memberSearch.value.trim().toLowerCase()
  return members.value.filter((m) => {
    const matchStatus =
      memberStatusFilter.value === 'all' ||
      m.status === Number(memberStatusFilter.value)
    const matchQ =
      !q ||
      (m.name || '').toLowerCase().includes(q) ||
      (m.email || '').toLowerCase().includes(q) ||
      (m.phone_no || '').includes(q)
    return matchStatus && matchQ
  })
})

const fetchMembers = async () => {
  isLoadingMembers.value = true
  try {
    const data = await apiRequest('/members')
    members.value = data.items || []
  } catch (err) {
    cartStore.showToast(err.message || '載入會員列表失敗')
  } finally {
    isLoadingMembers.value = false
  }
}

const updateMemberStatus = async (member, newStatus) => {
  const statusNum = Number(newStatus)
  if (statusNum === member.status) return
  try {
    await apiRequest(`/members/${member.user_id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: statusNum })
    })
    member.status = statusNum
    cartStore.showToast(`會員 ${member.email} 狀態已更新為「${memberStatusMap[statusNum]?.text}」`)
  } catch (err) {
    cartStore.showToast(err.message || '更新會員狀態失敗')
  }
}

watch(activeTab, (tab) => {
  if (tab === 'members' && members.value.length === 0) {
    fetchMembers()
  }
  if (tab === 'finance') {
    fetchFinanceSummary()
  }
})

// ==================== BMS 安全庫存警戒線 (BBS-D-008) ====================
const LOW_STOCK_THRESHOLD = 5
const lowStockBooks = computed(() =>
  cartStore.books.filter((b) => b.quantity <= LOW_STOCK_THRESHOLD && b.status !== 3)
)

// ==================== FMS 財務營收報表 (BBS-F-011 / BBS-B-805) ====================
const financeSummary = ref({
  total_revenue: 0,
  paid_order_count: 0,
  top_books: []
})
const isLoadingFinance = ref(false)
const modalBackdropDown = ref(false)

const fetchFinanceSummary = async () => {
  isLoadingFinance.value = true
  try {
    financeSummary.value = await apiRequest('/finance/summary')
  } catch (err) {
    cartStore.showToast(err.message || '載入財務報表失敗')
  } finally {
    isLoadingFinance.value = false
  }
}

const maxTopBookRevenue = computed(() => {
  const list = financeSummary.value.top_books || []
  return Math.max(1, ...list.map((b) => Number(b.revenue || 0)))
})

const handleLogout = () => {
  authStore.logout()
  emit('go-home')
}

onMounted(async () => {
  await Promise.all([fetchOrders(), cartStore.fetchBooksAndCategories()])
})
</script>

<template>
  <div class="flex-1 flex flex-col bg-[#f5f5f0]">
    <!-- 頂部列 -->
    <header class="bg-stone-900 text-white border-b border-stone-700">
      <div class="max-w-[1220px] mx-auto px-4 h-16 flex items-center justify-between gap-4">
        <div class="flex items-center gap-3">
          <div class="w-9 h-9 rounded bg-amber-500 text-stone-950 flex items-center justify-center">
            <BookOpen class="w-5 h-5" />
          </div>
          <div>
            <div class="text-base font-extrabold tracking-tight leading-none">Bookoala 店員後台管理系統</div>
            <div class="text-[11px] text-stone-400 mt-1">
              登入店員：{{ authStore.staff?.name }} ({{ authStore.staff?.email }})
            </div>
          </div>
        </div>

        <div class="flex items-center gap-3">
          <button
            @click="emit('go-home')"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-stone-800 hover:bg-stone-700 border border-stone-600 rounded cursor-pointer"
          >
            <ArrowLeft class="w-3.5 h-3.5" />
            <span>返回前台書店</span>
          </button>
          <button
            @click="handleLogout"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-rose-700 hover:bg-rose-800 rounded cursor-pointer"
          >
            <LogOut class="w-3.5 h-3.5" />
            <span>登出</span>
          </button>
        </div>
      </div>
    </header>

    <!-- 子系統切換 Tabs -->
    <div class="bg-white border-b border-stone-200">
      <div class="max-w-[1220px] mx-auto px-4 flex gap-6 text-sm font-bold">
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
          <span>訂單與出貨管理 (OLMS)</span>
        </button>
        <button
          @click="activeTab = 'books'"
          :class="[
            'py-3.5 border-b-2 flex items-center gap-2 cursor-pointer transition',
            activeTab === 'books'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          ]"
        >
          <Package class="w-4 h-4" />
          <span>書籍與庫存管理 (BMS)</span>
        </button>
        <button
          @click="activeTab = 'members'"
          :class="[
            'py-3.5 border-b-2 flex items-center gap-2 cursor-pointer transition',
            activeTab === 'members'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          ]"
        >
          <Users class="w-4 h-4" />
          <span>會員狀態管理 (MMS)</span>
        </button>
        <button
          @click="activeTab = 'finance'"
          :class="[
            'py-3.5 border-b-2 flex items-center gap-2 cursor-pointer transition',
            activeTab === 'finance'
              ? 'border-emerald-700 text-emerald-800'
              : 'border-transparent text-stone-500 hover:text-stone-800'
          ]"
        >
          <BarChart3 class="w-4 h-4" />
          <span>財務營收報表 (FMS)</span>
        </button>
      </div>
    </div>

    <main class="flex-1 max-w-[1220px] w-full mx-auto px-4 py-6 space-y-5">
      <!-- ==================== OLMS 訂單管理 ==================== -->
      <section v-if="activeTab === 'orders'" class="space-y-4">
        <div class="bg-white border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2 text-xs">
            <span class="font-bold text-stone-700">狀態篩選：</span>
            <select v-model="orderStatusFilter" class="border border-stone-300 rounded px-2.5 py-1.5 outline-none">
              <option value="all">全部訂單 ({{ orders.length }})</option>
              <option value="0">待出貨 (0)</option>
              <option value="1">待取貨 (1)</option>
              <option value="2">已取貨 (2)</option>
              <option value="3">已取消 (3)</option>
            </select>
          </div>
          <button
            @click="fetchOrders"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-stone-300 rounded hover:bg-stone-50 cursor-pointer"
          >
            <RefreshCw class="w-3.5 h-3.5" />
            <span>重新整理</span>
          </button>
        </div>

        <div v-if="isLoading" class="bg-white border border-stone-200 p-10 text-center text-sm text-stone-400">
          訂單載入中...
        </div>

        <div v-else-if="filteredOrders.length === 0" class="bg-white border border-stone-200 p-10 text-center text-sm text-stone-500">
          目前沒有符合條件的訂單
        </div>

        <div v-else class="space-y-3">
          <div
            v-for="order in filteredOrders"
            :key="order.order_id"
            class="bg-white border border-stone-200 p-5 space-y-3"
          >
            <div class="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3">
              <div class="flex flex-wrap items-center gap-3 text-sm">
                <span class="font-mono font-bold text-stone-900">訂單 #{{ order.order_id }}</span>
                <span :class="['text-xs font-bold px-2 py-0.5 border rounded-xs', orderStatusMap[order.status]?.cls]">
                  {{ orderStatusMap[order.status]?.text }}
                </span>
                <span class="text-xs px-2 py-0.5 bg-stone-100 text-stone-700 rounded-xs">
                  {{ order.payment_method === 0 ? '線上支付' : '貨到付款' }}・{{ paymentStatusMap[order.payment_status] }}
                </span>
              </div>
              <div class="flex items-center gap-3">
                <span class="text-base font-extrabold text-[#9e2a2b]">${{ Number(order.total_price).toLocaleString() }}</span>
                <button
                  @click="openOrderEdit(order)"
                  class="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded-xs cursor-pointer"
                >
                  更新狀態
                </button>
              </div>
            </div>

            <div class="text-xs text-stone-600 flex flex-wrap gap-x-6 gap-y-1">
              <span>會員：<strong>{{ order.member_name || '未填寫' }}</strong> ({{ order.member_email }})</span>
              <span>電話：{{ order.member_phone || '—' }}</span>
              <span>地址：{{ order.member_address || '—' }}</span>
            </div>

            <div class="bg-stone-50 border border-stone-200 rounded-xs p-3 space-y-1 text-xs">
              <div v-for="item in order.items" :key="item.order_item_id" class="flex justify-between">
                <span class="text-stone-800">《{{ item.title }}》 (ISBN: {{ item.isbn }}) × {{ item.quantity }}</span>
                <span class="font-mono text-stone-700">${{ (item.unit_price * item.quantity).toLocaleString() }}</span>
              </div>
            </div>

            <div v-if="order.staff_logs?.length" class="text-[11px] text-stone-500 flex flex-wrap gap-3">
              <span v-for="log in order.staff_logs" :key="log.staff_id" class="bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-xs">
                店員 {{ log.staff_name }}：{{ actionTypeMap[log.action_type] }}
                <template v-if="log.note">（{{ log.note }}）</template>
              </span>
            </div>
          </div>
        </div>
      </section>

      <!-- ==================== BMS 書籍與庫存管理 ==================== -->
      <section v-else-if="activeTab === 'books'" class="space-y-4">
        <!-- 低庫存安全警戒線提醒 (BBS-D-008) -->
        <div
          v-if="lowStockBooks.length > 0"
          class="bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-800 flex flex-wrap items-center justify-between gap-2"
        >
          <div class="flex items-center gap-2">
            <AlertTriangle class="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              <strong>安全庫存警戒提醒 (BBS-D-008)：</strong>
              共有 <strong>{{ lowStockBooks.length }}</strong> 本書籍庫存低於等於 {{ LOW_STOCK_THRESHOLD }} 本（{{ lowStockBooks.slice(0, 3).map((b) => b.title).join('、') }}{{ lowStockBooks.length > 3 ? '…' : '' }}）
            </span>
          </div>
        </div>
        <div class="bg-white border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <input
              v-model="bookSearch"
              type="text"
              placeholder="搜尋書名、ISBN、作者..."
              class="border border-stone-300 rounded px-3 py-1.5 text-xs w-64 outline-none focus:border-emerald-700"
            />
            <button
              @click="openBatchStatusModal"
              class="px-3 py-1.5 bg-stone-800 hover:bg-stone-700 text-white text-xs font-bold rounded cursor-pointer"
            >
              批次更新狀態 ({{ selectedBookIds.length }})
            </button>
          </div>

          <button
            @click="openCreateBook"
            class="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold rounded cursor-pointer"
          >
            <Plus class="w-4 h-4" />
            <span>新增書籍</span>
          </button>
        </div>

        <div class="bg-white border border-stone-200 overflow-x-auto">
          <table class="w-full text-xs text-left">
            <thead class="bg-stone-100 text-stone-700 border-b border-stone-200">
              <tr>
                <th class="p-3 w-10">選取</th>
                <th class="p-3">書名 / ISBN</th>
                <th class="p-3">出版社</th>
                <th class="p-3 text-right">定價</th>
                <th class="p-3 text-right">庫存</th>
                <th class="p-3 text-center">狀態</th>
                <th class="p-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-stone-200">
              <tr v-for="book in filteredAdminBooks" :key="book.book_id" class="hover:bg-stone-50">
                <td class="p-3">
                  <input type="checkbox" :value="book.book_id" v-model="selectedBookIds" />
                </td>
                <td class="p-3">
                  <div class="font-bold text-stone-900">{{ book.title }}</div>
                  <div class="text-[11px] text-stone-500 font-mono">{{ book.isbn }}</div>
                </td>
                <td class="p-3 text-stone-600">{{ book.publisher }}</td>
                <td class="p-3 text-right font-bold">${{ book.price }}</td>
                <td class="p-3 text-right font-mono">
                  <span :class="book.quantity <= LOW_STOCK_THRESHOLD && book.status !== 3 ? 'text-rose-600 font-bold' : ''">
                    {{ book.quantity }}
                  </span>
                  <span
                    v-if="book.quantity <= LOW_STOCK_THRESHOLD && book.status !== 3"
                    class="ml-1 text-[10px] px-1 py-0.5 bg-rose-100 text-rose-700 rounded-xs"
                  >
                    偏低
                  </span>
                </td>
                <td class="p-3 text-center">
                  <span
                    :class="[
                      'px-2 py-0.5 rounded-xs font-bold',
                      book.status === 0
                        ? 'bg-emerald-100 text-emerald-800'
                        : book.status === 1
                          ? 'bg-rose-100 text-rose-800'
                          : book.status === 2
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-stone-200 text-stone-700'
                    ]"
                  >
                    {{ book.status === 0 ? '上架中' : book.status === 1 ? '缺貨中' : book.status === 2 ? '預購中' : '已絕版' }}
                  </span>
                </td>
                <td class="p-3 text-right space-x-2 whitespace-nowrap">
                  <button
                    @click="openEditBook(book)"
                    class="px-2.5 py-1 border border-stone-300 rounded hover:bg-stone-100 cursor-pointer"
                  >
                    編輯
                  </button>
                  <button
                    @click="softDeleteBook(book)"
                    class="px-2.5 py-1 border border-rose-200 text-rose-600 rounded hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 class="w-3.5 h-3.5 inline" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- ==================== MMS 會員狀態管理 ==================== -->
      <section v-else-if="activeTab === 'members'" class="space-y-4">
        <div class="bg-white border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap items-center gap-2 text-xs">
            <input
              v-model="memberSearch"
              type="text"
              placeholder="搜尋姓名、Email、手機..."
              class="border border-stone-300 rounded px-3 py-1.5 w-60 outline-none focus:border-emerald-700"
            />
            <select v-model="memberStatusFilter" class="border border-stone-300 rounded px-2.5 py-1.5 outline-none">
              <option value="all">全部狀態 ({{ members.length }})</option>
              <option value="1">正常 (1)</option>
              <option value="0">停用 / 黑名單 (0)</option>
              <option value="2">未驗證 (2)</option>
              <option value="3">已刪除 (3)</option>
            </select>
          </div>
          <button
            @click="fetchMembers"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-stone-300 rounded hover:bg-stone-50 cursor-pointer"
          >
            <RefreshCw class="w-3.5 h-3.5" />
            <span>重新整理</span>
          </button>
        </div>

        <div v-if="isLoadingMembers" class="bg-white border border-stone-200 p-10 text-center text-sm text-stone-400">
          會員資料載入中...
        </div>

        <div v-else class="bg-white border border-stone-200 overflow-x-auto">
          <table class="w-full text-xs text-left">
            <thead class="bg-stone-100 text-stone-700 border-b border-stone-200">
              <tr>
                <th class="p-3">編號</th>
                <th class="p-3">姓名 / Email</th>
                <th class="p-3">聯絡手機</th>
                <th class="p-3">地址</th>
                <th class="p-3 text-center">目前狀態</th>
                <th class="p-3 text-right">調整狀態 (users.status)</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-stone-200">
              <tr v-for="m in filteredMembers" :key="m.user_id" class="hover:bg-stone-50">
                <td class="p-3 font-mono text-stone-500">#{{ m.user_id }}</td>
                <td class="p-3">
                  <div class="font-bold text-stone-900">{{ m.name || '未填寫' }}</div>
                  <div class="text-[11px] text-stone-500">{{ m.email }}</div>
                </td>
                <td class="p-3 text-stone-600">{{ m.phone_no || '—' }}</td>
                <td class="p-3 text-stone-600 max-w-xs truncate">{{ m.address || '—' }}</td>
                <td class="p-3 text-center">
                  <span :class="['px-2 py-0.5 rounded-xs font-bold', memberStatusMap[m.status]?.cls]">
                    {{ memberStatusMap[m.status]?.text }}
                  </span>
                </td>
                <td class="p-3 text-right">
                  <select
                    :value="m.status"
                    @change="updateMemberStatus(m, $event.target.value)"
                    class="border border-stone-300 rounded px-2 py-1 text-xs bg-white outline-none focus:border-emerald-700 cursor-pointer"
                  >
                    <option :value="1">1 - 正常</option>
                    <option :value="0">0 - 停用 / 黑名單</option>
                    <option :value="2">2 - 未驗證</option>
                    <option :value="3">3 - 已刪除帳號</option>
                  </select>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <!-- ==================== FMS 財務營收報表 ==================== -->
      <section v-else class="space-y-5">
        <div class="bg-white border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
          <div class="text-xs text-stone-600">
            統計口徑（<span class="font-mono font-bold text-stone-800">BBS-B-805</span>）：僅計入「已付款（<code class="bg-stone-100 px-1">payment_status = 1</code>）」且「未取消（<code class="bg-stone-100 px-1">status != 3</code>）」之訂單。
          </div>
          <button
            @click="fetchFinanceSummary"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs border border-stone-300 rounded hover:bg-stone-50 cursor-pointer"
          >
            <RefreshCw class="w-3.5 h-3.5" />
            <span>重新整理報表</span>
          </button>
        </div>

        <div v-if="isLoadingFinance" class="bg-white border border-stone-200 p-10 text-center text-sm text-stone-400">
          財務報表計算中...
        </div>

        <template v-else>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div class="bg-white border border-stone-200 p-5 space-y-1">
              <div class="text-xs text-stone-500">全站有效總營業額</div>
              <div class="text-2xl font-extrabold text-[#9e2a2b]">
                NT$ {{ Number(financeSummary.total_revenue).toLocaleString() }}
              </div>
            </div>
            <div class="bg-white border border-stone-200 p-5 space-y-1">
              <div class="text-xs text-stone-500">已付款有效訂單數</div>
              <div class="text-2xl font-extrabold text-emerald-800">
                {{ financeSummary.paid_order_count }} 筆
              </div>
            </div>
            <div class="bg-white border border-stone-200 p-5 space-y-1">
              <div class="text-xs text-stone-500">平均客單價</div>
              <div class="text-2xl font-extrabold text-stone-800">
                NT$ {{
                  financeSummary.paid_order_count > 0
                    ? Math.round(financeSummary.total_revenue / financeSummary.paid_order_count).toLocaleString()
                    : 0
                }}
              </div>
            </div>
          </div>

          <div class="bg-white border border-stone-200 overflow-x-auto">
            <div class="bg-[#3b3b3b] text-white text-xs font-bold px-4 py-3">
              熱銷書籍銷售排行 Top 10 (BBS-F-011)
            </div>
            <div v-if="!financeSummary.top_books?.length" class="p-10 text-center text-xs text-stone-400">
              尚無已付款之銷售紀錄
            </div>
            <table v-else class="w-full text-xs text-left">
              <thead class="bg-stone-100 text-stone-700 border-b border-stone-200">
                <tr>
                  <th class="p-3 w-14 text-center">名次</th>
                  <th class="p-3">書名 / ISBN</th>
                  <th class="p-3 text-right">銷售冊數</th>
                  <th class="p-3 text-right">銷售金額</th>
                  <th class="p-3 w-48">營收佔比圖</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-stone-200">
                <tr v-for="(item, idx) in financeSummary.top_books" :key="item.book_id" class="hover:bg-stone-50">
                  <td class="p-3 text-center font-bold text-stone-700">#{{ idx + 1 }}</td>
                  <td class="p-3">
                    <div class="font-bold text-stone-900">{{ item.title }}</div>
                    <div class="text-[11px] text-stone-500 font-mono">{{ item.isbn }}</div>
                  </td>
                  <td class="p-3 text-right font-mono">{{ item.sold_quantity }} 本</td>
                  <td class="p-3 text-right font-bold text-[#9e2a2b]">${{ Number(item.revenue).toLocaleString() }}</td>
                  <td class="p-3">
                    <div class="w-full bg-stone-200 h-2 rounded-full overflow-hidden">
                      <div
                        class="bg-emerald-700 h-full rounded-full"
                        :style="{ width: `${Math.round((Number(item.revenue) / maxTopBookRevenue) * 100)}%` }"
                      ></div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </section>
    </main>

    <!-- 訂單狀態更新 Modal -->
    <div
      v-if="editingOrder"
      class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      @mousedown="modalBackdropDown = $event.target === $event.currentTarget"
      @mouseup="if (modalBackdropDown && $event.target === $event.currentTarget) editingOrder = null; modalBackdropDown = false"
    >
      <div class="bg-white w-full max-w-md rounded-sm shadow-xl border border-stone-200 p-5 space-y-4">
        <h3 class="text-base font-bold text-stone-900">更新訂單 #{{ editingOrder.order_id }}</h3>
        <div class="space-y-3 text-xs">
          <div>
            <label class="block text-stone-600 mb-1">訂單狀態 (orders.status)</label>
            <select v-model="orderUpdateForm.status" class="w-full border border-stone-300 rounded px-3 py-2">
              <option :value="0">0 - 待出貨</option>
              <option :value="1">1 - 待取貨</option>
              <option :value="2">2 - 已取貨</option>
              <option :value="3">3 - 已取消（將自動回補庫存）</option>
            </select>
          </div>
          <div>
            <label class="block text-stone-600 mb-1">付款狀態 (orders.payment_status)</label>
            <select v-model="orderUpdateForm.payment_status" class="w-full border border-stone-300 rounded px-3 py-2">
              <option :value="0">0 - 未付款</option>
              <option :value="1">1 - 已付款</option>
              <option :value="2">2 - 付款失敗</option>
              <option :value="3">3 - 已退款</option>
            </select>
          </div>
          <div>
            <label class="block text-stone-600 mb-1">操作紀錄類型 (staff_order.action_type)</label>
            <select v-model="orderUpdateForm.action_type" class="w-full border border-stone-300 rounded px-3 py-2">
              <option :value="0">0 - 確認訂單</option>
              <option :value="1">1 - 包裝中</option>
              <option :value="2">2 - 已出貨</option>
              <option :value="3">3 - 處理退款</option>
              <option :value="4">4 - 取消訂單</option>
            </select>
          </div>
          <div>
            <label class="block text-stone-600 mb-1">備註 (staff_order.note)</label>
            <input v-model="orderUpdateForm.note" type="text" placeholder="選填操作備註" class="w-full border border-stone-300 rounded px-3 py-2" />
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button @click="editingOrder = null" class="px-4 py-2 text-xs border border-stone-300 rounded cursor-pointer">取消</button>
          <button @click="saveOrderStatus" class="px-4 py-2 text-xs bg-emerald-700 text-white font-bold rounded flex items-center gap-1 cursor-pointer">
            <Check class="w-3.5 h-3.5" />
            <span>儲存變更</span>
          </button>
        </div>
      </div>
    </div>

    <!-- 新增/編輯書籍 Modal -->
    <div
      v-if="showBookModal"
      class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      @mousedown="modalBackdropDown = $event.target === $event.currentTarget"
      @mouseup="if (modalBackdropDown && $event.target === $event.currentTarget) showBookModal = false; modalBackdropDown = false"
    >
      <div class="bg-white w-full max-w-lg rounded-sm shadow-xl border border-stone-200 p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <h3 class="text-base font-bold text-stone-900">{{ editingBookId ? '編輯書籍資料' : '新增書籍' }}</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div class="sm:col-span-2">
            <label class="block text-stone-600 mb-1">書名 *</label>
            <input v-model="bookForm.title" type="text" class="w-full border border-stone-300 rounded px-3 py-2" />
          </div>
          <div>
            <label class="block text-stone-600 mb-1">ISBN *</label>
            <input v-model="bookForm.isbn" type="text" class="w-full border border-stone-300 rounded px-3 py-2" />
          </div>
          <div>
            <label class="block text-stone-600 mb-1">出版社 *</label>
            <select v-model="bookForm.publisher_id" class="w-full border border-stone-300 rounded px-3 py-2">
              <option v-for="p in metaOptions.publishers" :key="p.publisher_id" :value="p.publisher_id">
                {{ p.publisher_name }}
              </option>
            </select>
          </div>
          <div>
            <label class="block text-stone-600 mb-1">定價 *</label>
            <input v-model="bookForm.price" type="number" min="0" class="w-full border border-stone-300 rounded px-3 py-2" />
          </div>
          <div>
            <label class="block text-stone-600 mb-1">庫存數量 *</label>
            <input v-model="bookForm.quantity" type="number" min="0" class="w-full border border-stone-300 rounded px-3 py-2" />
          </div>
          <div>
            <label class="block text-stone-600 mb-1">商品狀態</label>
            <select v-model="bookForm.status" class="w-full border border-stone-300 rounded px-3 py-2">
              <option :value="0">0 - 上架中</option>
              <option :value="1">1 - 缺貨中</option>
              <option :value="2">2 - 預購中</option>
              <option :value="3">3 - 已絕版</option>
            </select>
          </div>
          <div>
            <label class="block text-stone-600 mb-1">封面圖片網址</label>
            <input v-model="bookForm.cover_image" type="text" placeholder="https://..." class="w-full border border-stone-300 rounded px-3 py-2" />
          </div>
          <div class="sm:col-span-2">
            <label class="block text-stone-600 mb-1">作者（可複選）</label>
            <div class="border border-stone-300 rounded p-2 max-h-28 overflow-y-auto flex flex-wrap gap-2 bg-stone-50">
              <label
                v-for="a in metaOptions.authors"
                :key="a.author_id"
                class="inline-flex items-center gap-1 bg-white border border-stone-200 px-2 py-1 rounded-xs cursor-pointer"
              >
                <input type="checkbox" :value="String(a.author_id)" v-model="bookForm.author_ids" />
                <span>{{ a.name }}</span>
              </label>
            </div>
          </div>
          <div class="sm:col-span-2">
            <label class="block text-stone-600 mb-1">所屬分類（可複選，第一項為主分類）</label>
            <div class="border border-stone-300 rounded p-2 max-h-28 overflow-y-auto flex flex-wrap gap-2 bg-stone-50">
              <label
                v-for="c in metaOptions.categories"
                :key="c.category_id"
                class="inline-flex items-center gap-1 bg-white border border-stone-200 px-2 py-1 rounded-xs cursor-pointer"
              >
                <input type="checkbox" :value="String(c.category_id)" v-model="bookForm.category_ids" />
                <span>{{ c.category_name }}</span>
              </label>
            </div>
          </div>
          <div class="sm:col-span-2">
            <label class="block text-stone-600 mb-1">書籍簡介</label>
            <textarea v-model="bookForm.description" rows="3" class="w-full border border-stone-300 rounded px-3 py-2"></textarea>
          </div>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button @click="showBookModal = false" class="px-4 py-2 text-xs border border-stone-300 rounded cursor-pointer">取消</button>
          <button @click="saveBook" class="px-4 py-2 text-xs bg-emerald-700 text-white font-bold rounded cursor-pointer">儲存書籍</button>
        </div>
      </div>
    </div>

    <!-- 批次更新書籍狀態 Modal -->
    <div
      v-if="showBatchStatusModal"
      class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
      @mousedown="modalBackdropDown = $event.target === $event.currentTarget"
      @mouseup="if (modalBackdropDown && $event.target === $event.currentTarget) showBatchStatusModal = false; modalBackdropDown = false"
    >
      <div class="bg-white w-full max-w-sm rounded-sm shadow-xl border border-stone-200 p-5 space-y-4">
        <h3 class="text-base font-bold text-stone-900">批次更新書籍狀態 (BBS-F-009)</h3>
        <p class="text-xs text-stone-600">
          已選取 <strong class="text-emerald-800">{{ selectedBookIds.length }}</strong> 本書籍，請選擇要統一變更的狀態：
        </p>
        <div class="space-y-2 text-xs">
          <label class="flex items-center gap-2 p-2.5 border border-stone-200 rounded-xs cursor-pointer hover:bg-stone-50">
            <input type="radio" :value="0" v-model="batchStatus" />
            <span class="font-bold text-emerald-800">0 - 上架中</span>
          </label>
          <label class="flex items-center gap-2 p-2.5 border border-stone-200 rounded-xs cursor-pointer hover:bg-stone-50">
            <input type="radio" :value="1" v-model="batchStatus" />
            <span class="font-bold text-rose-700">1 - 缺貨中</span>
          </label>
          <label class="flex items-center gap-2 p-2.5 border border-stone-200 rounded-xs cursor-pointer hover:bg-stone-50">
            <input type="radio" :value="2" v-model="batchStatus" />
            <span class="font-bold text-amber-700">2 - 預購中</span>
          </label>
          <label class="flex items-center gap-2 p-2.5 border border-stone-200 rounded-xs cursor-pointer hover:bg-stone-50">
            <input type="radio" :value="3" v-model="batchStatus" />
            <span class="font-bold text-stone-700">3 - 已絕版</span>
          </label>
        </div>
        <div class="flex justify-end gap-2 pt-2">
          <button @click="showBatchStatusModal = false" class="px-4 py-2 text-xs border border-stone-300 rounded cursor-pointer">取消</button>
          <button @click="applyBatchStatus" class="px-4 py-2 text-xs bg-emerald-700 text-white font-bold rounded flex items-center gap-1 cursor-pointer">
            <Check class="w-3.5 h-3.5" />
            <span>確認套用</span>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
