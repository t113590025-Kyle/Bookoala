<script setup>
import { ref } from 'vue'
import { useCartStore } from './stores/cartStore'
import { CheckCircle2 } from 'lucide-vue-next'
import HomeView from './views/HomeView.vue'
import CartView from './views/CartView.vue'

const cartStore = useCartStore()
const currentPage = ref('home') // 'home' | 'cart'

const switchPage = (page) => {
  currentPage.value = page
  window.scrollTo({ top: 0, behavior: 'smooth' })
}
</script>

<template>
  <div class="min-h-screen bg-[#f5f5f3] text-stone-800 flex flex-col font-sans">
    <!-- 全局 Toast 提示 -->
    <div v-if="cartStore.toastMessage" class="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-stone-900 text-white px-4 py-3 rounded shadow-lg text-sm">
      <CheckCircle2 class="w-4 h-4 text-emerald-400" />
      <span>{{ cartStore.toastMessage }}</span>
    </div>

    <CartView v-if="currentPage === 'cart'" @go-home="switchPage('home')" />
    <HomeView v-else @open-cart="switchPage('cart')" />

    <footer class="bg-white border-t border-stone-300 py-5 text-center text-xs text-stone-500 mt-8">
      Bookoala 線上書店系統 (BBS 1.0.0) &copy; 2026 National Taipei University of Technology CSIE
    </footer>
  </div>
</template>