<script setup>
import { ref, watch } from 'vue'
import { apiRequest } from '../api/client'
import { Star, X } from 'lucide-vue-next'

const props = defineProps({
  book: {
    type: Object,
    default: null
  }
})

const emit = defineEmits(['close', 'add-to-cart'])

const reviews = ref([])
const averageRating = ref(null)
const totalCount = ref(0)
const isLoadingReviews = ref(false)
const reviewLoadError = ref('')
const backdropMouseDown = ref(false)

const getStatusBadge = (book) => {
  if (book.status === 1 || book.quantity <= 0) return { text: '缺貨中', cls: 'bg-rose-600 text-white' }
  if (book.status === 2) return { text: '預購中', cls: 'bg-amber-600 text-white' }
  if (book.status === 3) return { text: '已絕版', cls: 'bg-stone-500 text-white' }
  return { text: '上架中', cls: 'bg-emerald-700 text-white' }
}

const fetchBookReviews = async (bookId) => {
  if (!bookId) return
  reviews.value = []
  averageRating.value = null
  totalCount.value = 0
  reviewLoadError.value = ''
  isLoadingReviews.value = true
  try {
    const data = await apiRequest(`/reviews/book/${bookId}`)
    reviews.value = data.items || []
    averageRating.value = data.average_rating
    totalCount.value = data.total_count || 0
  } catch (err) {
    reviews.value = []
    reviewLoadError.value = err.message || '無法載入書評，請稍後重試'
  } finally {
    isLoadingReviews.value = false
  }
}

watch(
  () => props.book,
  (b) => {
    if (b) fetchBookReviews(b.book_id)
  },
  { immediate: true }
)

const formatDate = (iso) => {
  if (!iso) return ''
  return new Date(iso).toLocaleDateString('zh-TW')
}
</script>

<template>
  <div
    v-if="book"
    class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    @mousedown="backdropMouseDown = $event.target === $event.currentTarget"
    @mouseup="if (backdropMouseDown && $event.target === $event.currentTarget) emit('close'); backdropMouseDown = false"
  >
    <div class="relative bg-white border border-stone-300 rounded-lg max-w-xl w-full p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
      <div class="flex justify-between items-start gap-4">
        <div class="flex gap-4">
          <div
            :class="[
              'w-32 h-32 shrink-0 border border-stone-200 rounded-xs flex items-center justify-center overflow-hidden',
              book.coverUrl ? 'bg-white p-2' : `bg-gradient-to-br p-3 text-white text-xs font-bold ${book.coverColor}`
            ]"
          >
            <img v-if="book.coverUrl" :src="book.coverUrl" :alt="book.title" class="w-full h-full object-contain" />
            <span v-else>{{ book.title }}</span>
          </div>
          <div class="space-y-1.5">
            <span :class="['inline-block text-[11px] font-bold px-2 py-0.5', getStatusBadge(book).cls]">
              {{ getStatusBadge(book).text }}
            </span>
            <h3 class="text-lg font-bold text-stone-900">{{ book.title }}</h3>
            <p class="text-xs text-stone-600">作者：{{ book.author }} ｜ 出版社：{{ book.publisher }}</p>
            <p class="text-xs font-mono text-stone-500">ISBN：{{ book.isbn }}</p>
            <div class="flex flex-wrap items-center gap-3 pt-1">
              <span class="text-xl font-extrabold text-rose-600">NT$ {{ book.price }}</span>
              <span class="text-xs text-stone-500">現有庫存：{{ book.quantity }} 本</span>
              <span class="flex items-center gap-1 text-xs text-amber-600 font-bold">
                <Star class="w-3.5 h-3.5 fill-amber-400" />
                <span v-if="averageRating !== null">{{ averageRating }}（{{ totalCount }} 則書評）</span>
                <span v-else class="text-stone-400 font-normal">尚無評分</span>
              </span>
            </div>
          </div>
        </div>
        <button @click="emit('close')" class="text-stone-400 hover:text-stone-700 cursor-pointer">
          <X class="w-5 h-5" />
        </button>
      </div>

      <div class="border-t border-stone-200 pt-3">
        <h4 class="text-xs font-bold text-stone-700 mb-1">書籍簡介</h4>
        <p class="text-sm text-stone-600 leading-relaxed">{{ book.description }}</p>
      </div>

      <!-- 讀者書評區 (BRMS) -->
      <div class="border-t border-stone-200 pt-3 space-y-2.5">
        <div class="flex items-center justify-between">
          <h4 class="text-xs font-bold text-stone-700">讀者書評與評分 (BRMS)</h4>
          <span class="text-[11px] text-stone-400">僅限已取貨會員發表</span>
        </div>

        <div v-if="isLoadingReviews" class="text-xs text-stone-400 py-3">書評載入中...</div>
        <div v-else-if="reviewLoadError" class="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xs p-3 flex items-center justify-between gap-2">
          <span>{{ reviewLoadError }}</span>
          <button
            @click="fetchBookReviews(book.book_id)"
            class="px-2.5 py-1 bg-white border border-rose-300 rounded hover:bg-rose-100 font-bold cursor-pointer shrink-0"
          >
            重試
          </button>
        </div>
        <div v-else-if="reviews.length === 0" class="text-xs text-stone-400 bg-stone-50 border border-stone-200 rounded-xs p-3 text-center">
          目前尚無讀者書評
        </div>
        <div v-else class="space-y-2 max-h-48 overflow-y-auto pr-1">
          <div
            v-for="r in reviews"
            :key="r.review_id"
            class="bg-stone-50 border border-stone-200 rounded-xs p-3 space-y-1 text-xs"
          >
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="font-bold text-stone-800">{{ r.reviewer_name }}</span>
                <span class="flex items-center gap-0.5 text-amber-500">
                  <Star
                    v-for="s in 5"
                    :key="s"
                    class="w-3 h-3"
                    :class="s <= r.rating ? 'fill-amber-400 text-amber-500' : 'text-stone-300'"
                  />
                </span>
              </div>
              <span class="text-[11px] text-stone-400">{{ formatDate(r.created_at) }}</span>
            </div>
            <p v-if="r.comment" class="text-stone-700 leading-relaxed">{{ r.comment }}</p>
          </div>
        </div>
      </div>

      <div class="flex justify-end gap-2 pt-2">
        <button @click="emit('close')" class="px-4 py-2 text-xs border border-stone-300 rounded hover:bg-stone-100 cursor-pointer">
          關閉
        </button>
        <button
          @click="emit('add-to-cart', book); emit('close')"
          :disabled="book.quantity <= 0 || book.status === 1 || book.status === 3"
          :class="[
            'px-5 py-2 text-xs font-bold rounded text-white',
            book.quantity > 0 && book.status !== 1 && book.status !== 3
              ? 'bg-emerald-700 hover:bg-emerald-800 cursor-pointer'
              : 'bg-stone-400 cursor-not-allowed'
          ]"
        >
          加入購物車
        </button>
      </div>
    </div>
  </div>
</template>
