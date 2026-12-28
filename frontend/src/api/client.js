const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api'

export const TOKEN_KEY = 'bookoala_token'
export const REFRESH_TOKEN_KEY = 'bookoala_refresh_token'

let refreshPromise = null

async function tryRefreshTokens() {
  const refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY)
  if (!refreshToken) return false

  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refreshToken })
    })
      .then(async (res) => {
        if (!res.ok) return false
        const data = await res.json()
        if (data?.access_token) {
          localStorage.setItem(TOKEN_KEY, data.access_token)
          if (data.refresh_token) {
            localStorage.setItem(REFRESH_TOKEN_KEY, data.refresh_token)
          }
          return true
        }
        return false
      })
      .catch(() => false)
      .finally(() => {
        refreshPromise = null
      })
  }

  return refreshPromise
}

export async function apiRequest(path, options = {}, _retried = false) {
  const token = localStorage.getItem(TOKEN_KEY)
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  }

  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers
  })

  if (
    response.status === 401 &&
    !_retried &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/staff/login') &&
    !path.startsWith('/auth/refresh')
  ) {
    const refreshed = await tryRefreshTokens()
    if (refreshed) {
      return apiRequest(path, options, true)
    }
  }

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    const rawMsg = data?.message
    const msg = Array.isArray(rawMsg)
      ? rawMsg.join('、')
      : rawMsg || `請求失敗 (${response.status})`
    const err = new Error(msg)
    err.status = response.status
    throw err
  }

  return data
}
