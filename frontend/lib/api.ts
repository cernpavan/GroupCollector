import axios from 'axios'

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api'

// Create axios instance
const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json'
  }
})

// Add auth token to requests
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('accessToken')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Handle token refresh on 401
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config

    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true

      try {
        const refreshToken = localStorage.getItem('refreshToken')
        const response = await axios.post(`${API_URL}/auth/refresh`, {
          refreshToken
        })

        const { accessToken } = response.data
        localStorage.setItem('accessToken', accessToken)

        originalRequest.headers.Authorization = `Bearer ${accessToken}`
        return api(originalRequest)
      } catch (refreshError) {
        // Refresh failed, logout
        localStorage.removeItem('accessToken')
        localStorage.removeItem('refreshToken')
        window.location.href = '/login'
        return Promise.reject(refreshError)
      }
    }

    return Promise.reject(error)
  }
)

// API methods
export const authAPI = {
  login: (email: string, password: string) =>
    api.post('/auth/login', { email, password }),

  register: (email: string, password: string, name: string) =>
    api.post('/auth/register', { email, password, name }),

  forgotPassword: (email: string) =>
    api.post('/auth/forgot-password', { email }),

  me: () =>
    api.get('/auth/me')
}

export const leadsAPI = {
  getAll: (params?: any) =>
    api.get('/leads', { params }),

  export: (params?: any) =>
    api.get('/leads/export', { params, responseType: 'blob' })
}

export const groupsAPI = {
  getAll: () =>
    api.get('/groups'),

  getOne: (id: string) =>
    api.get(`/groups/${id}`),

  create: (data: any) =>
    api.post('/groups', data),

  updateQuestions: (id: string, questions: any[]) =>
    api.put(`/groups/${id}/questions`, { questions }),

  toggle: (id: string) =>
    api.patch(`/groups/${id}/toggle`),

  delete: (id: string) =>
    api.delete(`/groups/${id}`)
}

export const statsAPI = {
  get: () =>
    api.get('/stats'),

  getChart: (days: number) =>
    api.get(`/stats/chart?days=${days}`),

  getGroupStats: (groupId: string) =>
    api.get(`/stats/group/${groupId}`)
}

export const integrationsAPI = {
  getSheetsStatus: (groupId?: string) =>
    api.get('/integrations/sheets', { params: { groupId } }),

  getSheetsAuthUrl: (groupId?: string) =>
    api.get('/integrations/sheets/auth-url', { params: { groupId } }),

  configureSheets: (data: any) =>
    api.post('/integrations/sheets/configure', data),

  disconnectSheets: (groupId?: string) =>
    api.delete('/integrations/sheets', { params: { groupId } })
}

export const facebookAPI = {
  getStatus: () =>
    api.get('/facebook/status'),

  getAuthUrl: () =>
    api.get('/facebook/auth-url'),

  getGroups: () =>
    api.get('/facebook/groups'),

  disconnect: () =>
    api.delete('/facebook')
}

export default api
