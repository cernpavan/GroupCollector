import { useState, useEffect } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { useAuth } from '@/context/AuthContext'
import { integrationsAPI } from '@/lib/api'
import useSWR from 'swr'
import DashboardLayout from '@/components/DashboardLayout'
import LoadingSpinner from '@/components/LoadingSpinner'
import { FiCheckCircle, FiXCircle, FiExternalLink } from 'react-icons/fi'
import toast from 'react-hot-toast'

export default function Integrations() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const { data: sheetsStatus, mutate, isLoading } = useSWR(
    '/integrations/sheets',
    () => integrationsAPI.getSheetsStatus().then(res => res.data)
  )

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [user, authLoading, router])

  useEffect(() => {
    // Check for connection success
    if (router.query.success === 'true') {
      toast.success('Google Sheets connected successfully!')
      mutate()
      router.replace('/integrations', undefined, { shallow: true })
    } else if (router.query.error) {
      toast.error('Failed to connect Google Sheets')
      router.replace('/integrations', undefined, { shallow: true })
    }
  }, [router.query, mutate, router])

  const handleConnectSheets = async () => {
    try {
      const response = await integrationsAPI.getSheetsAuthUrl()
      window.location.href = response.data.authUrl
    } catch (error) {
      toast.error('Failed to start Google Sheets connection')
    }
  }

  const handleDisconnectSheets = async () => {
    if (!confirm('Are you sure you want to disconnect Google Sheets?')) {
      return
    }

    try {
      await integrationsAPI.disconnectSheets()
      toast.success('Google Sheets disconnected')
      mutate()
    } catch (error) {
      toast.error('Failed to disconnect Google Sheets')
    }
  }

  if (authLoading || !user) {
    return (
      <DashboardLayout>
        <LoadingSpinner fullScreen={false} />
      </DashboardLayout>
    )
  }

  return (
    <>
      <Head>
        <title>Integrations - Group Lead Collector</title>
      </Head>

      <DashboardLayout>
        <div className="max-w-4xl">
          <h1 className="text-3xl font-bold mb-2">Integrations</h1>
          <p className="text-gray-600 mb-8">
            Connect your favorite tools to automate your lead management
          </p>

          {isLoading ? (
            <div className="card">
              <LoadingSpinner fullScreen={false} text="Loading integrations..." />
            </div>
          ) : (
          <div className="space-y-6">
            {/* Google Sheets */}
            <div className="card">
              <div className="flex items-start justify-between">
                <div className="flex items-start">
                  <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center mr-4">
                    <svg className="w-6 h-6 text-green-600" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z"/>
                      <path d="M14 2v6h6"/>
                      <path d="M8 13h8"/>
                      <path d="M8 17h8"/>
                      <path d="M8 9h2"/>
                    </svg>
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center mb-2">
                      <h3 className="text-xl font-bold mr-3">Google Sheets</h3>
                      {sheetsStatus?.connected ? (
                        <span className="flex items-center text-green-600 text-sm">
                          <FiCheckCircle className="mr-1" />
                          Connected
                        </span>
                      ) : (
                        <span className="flex items-center text-gray-500 text-sm">
                          <FiXCircle className="mr-1" />
                          Not connected
                        </span>
                      )}
                    </div>
                    <p className="text-gray-600 mb-4">
                      Automatically sync captured leads to Google Sheets in real-time.
                      Perfect for tracking, analysis, and CRM integration.
                    </p>
                    
                    {sheetsStatus?.connected && (
                      <div className="bg-gray-50 p-4 rounded-lg mb-4">
                        <p className="text-sm text-gray-700 mb-2">
                          <strong>Connected Sheet:</strong> {sheetsStatus.sheetName}
                        </p>
                        <a
                          href={`https://docs.google.com/spreadsheets/d/${sheetsStatus.sheetId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary-600 hover:text-primary-700 text-sm inline-flex items-center"
                        >
                          Open in Google Sheets <FiExternalLink className="ml-1" />
                        </a>
                      </div>
                    )}

                    <div className="space-x-3">
                      {sheetsStatus?.connected ? (
                        <>
                          <button
                            onClick={() => router.push('/integrations/sheets/setup')}
                            className="btn btn-secondary"
                          >
                            Configure
                          </button>
                          <button
                            onClick={handleDisconnectSheets}
                            className="btn text-red-600 hover:bg-red-50"
                          >
                            Disconnect
                          </button>
                        </>
                      ) : (
                        <button
                          onClick={handleConnectSheets}
                          className="btn btn-primary"
                        >
                          Connect Google Sheets
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Coming Soon Integrations */}
            <div className="card opacity-60">
              <div className="flex items-start">
                <div className="w-12 h-12 bg-gray-100 rounded-lg flex items-center justify-center mr-4">
                  <svg className="w-6 h-6 text-gray-600" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M20 4H4c-1.1 0-1.99.9-1.99 2L2 18c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
                  </svg>
                </div>
                <div className="flex-1">
                  <div className="flex items-center mb-2">
                    <h3 className="text-xl font-bold mr-3">Email Marketing</h3>
                    <span className="bg-gray-200 text-gray-700 text-xs px-2 py-1 rounded">
                      Coming Soon
                    </span>
                  </div>
                  <p className="text-gray-600">
                    Automatically add new leads to your email marketing campaigns
                    (Mailchimp, ConvertKit, etc.)
                  </p>
                </div>
              </div>
            </div>

            <div className="card opacity-60">
              <div className="flex items-start">
                <div className="w-12 h-12 bg-gray-100 rounded-lg flex items-center justify-center mr-4">
                  <svg className="w-6 h-6 text-gray-600" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z"/>
                  </svg>
                </div>
                <div className="flex-1">
                  <div className="flex items-center mb-2">
                    <h3 className="text-xl font-bold mr-3">CRM Integration</h3>
                    <span className="bg-gray-200 text-gray-700 text-xs px-2 py-1 rounded">
                      Coming Soon
                    </span>
                  </div>
                  <p className="text-gray-600">
                    Sync leads directly to your CRM (HubSpot, Salesforce, Pipedrive, etc.)
                  </p>
                </div>
              </div>
            </div>

            <div className="card opacity-60">
              <div className="flex items-start">
                <div className="w-12 h-12 bg-gray-100 rounded-lg flex items-center justify-center mr-4">
                  <svg className="w-6 h-6 text-gray-600" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M21 3.01H3c-1.1 0-2 .9-2 2V9h2V4.99h18v14.03H3V15H1v4.01c0 1.1.9 1.98 2 1.98h18c1.1 0 2-.88 2-1.98v-14c0-1.11-.9-2-2-2zM11 16l4-4-4-4v3H1v2h10v3z"/>
                  </svg>
                </div>
                <div className="flex-1">
                  <div className="flex items-center mb-2">
                    <h3 className="text-xl font-bold mr-3">Webhooks</h3>
                    <span className="bg-gray-200 text-gray-700 text-xs px-2 py-1 rounded">
                      Coming Soon
                    </span>
                  </div>
                  <p className="text-gray-600">
                    Send lead data to custom webhooks for integration with any tool
                  </p>
                </div>
              </div>
            </div>
          </div>
          )}
        </div>
      </DashboardLayout>
    </>
  )
}






