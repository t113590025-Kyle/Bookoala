import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { apiRequest, TOKEN_KEY, REFRESH_TOKEN_KEY } from '../api/client'

export const useAuthStore = defineStore('auth', () => {
  const token = ref(localStorage.getItem(TOKEN_KEY) || '')
  const role = ref(null) // 'member' | 'staff' | null
  const user = ref(null)
  const staff = ref(null)
  const isAuthLoading = ref(false)

  // Auth Modal 控制
  const showAuthModal = ref(false)
  const authModalTab = ref('member-login') // 'member-login' | 'member-register' | 'staff-login'
  const pendingAction = ref(null)

  const isMemberLoggedIn = computed(() => role.value === 'member' && !!user.value)
  const isStaffLoggedIn = computed(() => role.value === 'staff' && !!staff.value)

  const setSession = (newToken, newRole, profile, newRefreshToken = '') => {
    token.value = newToken
    role.value = newRole
    localStorage.setItem(TOKEN_KEY, newToken)
    if (newRefreshToken) {
      localStorage.setItem(REFRESH_TOKEN_KEY, newRefreshToken)
    }
    if (newRole === 'member') {
      user.value = profile
      staff.value = null
    } else {
      staff.value = profile
      user.value = null
    }
  }

  const clearSession = () => {
    token.value = ''
    role.value = null
    user.value = null
    staff.value = null
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(REFRESH_TOKEN_KEY)
  }

  const openAuthModal = (tab = 'member-login', onAfterLogin = null) => {
    authModalTab.value = tab
    pendingAction.value = onAfterLogin
    showAuthModal.value = true
  }

  const closeAuthModal = () => {
    showAuthModal.value = false
    pendingAction.value = null
  }

  const runPendingAction = async () => {
    const fn = pendingAction.value
    pendingAction.value = null
    showAuthModal.value = false
    if (typeof fn === 'function') {
      await fn()
    }
  }

  const initAuth = async () => {
    if (!token.value) return
    try {
      const data = await apiRequest('/auth/me')
      if (data.role === 'member') {
        role.value = 'member'
        user.value = data.user
        staff.value = null
      } else if (data.role === 'staff') {
        role.value = 'staff'
        staff.value = data.staff
        user.value = null
      }
    } catch {
      clearSession()
    }
  }

  const loginMember = async (email, password) => {
    isAuthLoading.value = true
    try {
      const data = await apiRequest('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      })
      setSession(data.access_token, 'member', data.user, data.refresh_token)
      await runPendingAction()
      return data.user
    } finally {
      isAuthLoading.value = false
    }
  }

  const registerMember = async (payload) => {
    isAuthLoading.value = true
    try {
      const data = await apiRequest('/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload)
      })
      setSession(data.access_token, 'member', data.user, data.refresh_token)
      await runPendingAction()
      return data.user
    } finally {
      isAuthLoading.value = false
    }
  }

  const loginStaff = async (email, password) => {
    isAuthLoading.value = true
    try {
      const data = await apiRequest('/auth/staff/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      })
      setSession(data.access_token, 'staff', data.staff, data.refresh_token)
      await runPendingAction()
      return data.staff
    } finally {
      isAuthLoading.value = false
    }
  }

  const updateProfile = async (payload) => {
    isAuthLoading.value = true
    try {
      const data = await apiRequest('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(payload)
      })
      user.value = data.user
      return data.user
    } finally {
      isAuthLoading.value = false
    }
  }

  const logout = () => {
    clearSession()
  }

  return {
    token,
    role,
    user,
    staff,
    isAuthLoading,
    isMemberLoggedIn,
    isStaffLoggedIn,
    showAuthModal,
    authModalTab,
    openAuthModal,
    closeAuthModal,
    initAuth,
    loginMember,
    registerMember,
    loginStaff,
    updateProfile,
    logout
  }
})
