<script setup>
import { ref } from 'vue'
import { useCartStore } from './stores/cartStore'
import HomeView from './views/HomeView.vue'
import BooksView from './views/BooksView.vue'
import CartView from './views/CartView.vue'
import { Check } from 'lucide-vue-next'

const cartStore = useCartStore()
const currentView = ref('home') // 'home' | 'books' | 'cart'
const initialBooksCategory = ref('全站書籍')

const openBooksPage = (category = '全站書籍') => {
  initialBooksCategory.value = category
  currentView.value = 'books'
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <div class="min-h-screen bg-[#f5f5f0] text-stone-800 flex flex-col">
    <!-- 首頁 -->
    <HomeView
      v-if="currentView === 'home'"
      @open-cart="currentView = 'cart'"
      @open-books="openBooksPage"
    />

    <!-- 全部書籍與分頁總覽頁 -->
    <BooksView
      v-else-if="currentView === 'books'"
      :initial-category="initialBooksCategory"
      @go-home="currentView = 'home'"
      @open-cart="currentView = 'cart'"
    />

    <!-- 購物車頁 -->
    <CartView
      v-else
      @go-home="currentView = 'home'"
    />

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