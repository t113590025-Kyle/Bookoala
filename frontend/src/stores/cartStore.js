import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { supabase } from '../supabase'
import { apiRequest } from '../api/client'
import { useAuthStore } from './authStore'

export const useCartStore = defineStore('cart', () => {
  const books = ref([])
  const recommendedBooks = ref([])
  const categories = ref([])
  const isLoading = ref(false)
  const items = ref([])

  // 全局 Toast 提示
  const toastMessage = ref('')
  let toastTimer = null
  const showToast = (msg) => {
    toastMessage.value = msg
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toastMessage.value = ''
    }, 2500)
  }

  const buildCategoryNodes = (nodes, depth = 0) =>
    (nodes || []).map((n, idx) => ({
      category_id: n.category_id,
      name: n.category_name,
      expanded: depth === 0 && idx === 0,
      children: buildCategoryNodes(n.children, depth + 1)
    }))

  const buildFlatTree = (flatCats, parentId = null, depth = 0) =>
    flatCats
      .filter((c) =>
        parentId === null ? !c.parent_category_id : c.parent_category_id === parentId
      )
      .map((c, idx) => ({
        category_id: c.category_id,
        name: c.category_name,
        expanded: depth === 0 && idx === 0,
        children: buildFlatTree(flatCats, c.category_id, depth + 1)
      }))

  const collectAncestorNames = (catId, flatCats) => {
    const names = []
    let current = flatCats.find((c) => c.category_id === catId)
    const visited = new Set()
    while (current && !visited.has(current.category_id)) {
      visited.add(current.category_id)
      names.push(current.category_name)
      current = current.parent_category_id
        ? flatCats.find((c) => c.category_id === current.parent_category_id)
        : null
    }
    return names
  }

  const mapApiBook = (b, index, flatCats) => {
    const authors = (b.authors || []).map((a) => a.name).filter(Boolean)
    const primaryCat =
      (b.categories || []).find((c) => c.is_primary === 1) || b.categories?.[0]
    const subCategoryName = primaryCat?.category_name || '未分類'
    const ancestorNames = primaryCat
      ? collectAncestorNames(primaryCat.category_id, flatCats)
      : []
    const allCatNames = new Set(ancestorNames)
    for (const c of b.categories || []) {
      for (const n of collectAncestorNames(c.category_id, flatCats)) {
        allCatNames.add(n)
      }
    }
    const parentCatName =
      ancestorNames.length > 1
        ? ancestorNames[ancestorNames.length - 1]
        : subCategoryName

    return {
      book_id: b.book_id,
      publisher_id: b.publisher_id,
      isbn: b.isbn,
      title: b.title,
      author: authors.length > 0 ? authors.join('、') : '佚名',
      authorsList: (b.authors || []).map((a) => ({
        author_id: String(a.author_id),
        name: a.name
      })),
      author_ids: (b.authors || []).map((a) => String(a.author_id)),
      publisher: b.publisher_name || '未知出版社',
      parentCategory: parentCatName,
      subCategory: subCategoryName,
      categoryNames: Array.from(allCatNames),
      category_ids: (b.categories || []).map((c) => String(c.category_id)),
      price: Number(b.price),
      status: b.status,
      quantity: b.quantity,
      rating: b.avg_rating ?? null,
      reviewCount: b.review_count ?? 0,
      soldQty: b.sold_qty ?? 0,
      isFeatured: index < 5,
      isNew: true,
      coverColor: b.cover_image?.startsWith('from-')
        ? b.cover_image
        : 'from-emerald-700 to-teal-900',
      coverUrl: b.cover_image?.startsWith('http') ? b.cover_image : '',
      description: b.description || '暫無書籍簡介'
    }
  }

  const mapApiCartItems = (apiItems) => {
    return (apiItems || []).map((i) => {
      const authors = (i.authors || []).map((a) => a.name).filter(Boolean)
      return {
        cart_item_id: i.cart_item_id,
        book_id: i.book_id,
        isbn: i.isbn,
        title: i.title,
        author: authors.length > 0 ? authors.join('、') : '佚名',
        publisher: i.publisher_name || '未知出版社',
        price: Number(i.price),
        status: i.status,
        quantity: i.stock_qty,
        buyQty: i.buy_qty,
        coverColor: i.cover_image?.startsWith('from-')
          ? i.cover_image
          : 'from-emerald-700 to-teal-900',
        coverUrl: i.cover_image?.startsWith('http') ? i.cover_image : ''
      }
    })
  }

  // 優先透過 NestJS 後端抓取書籍與分類；若後端未啟動則降級使用公開 Supabase 唯讀查詢
  const fetchBooksAndCategories = async () => {
    isLoading.value = true
    try {
      const [catRes, bookRes, recRes] = await Promise.all([
        apiRequest('/books/categories'),
        apiRequest('/books'),
        apiRequest('/books/recommended').catch(() => ({ items: [] }))
      ])

      const flatCats = catRes.flat || []
      categories.value = buildCategoryNodes(catRes.tree || [])

      books.value = (bookRes.items || []).map((b, idx) =>
        mapApiBook(b, idx, flatCats)
      )
      recommendedBooks.value = (recRes.items || []).map((b, idx) =>
        mapApiBook(b, idx, flatCats)
      )
    } catch (apiErr) {
      console.warn('NestJS API 無法連線，改用 Supabase 公開唯讀模式:', apiErr)
      try {
        const { data: catData, error: catError } = await supabase
          .from('category')
          .select('*')
          .order('category_id', { ascending: true })
        if (catError) throw catError

        categories.value = buildFlatTree(catData)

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

        books.value = bookData.map((b, index) => {
          const authors =
            b.author_book?.map((ab) => ab.author?.name).filter(Boolean) || []
          const primaryCatRel =
            b.book_category?.find((bc) => bc.is_primary === 1) ||
            b.book_category?.[0]
          const subCategoryName =
            primaryCatRel?.category?.category_name || '未分類'
          const allCatNames = new Set()
          for (const bc of b.book_category || []) {
            for (const n of collectAncestorNames(bc.category_id, catData)) {
              allCatNames.add(n)
            }
          }
          const primaryAncestors = primaryCatRel
            ? collectAncestorNames(primaryCatRel.category_id, catData)
            : []
          const parentCatName =
            primaryAncestors.length > 1
              ? primaryAncestors[primaryAncestors.length - 1]
              : subCategoryName

          return {
            book_id: b.book_id,
            publisher_id: b.publisher_id,
            isbn: b.isbn,
            title: b.title,
            author: authors.length > 0 ? authors.join('、') : '佚名',
            publisher: b.publisher?.publisher_name || '未知出版社',
            parentCategory: parentCatName,
            subCategory: subCategoryName,
            categoryNames: Array.from(allCatNames),
            price: b.price,
            status: b.status,
            quantity: b.quantity,
            rating: 4.8,
            isFeatured: index < 5,
            isNew: true,
            coverColor: b.cover_image?.startsWith('from-')
              ? b.cover_image
              : 'from-emerald-700 to-teal-900',
            coverUrl: b.cover_image?.startsWith('http') ? b.cover_image : '',
            description: b.description || '暫無書籍簡介'
          }
        })
      } catch (err) {
        console.error('資料讀取失敗:', err)
        showToast('無法讀取書籍資料，請確認後端或網路連線')
      }
    } finally {
      isLoading.value = false
    }
  }

  // 從後端同步會員購物車 (SCMS)
  const fetchCart = async () => {
    const authStore = useAuthStore()
    if (!authStore.isMemberLoggedIn) {
      items.value = []
      return
    }
    try {
      const data = await apiRequest('/cart')
      items.value = mapApiCartItems(data.items)
    } catch (err) {
      console.error('讀取購物車失敗:', err)
    }
  }

  const clearLocalCart = () => {
    items.value = []
  }

  // 加入購物車 (BBS-B-802: 必須先註冊並登入會員)
  const addToCart = async (book) => {
    if (book.quantity <= 0 || book.status === 1 || book.status === 3) return

    const authStore = useAuthStore()
    if (!authStore.isMemberLoggedIn) {
      showToast('請先登入會員後再將書籍加入購物車 (BBS-B-802)')
      authStore.openAuthModal('member-login', () => addToCart(book))
      return
    }

    try {
      const data = await apiRequest('/cart/items', {
        method: 'POST',
        body: JSON.stringify({ book_id: book.book_id, quantity: 1 })
      })
      items.value = mapApiCartItems(data.items)
      showToast(`已將《${book.title}》加入購物車`)
    } catch (err) {
      showToast(err.message || '加入購物車失敗')
    }
  }

  const updateQty = async (item, delta) => {
    const next = item.buyQty + delta
    try {
      if (next <= 0) {
        await removeFromCart(item.book_id)
        return
      }
      const data = await apiRequest(`/cart/items/${item.book_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ quantity: next })
      })
      items.value = mapApiCartItems(data.items)
    } catch (err) {
      showToast(err.message || '更新數量失敗')
    }
  }

  const removeFromCart = async (bookId) => {
    try {
      const data = await apiRequest(`/cart/items/${bookId}`, {
        method: 'DELETE'
      })
      items.value = mapApiCartItems(data.items)
      showToast('已從購物車移除商品')
    } catch (err) {
      showToast(err.message || '移除商品失敗')
    }
  }

  // 結帳寫入資料庫 (OLMS)
  const checkout = async (orderForm) => {
    const data = await apiRequest('/orders/checkout', {
      method: 'POST',
      body: JSON.stringify({
        payment_method: orderForm.payment_method,
        name: orderForm.receiverName?.trim(),
        phone_no: orderForm.phone?.trim(),
        address: orderForm.address?.trim()
      })
    })
    items.value = []
    await fetchBooksAndCategories()
    return data.order
  }

  // 金額統計 (無運費，對齊 SRS)
  const totalCount = computed(() =>
    items.value.reduce((sum, i) => sum + i.buyQty, 0)
  )
  const subtotalPrice = computed(() =>
    items.value.reduce((sum, i) => sum + i.price * i.buyQty, 0)
  )
  const finalTotalPrice = computed(() => subtotalPrice.value)

  return {
    books,
    recommendedBooks,
    categories,
    isLoading,
    items,
    toastMessage,
    showToast,
    fetchBooksAndCategories,
    fetchCart,
    clearLocalCart,
    addToCart,
    updateQty,
    removeFromCart,
    checkout,
    totalCount,
    subtotalPrice,
    finalTotalPrice
  }
})
