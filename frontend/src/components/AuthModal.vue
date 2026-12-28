<script setup>
import { ref, watch } from 'vue'
import { useAuthStore } from '../stores/authStore'
import { useCartStore } from '../stores/cartStore'
import { apiRequest } from '../api/client'
import { X, User, ShieldCheck, LogIn, UserPlus, KeyRound } from 'lucide-vue-next'

const emit = defineEmits(['staff-logged-in', 'member-logged-in'])

const authStore = useAuthStore()
const cartStore = useCartStore()

const errorMsg = ref('')
const backdropMouseDown = ref(false)

const handleBackdropMouseDown = (e) => {
  backdropMouseDown.value = e.target === e.currentTarget
}

const handleBackdropMouseUp = (e) => {
  if (backdropMouseDown.value && e.target === e.currentTarget) {
    authStore.closeAuthModal()
  }
  backdropMouseDown.value = false
}

const memberLoginForm = ref({
  email: '',
  password: ''
})

const memberRegisterForm = ref({
  name: '',
  email: '',
  password: '',
  phone_no: '',
  address: ''
})

const staffLoginForm = ref({
  email: '',
  password: ''
})

const showForgotPassword = ref(false)
const isResettingPassword = ref(false)
const forgotForm = ref({
  email: '',
  phone_no: '',
  new_password: '',
  confirm_password: ''
})

watch(
  () => [authStore.showAuthModal, authStore.authModalTab],
  () => {
    errorMsg.value = ''
    showForgotPassword.value = false
  }
)

const handleForgotPassword = async () => {
  errorMsg.value = ''
  if (forgotForm.value.new_password.length < 6) {
    errorMsg.value = '新密碼至少需 6 個字元'
    return
  }
  if (forgotForm.value.new_password !== forgotForm.value.confirm_password) {
    errorMsg.value = '兩次輸入的新密碼不一致'
    return
  }
  isResettingPassword.value = true
  try {
    await apiRequest('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({
        email: forgotForm.value.email,
        phone_no: forgotForm.value.phone_no || undefined,
        new_password: forgotForm.value.new_password
      })
    })
    cartStore.showToast('密碼重設成功！請使用新密碼登入')
    memberLoginForm.value.email = forgotForm.value.email
    memberLoginForm.value.password = ''
    showForgotPassword.value = false
  } catch (err) {
    errorMsg.value = err.message || '密碼重設失敗'
  } finally {
    isResettingPassword.value = false
  }
}

const handleMemberLogin = async () => {
  errorMsg.value = ''
  try {
    const user = await authStore.loginMember(
      memberLoginForm.value.email,
      memberLoginForm.value.password
    )
    await cartStore.fetchCart()
    cartStore.showToast(`歡迎回來，${user.name || user.email}`)
    emit('member-logged-in', user)
  } catch (err) {
    errorMsg.value = err.message || '登入失敗'
  }
}

const handleMemberRegister = async () => {
  errorMsg.value = ''
  try {
    const user = await authStore.registerMember(memberRegisterForm.value)
    await cartStore.fetchCart()
    cartStore.showToast(`註冊成功！歡迎加入 Bookoala，${user.name || user.email}`)
    emit('member-logged-in', user)
  } catch (err) {
    errorMsg.value = err.message || '註冊失敗'
  }
}

const handleStaffLogin = async () => {
  errorMsg.value = ''
  try {
    const staff = await authStore.loginStaff(
      staffLoginForm.value.email,
      staffLoginForm.value.password
    )
    cartStore.clearLocalCart()
    cartStore.showToast(`店員 ${staff.name} 已登入後台`)
    emit('staff-logged-in', staff)
  } catch (err) {
    errorMsg.value = err.message || '店員登入失敗'
  }
}
</script>

<template>
  <div
    v-if="authStore.showAuthModal"
    class="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    @mousedown="handleBackdropMouseDown"
    @mouseup="handleBackdropMouseUp"
  >
    <div class="bg-white w-full max-w-md rounded-sm shadow-2xl border border-stone-200 overflow-hidden">
      <!-- Header -->
      <div class="bg-stone-900 text-white px-5 py-3.5 flex items-center justify-between">
        <div class="flex items-center gap-2 text-sm font-bold">
          <ShieldCheck v-if="authStore.authModalTab === 'staff-login'" class="w-4 h-4 text-amber-400" />
          <User v-else class="w-4 h-4 text-emerald-400" />
          <span>
            {{
              authStore.authModalTab === 'staff-login'
                ? '店員後台登入 (MMS / BMS)'
                : authStore.authModalTab === 'member-register'
                  ? 'Bookoala 會員註冊 (AMMS)'
                  : 'Bookoala 會員登入 (AMMS)'
            }}
          </span>
        </div>
        <button @click="authStore.closeAuthModal()" class="text-stone-400 hover:text-white cursor-pointer">
          <X class="w-4 h-4" />
        </button>
      </div>

      <!-- Tabs -->
      <div class="grid grid-cols-3 border-b border-stone-200 text-xs font-bold bg-stone-50">
        <button
          @click="authStore.authModalTab = 'member-login'"
          :class="[
            'py-2.5 cursor-pointer transition',
            authStore.authModalTab === 'member-login'
              ? 'bg-white text-emerald-800 border-b-2 border-emerald-700'
              : 'text-stone-500 hover:text-stone-800'
          ]"
        >
          會員登入
        </button>
        <button
          @click="authStore.authModalTab = 'member-register'"
          :class="[
            'py-2.5 cursor-pointer transition',
            authStore.authModalTab === 'member-register'
              ? 'bg-white text-emerald-800 border-b-2 border-emerald-700'
              : 'text-stone-500 hover:text-stone-800'
          ]"
        >
          會員註冊
        </button>
        <button
          @click="authStore.authModalTab = 'staff-login'"
          :class="[
            'py-2.5 cursor-pointer transition',
            authStore.authModalTab === 'staff-login'
              ? 'bg-white text-amber-700 border-b-2 border-amber-600'
              : 'text-stone-500 hover:text-stone-800'
          ]"
        >
          店員後台
        </button>
      </div>

      <!-- Body -->
      <div class="p-6 space-y-4">
        <div
          v-if="errorMsg"
          class="bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3 py-2 rounded-xs"
        >
          {{ errorMsg }}
        </div>

        <!-- 會員登入 / 忘記密碼 -->
        <form
          v-if="authStore.authModalTab === 'member-login' && showForgotPassword"
          key="member-forgot"
          autocomplete="off"
          @submit.prevent="handleForgotPassword"
          class="space-y-3"
        >
          <div class="text-xs text-stone-600 bg-stone-50 border border-stone-200 px-3 py-2 rounded-xs">
            請輸入註冊時的 Email 與聯絡手機以驗證身分並重設密碼 (BBS-F-001)。
          </div>
          <div>
            <label class="block text-xs text-stone-600 mb-1">電子郵件 (Email) *</label>
            <input
              v-model="forgotForm.email"
              type="email"
              required
              placeholder="name@example.com"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <div>
            <label class="block text-xs text-stone-600 mb-1">註冊聯絡手機 *</label>
            <input
              v-model="forgotForm.phone_no"
              type="text"
              required
              placeholder="0912345678"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <div>
            <label class="block text-xs text-stone-600 mb-1">新密碼（至少 6 碼）*</label>
            <input
              v-model="forgotForm.new_password"
              type="password"
              minlength="6"
              required
              autocomplete="new-password"
              placeholder="至少 6 個字元"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <div>
            <label class="block text-xs text-stone-600 mb-1">確認新密碼 *</label>
            <input
              v-model="forgotForm.confirm_password"
              type="password"
              minlength="6"
              required
              autocomplete="new-password"
              placeholder="再次輸入新密碼"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <button
            type="submit"
            :disabled="isResettingPassword"
            class="w-full py-2.5 bg-stone-800 hover:bg-stone-900 disabled:opacity-50 text-white text-sm font-bold rounded-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <KeyRound class="w-4 h-4" />
            <span>{{ isResettingPassword ? '重設中...' : '驗證並重設密碼' }}</span>
          </button>
          <button
            type="button"
            @click="showForgotPassword = false; errorMsg = ''"
            class="w-full text-center text-xs text-stone-500 hover:text-stone-800 underline cursor-pointer pt-1"
          >
            返回會員登入
          </button>
        </form>

        <form
          v-else-if="authStore.authModalTab === 'member-login'"
          key="member-login"
          autocomplete="off"
          @submit.prevent="handleMemberLogin"
          class="space-y-3.5"
        >
          <div>
            <label class="block text-xs text-stone-600 mb-1">電子郵件 (Email) *</label>
            <input
              v-model="memberLoginForm.email"
              type="email"
              name="member_login_email"
              autocomplete="off"
              required
              placeholder="name@example.com"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="block text-xs text-stone-600">密碼 *</label>
              <button
                type="button"
                @click="showForgotPassword = true; errorMsg = ''"
                class="text-xs text-emerald-700 hover:underline cursor-pointer"
              >
                忘記密碼？
              </button>
            </div>
            <input
              v-model="memberLoginForm.password"
              type="password"
              name="member_login_password"
              autocomplete="new-password"
              required
              placeholder="請輸入密碼"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <button
            type="submit"
            :disabled="authStore.isAuthLoading"
            class="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-bold rounded-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <LogIn class="w-4 h-4" />
            <span>{{ authStore.isAuthLoading ? '登入中...' : '登入會員' }}</span>
          </button>
        </form>

        <!-- 會員註冊 -->
        <form
          v-else-if="authStore.authModalTab === 'member-register'"
          key="member-register"
          autocomplete="off"
          @submit.prevent="handleMemberRegister"
          class="space-y-3"
        >
          <div>
            <label class="block text-xs text-stone-600 mb-1">姓名 *</label>
            <input
              v-model="memberRegisterForm.name"
              type="text"
              name="member_reg_name"
              autocomplete="off"
              required
              placeholder="請輸入您的姓名"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <div>
            <label class="block text-xs text-stone-600 mb-1">電子郵件 (Email) *</label>
            <input
              v-model="memberRegisterForm.email"
              type="email"
              name="member_reg_email"
              autocomplete="off"
              required
              placeholder="name@example.com"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <div>
            <label class="block text-xs text-stone-600 mb-1">密碼（至少 6 碼）*</label>
            <input
              v-model="memberRegisterForm.password"
              type="password"
              name="member_reg_password"
              autocomplete="new-password"
              required
              minlength="6"
              placeholder="至少 6 個字元"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <div>
            <label class="block text-xs text-stone-600 mb-1">聯絡手機</label>
            <input
              v-model="memberRegisterForm.phone_no"
              type="text"
              placeholder="0912-345-678"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <div>
            <label class="block text-xs text-stone-600 mb-1">預設配送地址</label>
            <input
              v-model="memberRegisterForm.address"
              type="text"
              placeholder="台北市大安區..."
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-emerald-700"
            />
          </div>
          <button
            type="submit"
            :disabled="authStore.isAuthLoading"
            class="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-bold rounded-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <UserPlus class="w-4 h-4" />
            <span>{{ authStore.isAuthLoading ? '註冊中...' : '建立會員帳號' }}</span>
          </button>
        </form>

        <!-- 店員登入 -->
        <form
          v-else
          key="staff-login"
          autocomplete="off"
          @submit.prevent="handleStaffLogin"
          class="space-y-3.5"
        >
          <div class="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-xs">
            僅限在職店員（Staff.is_active = true）登入管理訂單與館藏書籍。
          </div>
          <div>
            <label class="block text-xs text-stone-600 mb-1">店員帳號 (Email) *</label>
            <input
              v-model="staffLoginForm.email"
              type="email"
              name="staff_login_email"
              autocomplete="off"
              required
              placeholder="staff@bookoala.com"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-amber-600"
            />
          </div>
          <div>
            <label class="block text-xs text-stone-600 mb-1">密碼 *</label>
            <input
              v-model="staffLoginForm.password"
              type="password"
              name="staff_login_password"
              autocomplete="new-password"
              required
              placeholder="請輸入密碼"
              class="w-full border border-stone-300 px-3 py-2 text-sm rounded-xs outline-none focus:border-amber-600"
            />
          </div>
          <button
            type="submit"
            :disabled="authStore.isAuthLoading"
            class="w-full py-2.5 bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-amber-300 text-sm font-bold rounded-xs flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck class="w-4 h-4" />
            <span>{{ authStore.isAuthLoading ? '驗證中...' : '登入店員後台' }}</span>
          </button>
        </form>
      </div>
    </div>
  </div>
</template>
