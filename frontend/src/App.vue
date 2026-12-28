<script setup>
import { ref, onMounted } from 'vue'
import { useCartStore } from './stores/cartStore'
import { useAuthStore } from './stores/authStore'
import HomeView from './views/HomeView.vue'
import BooksView from './views/BooksView.vue'
import CartView from './views/CartView.vue'
import AdminView from './views/AdminView.vue'
import MemberView from './views/MemberView.vue'
import AuthModal from './components/AuthModal.vue'
import { Check } from 'lucide-vue-next'

const cartStore = useCartStore()
const authStore = useAuthStore()
const currentView = ref('home') // 'home' | 'books' | 'cart' | 'admin' | 'member'
const initialBooksCategory = ref('全站書籍')
const initialMemberTab = ref('profile')

const openBooksPage = (category = '全站書籍') => {
  initialBooksCategory.value = category
  currentView.value = 'books'
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const openMemberPage = (tab = 'profile') => {
  initialMemberTab.value = tab
  currentView.value = 'member'
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

onMounted(async () => {
  await authStore.initAuth()
  if (authStore.isMemberLoggedIn) {
    await cartStore.fetchCart()
  }
})
</script>

<template>
  <div class="min-h-screen bg-[#f5f5f0] text-stone-800 flex flex-col">
    <!-- 首頁 -->
    <HomeView
      v-if="currentView === 'home'"
      @open-cart="currentView = 'cart'"
      @open-books="openBooksPage"
      @open-admin="currentView = 'admin'"
      @open-member="openMemberPage"
    />

    <!-- 全部書籍與分頁總覽頁 -->
    <BooksView
      v-else-if="currentView === 'books'"
      :initial-category="initialBooksCategory"
      @go-home="currentView = 'home'"
      @open-cart="currentView = 'cart'"
      @open-admin="currentView = 'admin'"
      @open-member="openMemberPage"
    />

    <!-- 會員中心 (AMMS / OLMS / BRMS) -->
    <MemberView
      v-else-if="currentView === 'member'"
      :initial-tab="initialMemberTab"
      @go-home="currentView = 'home'"
      @open-cart="currentView = 'cart'"
    />

    <!-- 店員後台 (MMS / BMS / OLMS) -->
    <AdminView
      v-else-if="currentView === 'admin'"
      @go-home="currentView = 'home'"
    />

    <!-- 購物車頁 -->
    <CartView
      v-else
      @go-home="currentView = 'home'"
      @open-orders="openMemberPage('orders')"
    />

    <!-- 會員 / 店員登入註冊彈窗 -->
    <AuthModal @staff-logged-in="currentView = 'admin'" />

    <!-- 全局 Toast 通知 -->
    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-y-4 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="translate-y-4 opacity-0"
    >
      <div
        v-if="cartStore.toastMessage"
        class="fixed bottom-6 right-6 z-50 bg-stone-900 text-white px-4 py-3 rounded-lg shadow-xl text-sm flex items-center gap-2 border border-stone-700"
      >
        <Check class="w-4 h-4 text-emerald-400" />
        <span>{{ cartStore.toastMessage }}</span>
      </div>
    </Transition>

    <!-- 頁尾 -->
    <footer class="bg-stone-800 text-stone-400 text-xs py-6 mt-auto border-t border-stone-700">
      <div class="max-w-[1220px] mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2">
        <div>Bookoala 線上書店系統 (BBS 1.0.0) © 2026 National Taipei University of Technology CSIE</div>
        <div class="flex gap-4">
          <span>資料庫系統專題</span>
          <span>•</span>
          <span>支援線上支付 / 貨到付款</span>
        </div>
      </div>
    </footer>
  </div>
</template>
