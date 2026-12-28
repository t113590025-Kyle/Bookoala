<script setup>
import { ref, watch } from 'vue'
import { useCartStore } from '../stores/cartStore'
import { useAuthStore } from '../stores/authStore'
import { apiRequest } from '../api/client'
import {
  BookOpen, Trash2, ArrowLeft, CreditCard, Truck, Check, Plus, Minus, User, ShieldCheck, XCircle
} from 'lucide-vue-next'

const emit = defineEmits(['go-home', 'open-orders'])
const cartStore = useCartStore()
const authStore = useAuthStore()

// 結帳步驟：1 (購物車) | 2 (選擇配送與付款資訊) | 3 (完成訂單)
const checkoutStep = ref(1)
const isSubmitting = ref(false)

// 對應 SRS Order 資料表欄位 (payment_method: 0 線上支付, 1 貨到付款)
const orderForm = ref({
  receiverName: authStore.user?.name || '',
  phone: authStore.user?.phone_no || '',
  address: authStore.user?.address || '',
  payment_method: 0
})

watch(
  () => authStore.user,
  (u) => {
    if (u) {
      if (!orderForm.value.receiverName) orderForm.value.receiverName = u.name || ''
      if (!orderForm.value.phone) orderForm.value.phone = u.phone_no || ''
      if (!orderForm.value.address) orderForm.value.address = u.address || ''
    }
  },
  { immediate: true }
)

const createdOrderId = ref('')
const createdOrderTotal = ref(0)
const createdPaymentMethod = ref(0)
const createdPaymentStatus = ref(0)
const showPaymentGateway = ref(false)
const isProcessingPayment = ref(false)

const submitOrder = async () => {
  if (!orderForm.value.receiverName.trim() || !orderForm.value.address.trim()) {
    cartStore.showToast('請完整填寫收件人姓名與配送地址')
    return
  }
  isSubmitting.value = true
  try {
    const order = await cartStore.checkout(orderForm.value)
    createdOrderId.value = String(order.order_id)
    createdOrderTotal.value = Number(order.total_price)
    createdPaymentMethod.value = order.payment_method
    createdPaymentStatus.value = order.payment_status

    if (order.payment_method === 0) {
      showPaymentGateway.value = true
    } else {
      checkoutStep.value = 3
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  } catch (err) {
    cartStore.showToast(err.message || '建立訂單失敗，請稍後再試')
  } finally {
    isSubmitting.value = false
  }
}

const simulatePay = async (success) => {
  isProcessingPayment.value = true
  try {
    const res = await apiRequest(`/orders/${createdOrderId.value}/pay`, {
      method: 'POST',
      body: JSON.stringify({ success })
    })
    createdPaymentStatus.value = res.order.payment_status
    showPaymentGateway.value = false
    checkoutStep.value = 3
    cartStore.showToast(success ? '線上付款成功！' : '模擬付款失敗，您可在訂單中重新付款')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  } catch (err) {
    cartStore.showToast(err.message || '付款處理失敗')
  } finally {
    isProcessingPayment.value = false
  }
}
</script>

<template>
  <div class="flex-1 flex flex-col">
    <!-- 購物車專屬頂部列 + 三步驟進度條 -->
    <header class="bg-white border-b border-stone-200">
      <div class="max-w-[1140px] mx-auto px-4 h-20 flex items-center justify-between gap-4">
        <div @click="emit('go-home')" class="flex items-center gap-2.5 cursor-pointer">
          <div class="w-9 h-9 rounded bg-emerald-700 text-white flex items-center justify-center">
            <BookOpen class="w-5 h-5" />
          </div>
          <div>
            <div class="text-xl font-extrabold tracking-tight text-emerald-800 leading-none">Bookoala</div>
            <div class="text-[11px] text-stone-400 mt-0.5">bookoala.ntut.edu.tw</div>
          </div>
        </div>

        <!-- 三步驟進度指示器 -->
        <div class="flex items-center text-xs sm:text-sm">
          <div class="flex flex-col items-center">
            <div :class="['w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mb-1', checkoutStep >= 1 ? 'bg-stone-800 text-white' : 'bg-stone-300 text-white']">
              1
            </div>
            <span :class="checkoutStep >= 1 ? 'text-stone-900 font-bold' : 'text-stone-400'">購物車</span>
          </div>

          <div :class="['w-12 sm:w-24 h-[1px] mx-2 -mt-4', checkoutStep >= 2 ? 'bg-stone-800' : 'bg-stone-300']"></div>

          <div class="flex flex-col items-center">
            <div :class="['w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mb-1', checkoutStep >= 2 ? 'bg-stone-800 text-white' : 'bg-stone-300 text-white']">
              2
            </div>
            <span :class="checkoutStep >= 2 ? 'text-stone-900 font-bold' : 'text-stone-400'">選擇配送與付款資訊</span>
          </div>

          <div :class="['w-12 sm:w-24 h-[1px] mx-2 -mt-4', checkoutStep >= 3 ? 'bg-stone-800' : 'bg-stone-300']"></div>

          <div class="flex flex-col items-center">
            <div :class="['w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold mb-1', checkoutStep >= 3 ? 'bg-emerald-700 text-white' : 'bg-stone-300 text-white']">
              3
            </div>
            <span :class="checkoutStep >= 3 ? 'text-emerald-800 font-bold' : 'text-stone-400'">完成訂單</span>
          </div>
        </div>
      </div>
    </header>

    <!-- 購物車主內容容器 -->
    <main class="flex-1 max-w-[1140px] w-full mx-auto px-4 py-8 space-y-6">
      <!-- ==================== 步驟 1：購物車明細表 ==================== -->
      <template v-if="checkoutStep === 1">
        <section class="bg-white border border-stone-200 shadow-2xs">
          <!-- 深灰表頭列 -->
          <div class="bg-[#3b3b3b] text-white text-sm font-medium grid grid-cols-12 px-6 py-3">
            <div class="col-span-6">一般訂單</div>
            <div class="col-span-2 text-center">單價</div>
            <div class="col-span-2 text-center">數量</div>
            <div class="col-span-1 text-center">總計</div>
            <div class="col-span-1"></div>
          </div>

          <!-- 未登入提示 (BBS-B-802) -->
          <div v-if="!authStore.isMemberLoggedIn" class="py-20 text-center space-y-4">
            <p class="text-stone-600 text-sm">請先登入會員帳號，即可查看並同步您的購物車</p>
            <div class="flex items-center justify-center gap-3">
              <button
                @click="authStore.openAuthModal('member-login', () => cartStore.fetchCart())"
                class="inline-flex items-center gap-1.5 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded cursor-pointer"
              >
                <User class="w-4 h-4" />
                <span>立即登入 / 註冊</span>
              </button>
              <button
                @click="emit('go-home')"
                class="inline-flex items-center gap-1.5 px-5 py-2.5 border border-stone-300 bg-white hover:bg-stone-50 text-stone-700 text-sm font-medium rounded cursor-pointer"
              >
                <ArrowLeft class="w-4 h-4" />
                <span>返回書店逛逛</span>
              </button>
            </div>
          </div>

          <!-- 空購物車 -->
          <div v-else-if="cartStore.items.length === 0" class="py-20 text-center space-y-4">
            <p class="text-stone-500 text-sm">您的購物車目前沒有任何書籍</p>
            <button
              @click="emit('go-home')"
              class="inline-flex items-center gap-1.5 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded cursor-pointer"
            >
              <ArrowLeft class="w-4 h-4" />
              <span>返回書店逛逛</span>
            </button>
          </div>

          <!-- 商品清單 (對應 Cart_item) -->
          <div v-else class="divide-y divide-stone-200">
            <div
              v-for="item in cartStore.items"
              :key="item.book_id"
              class="grid grid-cols-1 md:grid-cols-12 items-center px-6 py-5 gap-4"
            >
              <div class="md:col-span-6 flex items-center gap-4">
                <!-- 正方形白底書封縮圖 (有 coverUrl 就顯示資料庫圖片) -->
                <div
                  :class="[
                    'w-20 h-20 shrink-0 border border-stone-200 rounded-xs flex items-center justify-center overflow-hidden',
                    item.coverUrl ? 'bg-white p-1.5' : `bg-gradient-to-br p-2 text-white text-[10px] font-bold ${item.coverColor}`
                  ]"
                >
                  <img
                    v-if="item.coverUrl"
                    :src="item.coverUrl"
                    :alt="item.title"
                    class="w-full h-full object-contain"
                  />
                  <span v-else class="line-clamp-3 leading-tight">{{ item.title }}</span>
                </div>

                <div class="space-y-1.5">
                  <h3 class="text-sm font-bold text-stone-900 leading-snug">{{ item.title }}</h3>
                  <div class="text-xs text-stone-500">
                    作者：{{ item.author }} ｜ 出版社：{{ item.publisher }}
                  </div>
                  <div class="flex flex-wrap items-center gap-2 pt-0.5">
                    <span class="text-[11px] px-1.5 py-0.5 border border-amber-500 text-amber-700 bg-amber-50">
                      ISBN {{ item.isbn }}
                    </span>
                    <span class="text-[11px] text-emerald-700">
                      現有庫存 {{ item.quantity }} 本
                    </span>
                  </div>
                </div>
              </div>

              <div class="md:col-span-2 text-center text-sm font-bold text-stone-800">
                <span class="md:hidden text-xs text-stone-400 mr-1">單價：</span>
                ${{ item.price.toLocaleString() }}
              </div>

              <div class="md:col-span-2 flex justify-center">
                <div class="inline-flex items-center border border-stone-300 bg-white">
                  <button
                    @click="cartStore.updateQty(item, -1)"
                    class="w-8 h-8 flex items-center justify-center text-stone-500 hover:bg-stone-100 cursor-pointer"
                  >
                    <Minus class="w-3.5 h-3.5" />
                  </button>
                  <span class="w-10 text-center text-sm font-medium text-stone-800 border-x border-stone-300 leading-8">
                    {{ item.buyQty }}
                  </span>
                  <button
                    @click="cartStore.updateQty(item, 1)"
                    class="w-8 h-8 flex items-center justify-center text-stone-500 hover:bg-stone-100 cursor-pointer"
                  >
                    <Plus class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div class="md:col-span-1 text-center text-sm font-extrabold text-[#9e2a2b]">
                <span class="md:hidden text-xs text-stone-400 mr-1">小計：</span>
                ${{ (item.price * item.buyQty).toLocaleString() }}
              </div>

              <div class="md:col-span-1 flex md:justify-end">
                <button
                  @click="cartStore.removeFromCart(item.book_id)"
                  class="inline-flex items-center gap-1 text-xs text-stone-400 hover:text-rose-600 transition cursor-pointer"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                  <span>刪除商品</span>
                </button>
              </div>
            </div>

            <!-- 商品小計列 -->
            <div class="px-6 py-4 bg-[#fafafa] flex justify-end items-baseline gap-6">
              <span class="text-sm text-stone-600">商品小計（共 {{ cartStore.totalCount }} 件）</span>
              <span class="text-xl font-extrabold text-[#9e2a2b]">${{ cartStore.subtotalPrice.toLocaleString() }}</span>
            </div>
          </div>
        </section>

        <!-- 底部總金額結算列 (無運費，直接對齊 Order.total_price) -->
        <section v-if="cartStore.items.length > 0" class="bg-white border border-stone-200 shadow-2xs px-6 py-5 flex flex-col md:flex-row items-center justify-between gap-4">
          <div class="flex flex-wrap items-center gap-3 text-sm text-stone-600">
            <button @click="emit('go-home')" class="text-stone-500 hover:text-stone-900 underline mr-3 cursor-pointer">
              ← 繼續選購書籍
            </button>
            <span>共 <strong class="text-stone-900">{{ cartStore.totalCount }}</strong> 本書籍</span>
          </div>

          <div class="flex items-center gap-6 w-full md:w-auto justify-end">
            <div class="flex items-baseline gap-2">
              <span class="text-sm text-stone-700">商品總金額</span>
              <span class="text-2xl font-extrabold text-[#9e2a2b]">${{ cartStore.finalTotalPrice.toLocaleString() }}</span>
            </div>

            <button
              @click="checkoutStep = 2"
              class="px-10 py-3 bg-[#8b2626] hover:bg-[#731e1e] text-white text-sm font-bold rounded-xs shadow-xs transition cursor-pointer"
            >
              結帳
            </button>
          </div>
        </section>
      </template>

      <!-- ==================== 步驟 2：選擇配送與付款資訊 ==================== -->
      <template v-else-if="checkoutStep === 2">
        <section class="bg-white border border-stone-200 shadow-2xs">
          <div class="bg-[#3b3b3b] text-white text-sm font-medium px-6 py-3">
            填寫配送與付款資訊（對應資料表：Order）
          </div>

          <div class="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div class="space-y-4">
              <h3 class="text-sm font-bold text-stone-900 border-b border-stone-200 pb-2">收件人資訊</h3>
              <div>
                <label class="block text-xs text-stone-600 mb-1">收件人姓名 *</label>
                <input v-model="orderForm.receiverName" type="text" class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700" />
              </div>
              <div>
                <label class="block text-xs text-stone-600 mb-1">聯絡手機 *</label>
                <input v-model="orderForm.phone" type="text" class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700" />
              </div>
              <div>
                <label class="block text-xs text-stone-600 mb-1">配送地址 (User.address) *</label>
                <input v-model="orderForm.address" type="text" class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700" />
              </div>
            </div>

            <div class="space-y-4">
              <h3 class="text-sm font-bold text-stone-900 border-b border-stone-200 pb-2">選擇付款方式</h3>
              <div class="space-y-2.5">
                <label
                  :class="['flex items-center gap-3 p-3.5 border rounded-xs cursor-pointer transition', orderForm.payment_method === 0 ? 'border-emerald-700 bg-emerald-50/50' : 'border-stone-300']"
                >
                  <input type="radio" :value="0" v-model="orderForm.payment_method" />
                  <CreditCard class="w-4 h-4 text-emerald-700" />
                  <div>
                    <div class="text-sm font-bold text-stone-900">線上支付（信用卡 / 轉帳）</div>
                    <div class="text-xs text-stone-500">Order.payment_method = 0</div>
                  </div>
                </label>

                <label
                  :class="['flex items-center gap-3 p-3.5 border rounded-xs cursor-pointer transition', orderForm.payment_method === 1 ? 'border-emerald-700 bg-emerald-50/50' : 'border-stone-300']"
                >
                  <input type="radio" :value="1" v-model="orderForm.payment_method" />
                  <Truck class="w-4 h-4 text-emerald-700" />
                  <div>
                    <div class="text-sm font-bold text-stone-900">貨到付款</div>
                    <div class="text-xs text-stone-500">Order.payment_method = 1</div>
                  </div>
                </label>
              </div>

              <div class="bg-stone-50 border border-stone-200 p-4 text-xs space-y-1.5 text-stone-600">
                <div class="flex justify-between">
                  <span>購買書籍總數：</span>
                  <span class="font-bold">{{ cartStore.totalCount }} 本</span>
                </div>
                <div class="flex justify-between">
                  <span>書籍小計：</span>
                  <span>${{ cartStore.subtotalPrice.toLocaleString() }}</span>
                </div>
                <div class="flex justify-between text-sm font-extrabold text-[#9e2a2b] pt-2 border-t border-stone-200">
                  <span>訂單應付總金額 (Order.total_price)：</span>
                  <span>${{ cartStore.finalTotalPrice.toLocaleString() }}</span>
                </div>
              </div>
            </div>
          </div>

          <div class="px-6 py-4 bg-stone-50 border-t border-stone-200 flex items-center justify-between">
            <button @click="checkoutStep = 1" class="px-5 py-2.5 border border-stone-300 bg-white text-sm text-stone-700 hover:bg-stone-100 rounded-xs cursor-pointer">
              ← 返回修改購物車
            </button>
            <button
              @click="submitOrder"
              :disabled="isSubmitting"
              class="px-8 py-2.5 bg-[#8b2626] hover:bg-[#731e1e] disabled:opacity-50 text-white text-sm font-bold rounded-xs cursor-pointer"
            >
              {{ isSubmitting ? '訂單建立中...' : '確認送出訂單' }}
            </button>
          </div>
        </section>
      </template>

      <!-- ==================== 步驟 3：完成訂單 ==================== -->
      <template v-else>
        <section class="bg-white border border-stone-200 shadow-2xs p-10 text-center space-y-4">
          <div
            :class="[
              'w-14 h-14 rounded-full flex items-center justify-center mx-auto',
              createdPaymentStatus === 2 ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'
            ]"
          >
            <XCircle v-if="createdPaymentStatus === 2" class="w-8 h-8" />
            <Check v-else class="w-8 h-8" />
          </div>
          <h2 class="text-2xl font-extrabold text-stone-900">
            {{ createdPaymentStatus === 2 ? '訂單已建立，但線上付款失敗' : '訂單已成功建立！' }}
          </h2>
          <p class="text-sm text-stone-600">
            訂單編號：<span class="font-mono font-bold text-emerald-800">#{{ createdOrderId }}</span>
            ｜ 付款狀態：
            <span
              :class="[
                'font-bold',
                createdPaymentStatus === 1 ? 'text-emerald-700' : createdPaymentStatus === 2 ? 'text-rose-600' : 'text-amber-700'
              ]"
            >
              {{
                createdPaymentStatus === 1
                  ? '已付款（線上支付）'
                  : createdPaymentStatus === 2
                    ? '付款失敗（可重新付款）'
                    : '未付款（貨到付款）'
              }}
            </span>
            ｜ 訂單狀態：<span class="font-bold text-amber-700">待出貨</span>
          </p>
          <p class="text-xs text-stone-500 max-w-md mx-auto leading-relaxed">
            系統已自動完成庫存數量扣減，並快照記錄各書籍成交單價（Order_item.unit_price）。待訂單狀態更新為「已取貨」後，即可撰寫星等與書評。
          </p>
          <div class="pt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              v-if="createdPaymentMethod === 0 && createdPaymentStatus !== 1"
              @click="showPaymentGateway = true"
              class="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-stone-950 text-sm font-bold rounded-xs cursor-pointer"
            >
              重新前往線上付款
            </button>
            <button @click="emit('open-orders')" class="px-6 py-2.5 bg-stone-800 hover:bg-stone-900 text-white text-sm font-bold rounded-xs cursor-pointer">
              查看我的訂單
            </button>
            <button @click="emit('go-home')" class="px-6 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold rounded-xs cursor-pointer">
              返回書城首頁
            </button>
          </div>
        </section>
      </template>
    </main>

    <!-- 模擬第三方線上金流閘道彈窗 (FMS) -->
    <div v-if="showPaymentGateway" class="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
      <div class="bg-white w-full max-w-md rounded-sm shadow-2xl border border-stone-200 overflow-hidden">
        <div class="bg-stone-900 text-white px-5 py-3.5 flex items-center justify-between">
          <div class="flex items-center gap-2 text-sm font-bold">
            <ShieldCheck class="w-4 h-4 text-emerald-400" />
            <span>模擬第三方金流閘道 (FMS)</span>
          </div>
          <span class="text-[11px] text-amber-300 font-mono">SSL 模擬測試頁</span>
        </div>

        <div class="p-6 space-y-4 text-xs">
          <div class="bg-stone-50 border border-stone-200 p-4 rounded-xs space-y-1.5">
            <div class="flex justify-between">
              <span class="text-stone-500">特約商店</span>
              <span class="font-bold text-stone-800">Bookoala 線上書店</span>
            </div>
            <div class="flex justify-between">
              <span class="text-stone-500">訂單編號</span>
              <span class="font-mono font-bold text-stone-900">#{{ createdOrderId }}</span>
            </div>
            <div class="flex justify-between text-sm pt-1.5 border-t border-stone-200">
              <span class="text-stone-600 font-bold">應付金額</span>
              <span class="font-extrabold text-[#9e2a2b]">NT$ {{ createdOrderTotal.toLocaleString() }}</span>
            </div>
          </div>

          <div class="border border-stone-200 rounded-xs p-3 space-y-1 bg-white">
            <div class="text-stone-500">模擬測試信用卡</div>
            <div class="font-mono font-bold text-sm text-stone-800">4242 •••• •••• 4242</div>
            <div class="text-[11px] text-stone-400">效期 12/28 ｜ 安全碼 888</div>
          </div>

          <div class="grid grid-cols-2 gap-3 pt-2">
            <button
              @click="simulatePay(false)"
              :disabled="isProcessingPayment"
              class="py-2.5 border border-rose-300 text-rose-700 hover:bg-rose-50 font-bold rounded-xs cursor-pointer disabled:opacity-50"
            >
              模擬付款失敗
            </button>
            <button
              @click="simulatePay(true)"
              :disabled="isProcessingPayment"
              class="py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold rounded-xs cursor-pointer disabled:opacity-50"
            >
              {{ isProcessingPayment ? '處理中...' : '模擬付款成功' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>