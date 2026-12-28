<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useCartStore } from '../stores/cartStore'
import { useAuthStore } from '../stores/authStore'
import BookDetailModal from '../components/BookDetailModal.vue'
import {
  Search, ShoppingCart, BookOpen, User, X, SlidersHorizontal,
  ChevronLeft, ChevronRight, ArrowLeft, LogOut, ShieldCheck, Menu, ClipboardList
} from 'lucide-vue-next'

const props = defineProps({
  initialCategory: {
    type: String,
    default: '全站書籍'
  }
})

const emit = defineEmits(['go-home', 'open-cart', 'open-admin', 'open-member'])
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
  if (cartStore.books.length === 0) {
    cartStore.fetchBooksAndCategories()
  }
  document.addEventListener('click', handleOutsideClick)
})

onUnmounted(() => {
  document.removeEventListener('click', handleOutsideClick)
})

const selectedCategory = ref(props.initialCategory || '全站書籍')
const searchQuery = ref('')
const priceMax = ref('')
const sortBy = ref('newest') // 'newest' | 'price-asc' | 'price-desc'
const currentPage = ref(1)
const pageSize = ref(15) // 每頁 15 本 (5 欄 x 3 列)

const toggleExpand = (cat) => {
  cat.expanded = !cat.expanded
}

const getStatusBadge = (book) => {
  if (book.status === 1 || book.quantity <= 0) return { text: '缺貨中', cls: 'bg-rose-600 text-white' }
  if (book.status === 2) return { text: '預購中', cls: 'bg-amber-600 text-white' }
  if (book.status === 3) return { text: '已絕版', cls: 'bg-stone-500 text-white' }
  return { text: '上架中', cls: 'bg-emerald-700 text-white' }
}

// 篩選 + 排序後的全部書籍
const processedBooks = computed(() => {
  const filtered = cartStore.books.filter((book) => {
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

  if (sortBy.value === 'price-asc') {
    return [...filtered].sort((a, b) => a.price - b.price)
  }
  if (sortBy.value === 'price-desc') {
    return [...filtered].sort((a, b) => b.price - a.price)
  }
  return filtered
})

// 總頁數與當前頁面書籍切片
const totalPages = computed(() => Math.max(1, Math.ceil(processedBooks.value.length / pageSize.value)))

const paginatedBooks = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value
  return processedBooks.value.slice(start, start + pageSize.value)
})

// 只要篩選條件、排序或每頁筆數變動，自動回到第 1 頁
watch([selectedCategory, searchQuery, priceMax, sortBy, pageSize], () => {
  currentPage.value = 1
})

const goToPage = (page) => {
  if (page < 1 || page > totalPages.value) return
  currentPage.value = page
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

const resetFilters = () => {
  selectedCategory.value = '全站書籍'
  searchQuery.value = ''
  priceMax.value = ''
  sortBy.value = 'newest'
  currentPage.value = 1
}

const activeBook = ref(null)
</script>

<template>
  <div class="flex-1 flex flex-col">
    <!-- 主導覽與搜尋列 -->
    <header class="bg-white border-b-2 border-emerald-700 sticky top-0 z-30 shadow-xs">
      <div class="max-w-[1220px] mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div @click="emit('go-home')" class="flex items-center gap-2.5 cursor-pointer shrink-0">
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
              placeholder="在全部館藏中搜尋書名、ISBN、作者或出版社..."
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
      <!-- 左側：樹狀分類導覽 -->
      <aside class="w-full md:w-[220px] shrink-0 bg-white border border-stone-300 shadow-2xs">
        <div
          @click="selectedCategory = '全站書籍'"
          :class="[
            'px-3.5 py-2.5 text-sm font-bold flex items-center justify-between cursor-pointer',
            selectedCategory === '全站書籍' ? 'bg-emerald-800 text-white' : 'bg-[#333333] text-white hover:bg-stone-700'
          ]"
        >
          <span>全站書籍分類</span>
          <span class="text-[11px] font-normal text-stone-200">全部</span>
        </div>

        <ul class="divide-y divide-stone-200 text-sm">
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

      <!-- 右側：全部書籍列表 + 分頁控制列 -->
      <main class="flex-1 min-w-0 w-full space-y-4">
        <section class="bg-white border border-stone-300 p-5">
          <!-- 頂部麵包屑、筆數統計與排序工具列 -->
          <div class="flex flex-wrap items-center justify-between gap-3 pb-3.5 mb-5 border-b-2 border-stone-800">
            <div class="flex items-center gap-3">
              <button
                @click="emit('go-home')"
                class="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 border border-stone-300 rounded hover:bg-stone-100 text-stone-700 cursor-pointer"
              >
                <ArrowLeft class="w-3.5 h-3.5" />
                <span>返回首頁</span>
              </button>
              <div>
                <h1 class="text-base font-bold text-stone-900">
                  {{ selectedCategory === '全站書籍' ? '全站館藏書籍總覽' : `分類：${selectedCategory}` }}
                </h1>
                <p class="text-xs text-stone-500">
                  共 <strong class="text-stone-800">{{ processedBooks.length }}</strong> 本書籍（第 {{ currentPage }} / {{ totalPages }} 頁）
                </p>
              </div>
            </div>

            <!-- 排序與每頁筆數控制 -->
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <button
                v-if="selectedCategory !== '全站書籍' || searchQuery || priceMax"
                @click="resetFilters"
                class="text-emerald-700 hover:underline mr-2 cursor-pointer"
              >
                清除篩選
              </button>

              <label class="text-stone-600">排序：</label>
              <select
                v-model="sortBy"
                class="border border-stone-300 rounded px-2 py-1.5 bg-white text-stone-700 outline-none cursor-pointer"
              >
                <option value="newest">最新上架</option>
                <option value="price-asc">價格：由低到高</option>
                <option value="price-desc">價格：由高到低</option>
              </select>

              <label class="text-stone-600 ml-1">每頁顯示：</label>
              <select
                v-model.number="pageSize"
                class="border border-stone-300 rounded px-2 py-1.5 bg-white text-stone-700 outline-none cursor-pointer"
              >
                <option :value="10">10 本</option>
                <option :value="15">15 本</option>
                <option :value="25">25 本</option>
                <option :value="50">50 本</option>
              </select>
            </div>
          </div>

          <!-- 載入中或無結果 -->
          <div v-if="cartStore.isLoading" class="py-16 text-center text-sm text-stone-400">
            正在從 Supabase 讀取全部館藏書籍...
          </div>

          <div v-else-if="paginatedBooks.length === 0" class="py-16 text-center space-y-3">
            <p class="text-sm text-stone-500">查無符合條件的書籍</p>
            <button
              @click="resetFilters"
              class="px-4 py-2 bg-emerald-700 text-white text-xs rounded hover:bg-emerald-800 cursor-pointer"
            >
              顯示全部書籍
            </button>
          </div>

          <!-- 書籍網格 (正方形白底圖框) -->
          <div v-else class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
            <div v-for="book in paginatedBooks" :key="book.book_id" class="flex flex-col justify-between group">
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
                <div class="text-[11px] text-stone-400 truncate mt-0.5">{{ book.author }}</div>
              </div>

              <div class="mt-2 pt-2 border-t border-stone-100 flex items-center justify-between">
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

          <!-- 底部分頁器 (Pagination) -->
          <div v-if="totalPages > 1" class="mt-8 pt-5 border-t border-stone-200 flex flex-wrap items-center justify-center gap-1.5">
            <button
              @click="goToPage(currentPage - 1)"
              :disabled="currentPage === 1"
              class="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-stone-300 rounded bg-white hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft class="w-3.5 h-3.5" />
              <span>上一頁</span>
            </button>

            <button
              v-for="page in totalPages"
              :key="page"
              @click="goToPage(page)"
              :class="[
                'w-8 h-8 text-xs font-bold rounded border transition cursor-pointer',
                currentPage === page
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
              ]"
            >
              {{ page }}
            </button>

            <button
              @click="goToPage(currentPage + 1)"
              :disabled="currentPage === totalPages"
              class="inline-flex items-center gap-1 px-3 py-1.5 text-xs border border-stone-300 rounded bg-white hover:bg-stone-100 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>下一頁</span>
              <ChevronRight class="w-3.5 h-3.5" />
            </button>
          </div>
        </section>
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