import { useEffect, useState } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { useAuth } from '@/context/AuthContext'

// This page is used by the extension to complete authentication
export default function ExtensionAuth() {
  const router = useRouter()
  const { user } = useAuth()
  const [status, setStatus] = useState('Checking authentication...')

  useEffect(() => {
    // Check if user is logged in
    const accessToken = localStorage.getItem('accessToken')
    const refreshToken = localStorage.getItem('refreshToken')
    const userData = localStorage.getItem('user')
    
    if (!accessToken || !refreshToken) {
      // Not logged in, redirect to login
      setStatus('Not logged in, redirecting...')
      router.push('/login?source=extension')
      return
    }
    
    setStatus('Sending tokens to extension...')
    
    // Listen for request from content script
    const handleMessage = (event: MessageEvent) => {
      if (event.data.type === 'EXTENSION_REQUEST_TOKENS') {
        console.log('Extension requested tokens, sending...')
        
        // Send tokens to content script via postMessage
        window.postMessage({
          type: 'EXTENSION_AUTH_TOKENS',
          accessToken: accessToken,
          refreshToken: refreshToken,
          user: userData ? JSON.parse(userData) : null
        }, '*')
        
        setStatus('Tokens sent! Closing window...')
      } else if (event.data.type === 'EXTENSION_AUTH_SUCCESS') {
        setStatus('✅ Authentication complete!')
        // Close window after a moment
        setTimeout(() => {
          window.close()
        }, 1000)
      }
    }
    
    window.addEventListener('message', handleMessage)
    
    // Also send tokens immediately (in case content script already requested)
    setTimeout(() => {
      window.postMessage({
        type: 'EXTENSION_AUTH_TOKENS',
        accessToken: accessToken,
        refreshToken: refreshToken,
        user: userData ? JSON.parse(userData) : null
      }, '*')
    }, 1000)
    
    return () => {
      window.removeEventListener('message', handleMessage)
    }
  }, [router])

  return (
    <>
      <Head>
        <title>Completing Authentication - Group Lead Collector</title>
      </Head>
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary-50 to-white">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-600 mx-auto mb-4"></div>
          <h2 className="text-xl font-semibold text-gray-900 mb-2">
            Completing Authentication...
          </h2>
          <p className="text-gray-600">
            This window will close automatically
          </p>
        </div>
      </div>
    </>
  )
}

