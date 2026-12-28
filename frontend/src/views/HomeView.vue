<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useCartStore } from '../stores/cartStore'
import { useAuthStore } from '../stores/authStore'
import BookDetailModal from '../components/BookDetailModal.vue'
import {
  Search, ShoppingCart, BookOpen, User, X, SlidersHorizontal, LogOut, ShieldCheck, Menu, ClipboardList
} from 'lucide-vue-next'

const emit = defineEmits(['open-cart', 'open-books', 'open-admin', 'open-member'])
const cartStore = useCartStore()
const authStore = useAuthStore()

const showMemberMenu = ref(false)
const memberMenuRef = ref(null)

const handleOutsideClick = (e) => {
  if (showMemberMenu.value && memberMenuRef.value && !memberMenuRef.value.contains(e.target)) {
    showMemberMenu.value = false
  }
}

const handleLogout = () => {
  showMemberMenu.value = false
  authStore.logout()
  cartStore.clearLocalCart()
  cartStore.showToast('已登出帳號')
}

onMounted(() => {
  cartStore.fetchBooksAndCategories()
  document.addEventListener('click', handleOutsideClick)
})

onUnmounted(() => {
  document.removeEventListener('click', handleOutsideClick)
})

const selectedCategory = ref('全站書籍')
const searchQuery = ref('')
const priceMax = ref('')

const toggleExpand = (cat) => {
  cat.expanded = !cat.expanded
}

// 精選推薦書籍 (對應 SRS BBS-N-201 / SRMS，優先顯示依評分與銷量排序的推薦清單)
const dailyPicks = computed(() =>
  cartStore.recommendedBooks.length > 0
    ? cartStore.recommendedBooks
    : cartStore.books.filter((b) => b.status === 0 && b.quantity > 0).slice(0, 4)
)

const getStatusBadge = (book) => {
  if (book.status === 1 || book.quantity <= 0) return { text: '缺貨中', cls: 'bg-rose-600 text-white' }
  if (book.status === 2) return { text: '預購中', cls: 'bg-amber-600 text-white' }
  if (book.status === 3) return { text: '已絕版', cls: 'bg-stone-500 text-white' }
  return { text: '上架中', cls: 'bg-emerald-700 text-white' }
}

const isFiltering = computed(() => {
  return selectedCategory.value !== '全站書籍' || searchQuery.value.trim() !== '' || priceMax.value !== ''
})

const filteredBooks = computed(() => {
  return cartStore.books.filter((book) => {
    const matchCat =
      selectedCategory.value === '全站書籍' ||
      book.categoryNames?.includes(selectedCategory.value) ||
      book.parentCategory === selectedCategory.value ||
      book.subCategory === selectedCategory.value

    const q = searchQuery.value.trim().toLowerCase()
    const matchQuery =
      !q ||
      book.title.toLowerCase().includes(q) ||
      book.author.toLowerCase().includes(q) ||
      book.isbn.includes(q) ||
      book.publisher.toLowerCase().includes(q)

    const maxP = Number(priceMax.value)
    const matchPrice = !priceMax.value || isNaN(maxP) || book.price <= maxP

    return matchCat && matchQuery && matchPrice
  })
})

const newArrivalBooks = computed(() => cartStore.books.slice(0, 10))
const activeBook = ref(null)

const resetFilters = () => {
  selectedCategory.value = '全站書籍'
  searchQuery.value = ''
  priceMax.value = ''
}
</script>

<template>
  <div class="flex-1 flex flex-col">
    <!-- 主導覽與搜尋列 -->
    <header class="bg-white border-b-2 border-emerald-700 sticky top-0 z-30 shadow-xs">
      <div class="max-w-[1220px] mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div @click="resetFilters" class="flex items-center gap-2.5 cursor-pointer shrink-0">
          <div class="w-10 h-10 rounded bg-emerald-700 text-white flex items-center justify-center">
            <BookOpen class="w-6 h-6" />
          </div>
          <div>
            <div class="text-2xl font-extrabold tracking-tight text-emerald-800 leading-none">Bookoala</div>
            <div class="text-[11px] text-stone-500 mt-0.5">實體書籍線上展售平台</div>
          </div>
        </div>

        <div class="flex-1 max-w-2xl flex items-center gap-2">
          <div class="flex-1 flex items-center border-2 border-emerald-700 rounded overflow-hidden bg-white">
            <input
              v-model="searchQuery"
              type="text"
              placeholder="輸入書名、ISBN、作者或出版社關鍵字..."
              class="w-full px-3.5 py-2 text-sm outline-none"
            />
            <button
              v-if="searchQuery"
              @click="searchQuery = ''"
              class="px-2 text-stone-400 hover:text-stone-600 cursor-pointer"
            >
              <X class="w-4 h-4" />
            </button>
            <div class="bg-emerald-700 text-white px-4 py-2 flex items-center gap-1 text-sm font-medium shrink-0">
              <Search class="w-4 h-4" />
              <span>搜尋</span>
            </div>
          </div>

          <div class="hidden md:flex items-center gap-1.5 bg-stone-100 border border-stone-300 rounded px-2.5 py-1.5 text-xs">
            <SlidersHorizontal class="w-3.5 h-3.5 text-stone-500" />
            <span class="text-stone-600 whitespace-nowrap">預算上限 $</span>
            <input
              v-model="priceMax"
              type="number"
              min="0"
              placeholder="不限"
              class="w-16 bg-white border border-stone-300 rounded px-1.5 py-0.5 text-xs outline-none"
            />
          </div>
        </div>

        <div class="flex items-center gap-3 shrink-0">
          <div v-if="authStore.isMemberLoggedIn" class="flex items-center gap-1.5 px-3 py-2 text-sm text-emerald-800 font-medium border border-emerald-200 rounded bg-emerald-50">
            <User class="w-4 h-4" />
            <span>{{ authStore.user.name || authStore.user.email }}</span>
          </div>
          <div v-else-if="authStore.isStaffLoggedIn" class="flex items-center gap-2">
            <div class="flex items-center gap-1.5 px-3 py-2 text-sm text-amber-800 font-medium border border-amber-300 rounded bg-amber-50">
              <User class="w-4 h-4" />
              <span>店員：{{ authStore.staff.name }}</span>
            </div>
            <button
              @click="handleLogout"
              title="登出"
              class="p-2 text-stone-500 hover:text-rose-600 border border-stone-300 rounded bg-stone-50 hover:bg-white transition cursor-pointer"
            >
              <LogOut class="w-4 h-4" />
            </button>
          </div>
          <button
            v-else
            @click="authStore.openAuthModal('member-login')"
            class="flex items-center gap-1.5 px-3 py-2 text-sm text-stone-700 hover:text-emerald-700 border border-stone-300 rounded bg-stone-50 hover:bg-white transition cursor-pointer"
          >
            <User class="w-4 h-4" />
            <span>登入 / 註冊</span>
          </button>

          <button
            v-if="authStore.isStaffLoggedIn"
            @click="emit('open-admin')"
            class="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-sm rounded shadow-xs transition cursor-pointer"
          >
            <ShieldCheck class="w-4 h-4" />
            <span>店員後台</span>
          </button>

          <button
            v-else
            @click="emit('open-cart')"
            class="flex items-center gap-2 px-4 py-2 bg-amber-500 hover:bg-amber-600 text-stone-950 font-bold text-sm rounded shadow-xs transition cursor-pointer"
          >
            <ShoppingCart class="w-4 h-4" />
            <span>購物車</span>
            <span class="bg-stone-900 text-white text-xs px-1.5 py-0.5 rounded-full">
              {{ cartStore.totalCount }}
            </span>
          </button>

          <div v-if="authStore.isMemberLoggedIn" ref="memberMenuRef" class="relative">
            <button
              @click="showMemberMenu = !showMemberMenu"
              title="會員選單"
              class="p-2 bg-white text-stone-900 border border-stone-300 rounded hover:bg-stone-100 transition cursor-pointer flex items-center justify-center"
            >
              <Menu class="w-5 h-5" />
            </button>

            <div
              v-if="showMemberMenu"
              class="absolute right-0 mt-1.5 w-44 bg-white border border-stone-200 rounded-sm shadow-lg py-1 z-50 text-sm"
            >
              <button
                @click="showMemberMenu = false; emit('open-member', 'profile')"
                class="w-full px-3.5 py-2 text-left text-stone-700 hover:bg-emerald-50 hover:text-emerald-800 flex items-center gap-2 cursor-pointer"
              >
                <User class="w-4 h-4" />
                <span>個人資料</span>
              </button>
              <button
                @click="showMemberMenu = false; emit('open-member', 'orders')"
                class="w-full px-3.5 py-2 text-left text-stone-700 hover:bg-emerald-50 hover:text-emerald-800 flex items-center gap-2 cursor-pointer"
              >
                <ClipboardList class="w-4 h-4" />
                <span>我的訂單</span>
              </button>
              <div class="border-t border-stone-100 my-1"></div>
              <button
                @click="handleLogout"
                class="w-full px-3.5 py-2 text-left text-rose-600 hover:bg-rose-50 flex items-center gap-2 cursor-pointer"
              >
                <LogOut class="w-4 h-4" />
                <span>登出</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>

    <!-- 主體雙欄容器 -->
    <div class="flex-1 max-w-[1220px] w-full mx-auto px-4 py-5 flex flex-col md:flex-row gap-5 items-start">
      <!-- 左側：從 Supabase 動態載入的樹狀分類導覽 -->
      <aside class="w-full md:w-[220px] shrink-0 bg-white border border-stone-300 shadow-2xs">
        <div
            @click="emit('open-books', '全站書籍')"
            class="bg-[#333333] text-white px-3.5 py-2.5 text-sm font-bold flex items-center justify-between cursor-pointer hover:bg-stone-700"
            >
            <span>全站書籍分類</span>
            <span class="text-[11px] font-normal text-emerald-300 underline">看全部 ▸</span>
        </div>

        <div v-if="cartStore.isLoading" class="p-4 text-xs text-stone-400 text-center">
          分類載入中...
        </div>

        <ul v-else class="divide-y divide-stone-200 text-sm">
          <li v-for="cat in cartStore.categories" :key="cat.category_id">
            <div
              :class="[
                'flex items-center justify-between px-3.5 py-2.5 cursor-pointer transition',
                selectedCategory === cat.name ? 'bg-emerald-50 text-emerald-800 font-bold' : 'hover:bg-stone-50 text-stone-700'
              ]"
            >
              <span @click="selectedCategory = cat.name" class="flex-1">
                {{ cat.name }}
              </span>
              <button
                v-if="cat.children && cat.children.length > 0"
                @click.stop="toggleExpand(cat)"
                class="w-5 h-5 flex items-center justify-center text-stone-500 hover:text-stone-900 font-bold cursor-pointer"
              >
                {{ cat.expanded ? '−' : '+' }}
              </button>
            </div>

            <ul v-if="cat.expanded && cat.children && cat.children.length > 0" class="bg-[#faf9f5] border-t border-stone-200 py-1.5 px-3 space-y-1">
              <li v-for="sub in cat.children" :key="sub.category_id">
                <div
                  :class="[
                    'flex items-center justify-between py-1 px-2 text-xs rounded cursor-pointer transition',
                    selectedCategory === sub.name
                      ? 'bg-emerald-700 text-white font-semibold'
                      : 'text-stone-700 hover:text-emerald-700 hover:bg-stone-200/50'
                  ]"
                >
                  <span @click="selectedCategory = sub.name" class="flex-1">
                    {{ sub.name }}
                  </span>
                  <button
                    v-if="sub.children && sub.children.length > 0"
                    @click.stop="toggleExpand(sub)"
                    class="w-4 h-4 flex items-center justify-center font-bold cursor-pointer opacity-75 hover:opacity-100"
                  >
                    {{ sub.expanded ? '−' : '+' }}
                  </button>
                </div>

                <!-- 第三層分類 -->
                <ul v-if="sub.expanded && sub.children && sub.children.length > 0" class="mt-1 ml-3 pl-2 border-l border-stone-300 space-y-0.5">
                  <li
                    v-for="leaf in sub.children"
                    :key="leaf.category_id"
                    @click="selectedCategory = leaf.name"
                    :class="[
                      'py-1 px-2 text-[11px] rounded cursor-pointer transition',
                      selectedCategory === leaf.name
                        ? 'bg-emerald-700 text-white font-semibold'
                        : 'text-stone-600 hover:text-emerald-700 hover:bg-stone-200/50'
                    ]"
                  >
                    {{ leaf.name }}
                  </li>
                </ul>
              </li>
            </ul>
          </li>
        </ul>
      </aside>

      <!-- 右側：主展示區 -->
      <main class="flex-1 min-w-0 w-full space-y-6">
        <!-- 篩選結果列表 -->
        <section v-if="isFiltering" class="bg-white border border-stone-300 p-5">
          <div class="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b-2 border-stone-800">
            <div class="flex items-center gap-2">
              <h2 class="text-base font-bold text-stone-900">分類 / 搜尋結果：{{ selectedCategory }}</h2>
              <span class="text-xs text-stone-500">（共 {{ filteredBooks.length }} 筆符合）</span>
            </div>
            <button @click="resetFilters" class="text-xs text-emerald-700 hover:underline cursor-pointer">
              清除篩選條件
            </button>
          </div>

          <div v-if="filteredBooks.length > 0" class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
            <div v-for="book in filteredBooks" :key="book.book_id" class="flex flex-col justify-between group">
              <div>
                <span :class="['inline-block text-[11px] font-bold px-2 py-0.5 mb-1.5', getStatusBadge(book).cls]">
                  {{ getStatusBadge(book).text }}
                </span>
                <div
                  @click="activeBook = book"
                  :class="[
                    'aspect-square w-full border border-stone-200 rounded-xs flex flex-col justify-between cursor-pointer group-hover:shadow-md transition overflow-hidden',
                    book.coverUrl ? 'bg-white p-2' : `bg-gradient-to-br p-3 text-white ${book.coverColor}`
                  ]"
                >
                  <img
                    v-if="book.coverUrl"
                    :src="book.coverUrl"
                    :alt="book.title"
                    class="w-full h-full object-contain"
                  />
                  <template v-else>
                    <span class="text-[10px] font-mono opacity-75">{{ book.isbn }}</span>
                    <div class="font-bold text-sm leading-snug line-clamp-3">{{ book.title }}</div>
                    <span class="text-[11px] opacity-90">{{ book.author }}</span>
                  </template>
                </div>
                <h3
                  @click="activeBook = book"
                  class="mt-2 text-xs font-medium text-stone-800 hover:text-emerald-700 line-clamp-2 cursor-pointer leading-snug"
                >
                  {{ book.title }}
                </h3>
                <div class="text-[11px] text-stone-500 mt-0.5">{{ book.publisher }}</div>
              </div>

              <div class="mt-2 pt-2 border-t border-stone-100 flex items-center justify-between">
                <span class="text-sm font-extrabold text-rose-600">${{ book.price }}</span>
                <button
                  @click="cartStore.addToCart(book)"
                  :disabled="book.quantity <= 0 || book.status === 1"
                  :class="[
                    'text-xs px-2.5 py-1 rounded font-medium transition',
                    book.quantity > 0 && book.status !== 1
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer'
                      : 'bg-stone-200 text-stone-400 cursor-not-allowed'
                  ]"
                >
                  {{ book.quantity > 0 && book.status !== 1 ? '加入購物車' : '缺貨中' }}
                </button>
              </div>
            </div>
          </div>

          <div v-else class="py-12 text-center text-sm text-stone-500">
            查無符合條件的書籍，請嘗試其他書名、ISBN 或放寬預算限制。
          </div>
        </section>

        <!-- 預設首頁書單區塊 -->
        <template v-else>
          <!-- 區塊 1：精選推薦書單 (純推薦展示，無加入購物車按鈕) -->
          <section v-if="dailyPicks.length > 0" class="bg-white border border-stone-300 p-5">
            <div class="flex items-center justify-between pb-2.5 mb-4 border-b-2 border-emerald-700">
              <h2 class="text-base font-bold text-stone-900">精選推薦書單</h2>
              <span class="text-xs text-stone-500">熱門現貨推薦</span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div
                v-for="book in dailyPicks"
                :key="book.book_id"
                @click="activeBook = book"
                class="flex gap-3 p-3 bg-[#faf9f5] border border-stone-200 rounded-xs hover:border-emerald-600 transition cursor-pointer"
              >
                <div
                  :class="[
                    'w-24 h-24 shrink-0 border border-stone-200 rounded-xs flex items-center justify-center overflow-hidden',
                    book.coverUrl ? 'bg-white p-1.5' : `bg-gradient-to-br p-2 text-white text-[11px] font-bold ${book.coverColor}`
                  ]"
                >
                  <img v-if="book.coverUrl" :src="book.coverUrl" :alt="book.title" class="w-full h-full object-contain" />
                  <span v-else class="line-clamp-3 leading-tight">{{ book.title }}</span>
                </div>
                <div class="flex-1 min-w-0 flex flex-col justify-between">
                  <div>
                    <span class="text-[10px] text-emerald-700 font-semibold">{{ book.subCategory }}</span>
                    <h3 class="text-xs font-bold text-stone-900 hover:text-emerald-700 line-clamp-2 mt-0.5 leading-snug">
                      {{ book.title }}
                    </h3>
                    <div class="text-[11px] text-stone-500 truncate mt-0.5">{{ book.author }}</div>
                  </div>
                  <div class="pt-2">
                    <span class="text-sm font-extrabold text-rose-600">${{ book.price }}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- 區塊 2：全站書籍總覽 / 新書上架 (SRS BBS-N-201) -->
          <section class="bg-white border border-stone-300 p-5">
            <div class="flex items-center justify-between pb-2.5 mb-4 border-b-2 border-stone-800">
                <h2 class="text-base font-bold text-stone-900">新書上架與館藏書單</h2>
                <button
                    @click="emit('open-books', '全站書籍')"
                    class="text-xs font-bold text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer"
                >
                    查看全部 {{ cartStore.books.length }} 本書籍 ▸
                </button>
            </div>

            <div v-if="cartStore.isLoading" class="py-10 text-center text-sm text-stone-400">
              正在從 Supabase 讀取書籍資料...
            </div>

            <div v-else-if="newArrivalBooks.length === 0" class="py-10 text-center text-sm text-stone-500">
              目前資料庫中尚無書籍資料。
            </div>

            <div v-else class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              <div v-for="book in newArrivalBooks" :key="book.book_id" class="flex flex-col justify-between group">
                <div>
                  <span :class="['inline-block text-[11px] font-bold px-2 py-0.5 mb-1.5', getStatusBadge(book).cls]">
                    {{ getStatusBadge(book).text }}
                  </span>
                  <div
                    @click="activeBook = book"
                    :class="[
                      'aspect-square w-full border border-stone-200 rounded-xs flex flex-col justify-between cursor-pointer group-hover:shadow-md transition overflow-hidden',
                      book.coverUrl ? 'bg-white p-2' : `bg-gradient-to-br p-3 text-white ${book.coverColor}`
                    ]"
                  >
                    <img
                      v-if="book.coverUrl"
                      :src="book.coverUrl"
                      :alt="book.title"
                      class="w-full h-full object-contain"
                    />
                    <template v-else>
                      <span class="text-[10px] font-mono opacity-75">ISBN {{ book.isbn.slice(-4) }}</span>
                      <div class="font-bold text-xs leading-snug line-clamp-3">{{ book.title }}</div>
                      <span class="text-[10px] opacity-85">{{ book.publisher }}</span>
                    </template>
                  </div>
                  <h3
                    @click="activeBook = book"
                    class="mt-2 text-xs text-stone-800 hover:text-emerald-700 line-clamp-2 cursor-pointer leading-snug"
                  >
                    {{ book.title }}
                  </h3>
                </div>

                <div class="mt-2 flex items-center justify-between">
                  <span class="text-sm font-extrabold text-rose-600">${{ book.price }}</span>
                  <button
                    @click="cartStore.addToCart(book)"
                    :disabled="book.quantity <= 0 || book.status === 1"
                    :class="[
                      'text-[11px] px-2 py-1 border rounded transition',
                      book.quantity > 0 && book.status !== 1
                        ? 'bg-stone-100 hover:bg-emerald-700 hover:text-white text-stone-700 border-stone-300 cursor-pointer'
                        : 'bg-stone-100 text-stone-400 border-stone-200 cursor-not-allowed'
                    ]"
                  >
                    {{ book.quantity > 0 && book.status !== 1 ? '+ 購物車' : '缺貨' }}
                  </button>
                </div>
              </div>
            </div>
          </section>
        </template>
      </main>
    </div>

    <!-- 書籍詳細資訊彈窗 -->
    <BookDetailModal
      :book="activeBook"
      @close="activeBook = null"
      @add-to-cart="cartStore.addToCart"
    />
  </div>
</template>