import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { supabase } from '../supabase'

export const useCartStore = defineStore('cart', () => {
  const books = ref([])
  const categories = ref([])
  const isLoading = ref(false)
  const items = ref([])

  // 全局 Toast 提示
  const toastMessage = ref('')
  const showToast = (msg) => {
    toastMessage.value = msg
    setTimeout(() => {
      toastMessage.value = ''
    }, 2500)
  }

  // 從 Supabase 抓取組員建立的資料表 (全小寫表名與欄位)
  const fetchBooksAndCategories = async () => {
    isLoading.value = true
    try {
      // 1. 抓取分類並組裝成父子樹狀結構
      const { data: catData, error: catError } = await supabase
        .from('category')
        .select('*')
        .order('category_id', { ascending: true })

      if (catError) throw catError

      const parents = catData.filter((c) => !c.parent_category_id)
      categories.value = parents.map((p, idx) => ({
        category_id: p.category_id,
        name: p.category_name,
        expanded: idx === 0,
        children: catData
          .filter((c) => c.parent_category_id === p.category_id)
          .map((sub) => ({
            category_id: sub.category_id,
            name: sub.category_name
          }))
      }))

      // 2. 抓取書籍主檔 + 關聯的出版社、作者、分類
      const { data: bookData, error: bookError } = await supabase
        .from('book')
        .select(`
          *,
          publisher ( publisher_name ),
          author_book ( author ( name ) ),
          book_category (
            is_primary,
            sort_order,
            category ( category_name, parent_category_id )
          )
        `)
        .eq('is_deleted', false)
        .order('created_at', { ascending: false })

      if (bookError) throw bookError

      // 3. 整理成前端畫面格式
      books.value = bookData.map((b, index) => {
        const authors = b.author_book?.map((ab) => ab.author?.name).filter(Boolean) || []
        const primaryCatRel = b.book_category?.find((bc) => bc.is_primary === 1) || b.book_category?.[0]
        const subCategoryName = primaryCatRel?.category?.category_name || '未分類'
        const parentId = primaryCatRel?.category?.parent_category_id
        const parentCatObj = catData.find((c) => c.category_id === parentId)

        return {
          book_id: b.book_id,
          isbn: b.isbn,
          title: b.title,
          author: authors.length > 0 ? authors.join('、') : '佚名',
          publisher: b.publisher?.publisher_name || '未知出版社',
          parentCategory: parentCatObj ? parentCatObj.category_name : subCategoryName,
          subCategory: subCategoryName,
          price: b.price,
          status: b.status,
          quantity: b.quantity,
          rating: 4.8,
          isFeatured: index < 5,
          isNew: true,
          coverColor: b.cover_image?.startsWith('from-') ? b.cover_image : 'from-emerald-700 to-teal-900',
          coverUrl: b.cover_image?.startsWith('http') ? b.cover_image : '',
          description: b.description || '暫無書籍簡介'
        }
      })
    } catch (err) {
      console.error('Supabase 讀取失敗:', err)
      showToast('無法讀取資料庫，請檢查 .env 金鑰或網路連線')
    } finally {
      isLoading.value = false
    }
  }

  // 加入購物車
  const addToCart = (book) => {
    if (book.quantity <= 0 || book.status === 1 || book.status === 3) return
    const existing = items.value.find((i) => i.book_id === book.book_id)
    if (existing) {
      if (existing.buyQty < book.quantity) {
        existing.buyQty++
        showToast(`已增加《${book.title}》數量`)
      } else {
        showToast('已達現有庫存上限！')
      }
    } else {
      items.value.push({ ...book, buyQty: 1 })
      showToast(`已將《${book.title}》加入購物車`)
    }
  }

  const updateQty = (item, delta) => {
    const next = item.buyQty + delta
    if (next <= 0) {
      removeFromCart(item.book_id)
    } else if (next <= item.quantity) {
      item.buyQty = next
    } else {
      showToast('已達現有庫存上限！')
    }
  }

  const removeFromCart = (bookId) => {
    items.value = items.value.filter((i) => i.book_id !== bookId)
    showToast('已從購物車移除商品')
  }

  const completeCheckout = () => {
    items.value.forEach((item) => {
      const target = books.value.find((b) => b.book_id === item.book_id)
      if (target) {
        target.quantity = Math.max(0, target.quantity - item.buyQty)
        if (target.quantity === 0) target.status = 1
      }
    })
    items.value = []
  }

  // 金額統計 (無運費，對齊 SRS)
  const totalCount = computed(() => items.value.reduce((sum, i) => sum + i.buyQty, 0))
  const subtotalPrice = computed(() => items.value.reduce((sum, i) => sum + i.price * i.buyQty, 0))
  const finalTotalPrice = computed(() => subtotalPrice.value)

  return {
    books,
    categories,
    isLoading,
    items,
    toastMessage,
    showToast,
    fetchBooksAndCategories,
    addToCart,
    updateQty,
    removeFromCart,
    completeCheckout,
    totalCount,
    subtotalPrice,
    finalTotalPrice
  }
})