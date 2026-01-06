import React, { createContext, useContext, useState, useEffect } from 'react'
import { useRouter } from 'next/router'
import axios from 'axios'

interface User {
  id: string
  email: string
  name: string
}

interface AuthContextType {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (email: string, password: string, name: string) => Promise<void>
  loginWithGoogle: () => Promise<void>
  loginWithApple: () => Promise<void>
  logout: () => void
  refreshAuth: () => Promise<void>
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType)

export function useAuth() {
  return useContext(AuthContext)
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  const API_URL = process.env.NEXT_PUBLIC_API_URL

  useEffect(() => {
    // Check if user is logged in
    const token = localStorage.getItem('accessToken')
    if (token) {
      refreshAuth()
    } else {
      setLoading(false)
    }
  }, [])

  const login = async (email: string, password: string) => {
    try {
      const response = await axios.post(`${API_URL}/auth/login`, {
        email,
        password
      }, {
        withCredentials: false // We're using JWT tokens, not cookies
      })

      const { user, accessToken, refreshToken } = response.data

      // Store tokens and user data
      localStorage.setItem('accessToken', accessToken)
      localStorage.setItem('refreshToken', refreshToken)
      localStorage.setItem('user', JSON.stringify(user))

      setUser(user)
      router.push('/dashboard')
    } catch (error: any) {
      throw new Error(error.response?.data?.error || 'Login failed')
    }
  }

  const register = async (email: string, password: string, name: string) => {
    try {
      const response = await axios.post(`${API_URL}/auth/register`, {
        email,
        password,
        name
      }, {
        withCredentials: false // We're using JWT tokens, not cookies
      })

      const { user, accessToken, refreshToken } = response.data

      // Store tokens and user data
      localStorage.setItem('accessToken', accessToken)
      localStorage.setItem('refreshToken', refreshToken)
      localStorage.setItem('user', JSON.stringify(user))

      setUser(user)
      
      // Redirect to dashboard
      router.push('/dashboard')
    } catch (error: any) {
      throw new Error(error.response?.data?.error || 'Registration failed')
    }
  }

  const logout = () => {
    localStorage.removeItem('accessToken')
    localStorage.removeItem('refreshToken')
    localStorage.removeItem('user')
    setUser(null)
    router.push('/login')
  }

  const refreshAuth = async () => {
    try {
      const token = localStorage.getItem('accessToken')
      if (!token) {
        setLoading(false)
        return
      }

      // Verify token by fetching user data
      const response = await axios.get(`${API_URL}/stats`, {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      // If successful, user is authenticated
      // In a real app, you'd fetch user data from a separate endpoint
      const storedUser = localStorage.getItem('user')
      if (storedUser) {
        setUser(JSON.parse(storedUser))
      }

      setLoading(false)
    } catch (error) {
      // Token invalid, try refresh
      try {
        const refreshToken = localStorage.getItem('refreshToken')
        if (refreshToken) {
          const response = await axios.post(`${API_URL}/auth/refresh`, {
            refreshToken
          })

          const { accessToken } = response.data
          localStorage.setItem('accessToken', accessToken)

          await refreshAuth()
        } else {
          logout()
        }
      } catch (refreshError) {
        logout()
      }
      setLoading(false)
    }
  }

  // Demo social login - Google
  const loginWithGoogle = async () => {
    // Simulate Google OAuth flow with demo data
    const demoUser: User = {
      id: 'google_demo_' + Date.now(),
      email: 'demo.user@gmail.com',
      name: 'Demo Google User'
    }

    // Generate demo tokens
    const demoAccessToken = 'demo_google_access_' + Date.now()
    const demoRefreshToken = 'demo_google_refresh_' + Date.now()

    // Store tokens and user data
    localStorage.setItem('accessToken', demoAccessToken)
    localStorage.setItem('refreshToken', demoRefreshToken)
    localStorage.setItem('user', JSON.stringify(demoUser))
    localStorage.setItem('authProvider', 'google')

    setUser(demoUser)
    router.push('/dashboard')
  }

  // Demo social login - Apple
  const loginWithApple = async () => {
    // Simulate Apple OAuth flow with demo data
    const demoUser: User = {
      id: 'apple_demo_' + Date.now(),
      email: 'demo.user@icloud.com',
      name: 'Demo Apple User'
    }

    // Generate demo tokens
    const demoAccessToken = 'demo_apple_access_' + Date.now()
    const demoRefreshToken = 'demo_apple_refresh_' + Date.now()

    // Store tokens and user data
    localStorage.setItem('accessToken', demoAccessToken)
    localStorage.setItem('refreshToken', demoRefreshToken)
    localStorage.setItem('user', JSON.stringify(demoUser))
    localStorage.setItem('authProvider', 'apple')

    setUser(demoUser)
    router.push('/dashboard')
  }

  const value = {
    user,
    loading,
    login,
    register,
    loginWithGoogle,
    loginWithApple,
    logout,
    refreshAuth
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}






