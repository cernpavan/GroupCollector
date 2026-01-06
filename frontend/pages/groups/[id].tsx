import { useState, useEffect, useMemo } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { useAuth } from '@/context/AuthContext'
import useSWR from 'swr'
import { groupsAPI, leadsAPI, integrationsAPI } from '@/lib/api'
import DashboardLayout from '@/components/DashboardLayout'
import LeadsTable from '@/components/LeadsTable'
import LeadsChart from '@/components/LeadsChart'
import LoadingSpinner from '@/components/LoadingSpinner'
import {
  FiUsers,
  FiSettings,
  FiTrendingUp,
  FiExternalLink,
  FiArrowLeft,
  FiPower,
  FiCheckCircle,
  FiXCircle,
  FiRefreshCw,
  FiClock,
  FiLink,
  FiDownload,
  FiFilter,
  FiCalendar,
  FiMail,
  FiBarChart2
} from 'react-icons/fi'
import toast from 'react-hot-toast'
import Link from 'next/link'
import {
  startOfDay,
  startOfWeek,
  startOfMonth,
  isAfter,
  parseISO,
  format
} from 'date-fns'

interface Group {
  id: string
  name: string
  facebook_group_id: string
  is_active: boolean
  lead_count: number
  last_lead_at: string | null
  last_sync_at: string | null
  questions: any[]
}

interface Lead {
  id: string
  name: string
  email: string | null
  facebook_profile_id: string
  profile_url: string
  group_name: string
  answers: any
  captured_at: string
  synced_to_sheets: boolean
}

interface LeadsData {
  leads: Lead[]
  total: number
}

interface SheetsStatus {
  connected: boolean
  sheetId?: string
  sheetName?: string
}

type DateFilter = 'all' | 'today' | 'week' | 'month'

export default function GroupDetail() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const { id } = router.query
  const [isToggling, setIsToggling] = useState(false)
  const [isConnectingSheets, setIsConnectingSheets] = useState(false)
  const [isDisconnectingSheets, setIsDisconnectingSheets] = useState(false)
  const [dateFilter, setDateFilter] = useState<DateFilter>('all')
  const [isExporting, setIsExporting] = useState(false)

  // Fetch group details
  const {
    data: group,
    error: groupError,
    mutate: mutateGroup,
    isLoading: isLoadingGroup
  } = useSWR<Group>(
    id ? `/groups/${id}` : null,
    () => groupsAPI.getOne(id as string).then((res) => res.data)
  )

  // Fetch leads for this group
  const {
    data: leadsData,
    error: leadsError,
    mutate: mutateLeads,
    isLoading: isLoadingLeads
  } = useSWR<LeadsData>(
    id ? `/groups/${id}/leads` : null,
    () => leadsAPI.getAll({ groupId: id as string }).then((res) => res.data)
  )

  // Fetch Google Sheets status for this specific group
  const {
    data: sheetsStatus,
    error: sheetsError,
    mutate: mutateSheetsStatus,
    isLoading: isLoadingSheets
  } = useSWR<SheetsStatus>(
    id ? `/integrations/sheets/${id}` : null,
    () => integrationsAPI.getSheetsStatus(id as string).then((res) => res.data)
  )

  // Filter leads by date
  const filteredLeads = useMemo(() => {
    if (!leadsData?.leads) return []

    const now = new Date()
    const todayStart = startOfDay(now)
    const weekStart = startOfWeek(now, { weekStartsOn: 1 })
    const monthStart = startOfMonth(now)

    return leadsData.leads.filter((lead) => {
      const leadDate = parseISO(lead.captured_at)

      switch (dateFilter) {
        case 'today':
          return isAfter(leadDate, todayStart) || leadDate.getTime() === todayStart.getTime()
        case 'week':
          return isAfter(leadDate, weekStart) || leadDate.getTime() === weekStart.getTime()
        case 'month':
          return isAfter(leadDate, monthStart) || leadDate.getTime() === monthStart.getTime()
        default:
          return true
      }
    })
  }, [leadsData?.leads, dateFilter])

  // Calculate insights
  const insights = useMemo(() => {
    if (!leadsData?.leads) {
      return {
        total: 0,
        today: 0,
        thisWeek: 0,
        thisMonth: 0,
        withEmail: 0,
        emailRate: 0
      }
    }

    const now = new Date()
    const todayStart = startOfDay(now)
    const weekStart = startOfWeek(now, { weekStartsOn: 1 })
    const monthStart = startOfMonth(now)

    const today = leadsData.leads.filter((lead) => {
      const leadDate = parseISO(lead.captured_at)
      return isAfter(leadDate, todayStart) || leadDate.getTime() === todayStart.getTime()
    }).length

    const thisWeek = leadsData.leads.filter((lead) => {
      const leadDate = parseISO(lead.captured_at)
      return isAfter(leadDate, weekStart) || leadDate.getTime() === weekStart.getTime()
    }).length

    const thisMonth = leadsData.leads.filter((lead) => {
      const leadDate = parseISO(lead.captured_at)
      return isAfter(leadDate, monthStart) || leadDate.getTime() === monthStart.getTime()
    }).length

    const withEmail = leadsData.leads.filter((lead) => lead.email).length
    const emailRate = leadsData.leads.length > 0
      ? Math.round((withEmail / leadsData.leads.length) * 100)
      : 0

    return {
      total: leadsData.leads.length,
      today,
      thisWeek,
      thisMonth,
      withEmail,
      emailRate
    }
  }, [leadsData?.leads])

  // Redirect to login if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [user, authLoading, router])

  // Handle OAuth callback for Sheets connection
  useEffect(() => {
    if (router.query.sheets_success === 'true') {
      toast.success('Google Sheets connected successfully!')
      mutateSheetsStatus()
      router.replace(`/groups/${id}`, undefined, { shallow: true })
    } else if (router.query.sheets_error) {
      toast.error('Failed to connect Google Sheets')
      router.replace(`/groups/${id}`, undefined, { shallow: true })
    }
  }, [router.query, mutateSheetsStatus, id, router])

  // Toggle group active status
  const handleToggleGroup = async () => {
    if (!group || isToggling) return

    setIsToggling(true)
    try {
      await groupsAPI.toggle(group.id)
      await mutateGroup()
      toast.success(`Group ${group.is_active ? 'deactivated' : 'activated'} successfully`)
    } catch (error) {
      toast.error('Failed to toggle group status')
    } finally {
      setIsToggling(false)
    }
  }

  // Connect Google Sheets for this group
  const handleConnectSheets = async () => {
    if (isConnectingSheets) return

    setIsConnectingSheets(true)
    try {
      const response = await integrationsAPI.getSheetsAuthUrl(id as string)
      window.location.href = response.data.authUrl
    } catch (error) {
      toast.error('Failed to start Google Sheets connection')
      setIsConnectingSheets(false)
    }
  }

  // Disconnect Google Sheets for this group
  const handleDisconnectSheets = async () => {
    if (isDisconnectingSheets) return

    if (!confirm('Are you sure you want to disconnect Google Sheets for this group?')) {
      return
    }

    setIsDisconnectingSheets(true)
    try {
      await integrationsAPI.disconnectSheets(id as string)
      await mutateSheetsStatus()
      toast.success('Google Sheets disconnected successfully')
    } catch (error) {
      toast.error('Failed to disconnect Google Sheets')
    } finally {
      setIsDisconnectingSheets(false)
    }
  }

  // Export leads
  const handleExport = async (filter: DateFilter) => {
    setIsExporting(true)
    try {
      const params: any = { groupId: id }

      // Calculate date range based on filter
      const now = new Date()
      if (filter === 'today') {
        params.startDate = format(startOfDay(now), 'yyyy-MM-dd')
      } else if (filter === 'week') {
        params.startDate = format(startOfWeek(now, { weekStartsOn: 1 }), 'yyyy-MM-dd')
      } else if (filter === 'month') {
        params.startDate = format(startOfMonth(now), 'yyyy-MM-dd')
      }

      const response = await leadsAPI.export(params)
      const url = window.URL.createObjectURL(new Blob([response.data]))
      const link = document.createElement('a')
      link.href = url

      const filterLabel = filter === 'all' ? 'all' : filter
      link.setAttribute('download', `leads-${group?.name || 'group'}-${filterLabel}-${Date.now()}.csv`)
      document.body.appendChild(link)
      link.click()
      link.remove()

      toast.success('Leads exported successfully!')
    } catch (error) {
      toast.error('Failed to export leads')
    } finally {
      setIsExporting(false)
    }
  }

  // Format date for display
  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'Never'
    const date = new Date(dateString)
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  // Loading state for auth
  if (authLoading || !user) {
    return (
      <DashboardLayout>
        <LoadingSpinner fullScreen={false} />
      </DashboardLayout>
    )
  }

  // Error state
  if (groupError) {
    return (
      <DashboardLayout>
        <div className="text-center py-12">
          <FiXCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-2xl font-bold text-gray-900 mb-2">Error Loading Group</h2>
          <p className="text-gray-600 mb-6">
            {groupError.response?.status === 404
              ? 'This group could not be found.'
              : 'An error occurred while loading the group.'}
          </p>
          <Link href="/groups" className="btn btn-primary">
            Back to Groups
          </Link>
        </div>
      </DashboardLayout>
    )
  }

  // Loading state for group data
  if (isLoadingGroup || !group) {
    return (
      <DashboardLayout>
        <LoadingSpinner fullScreen={false} text="Loading group details..." />
      </DashboardLayout>
    )
  }

  return (
    <>
      <Head>
        <title>{group.name} - Group Lead Collector</title>
      </Head>

      <DashboardLayout>
        <div className="space-y-6">
          {/* Back Navigation */}
          <Link
            href="/groups"
            className="text-primary-600 hover:text-primary-700 inline-flex items-center gap-2"
          >
            <FiArrowLeft className="w-4 h-4" />
            Back to Groups
          </Link>

          {/* Group Header */}
          <div className="card">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-2">
                  <h1 className="text-3xl font-bold text-gray-900">{group.name}</h1>
                  <span
                    className={`px-3 py-1 text-sm font-medium rounded-full ${
                      group.is_active
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-800'
                    }`}
                  >
                    {group.is_active ? 'Active' : 'Inactive'}
                  </span>
                </div>
                <p className="text-gray-600">Facebook Group ID: {group.facebook_group_id}</p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={handleToggleGroup}
                  disabled={isToggling}
                  className={`btn flex items-center gap-2 ${
                    group.is_active
                      ? 'bg-orange-100 text-orange-700 hover:bg-orange-200'
                      : 'bg-green-100 text-green-700 hover:bg-green-200'
                  }`}
                >
                  {isToggling ? (
                    <FiRefreshCw className="w-5 h-5 animate-spin" />
                  ) : (
                    <FiPower className="w-5 h-5" />
                  )}
                  {group.is_active ? 'Deactivate' : 'Activate'}
                </button>
                <a
                  href={`https://www.facebook.com/groups/${group.facebook_group_id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-secondary flex items-center gap-2"
                >
                  <FiExternalLink className="w-5 h-5" />
                  Open on Facebook
                </a>
              </div>
            </div>
          </div>

          {/* Insights Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
            <div className="card p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                  <FiUsers className="w-5 h-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase">Total</p>
                  <p className="text-xl font-bold text-gray-900">{insights.total}</p>
                </div>
              </div>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                  <FiCalendar className="w-5 h-5 text-green-600" />
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase">Today</p>
                  <p className="text-xl font-bold text-gray-900">{insights.today}</p>
                </div>
              </div>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                  <FiTrendingUp className="w-5 h-5 text-purple-600" />
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase">This Week</p>
                  <p className="text-xl font-bold text-gray-900">{insights.thisWeek}</p>
                </div>
              </div>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-orange-100 rounded-lg flex items-center justify-center">
                  <FiBarChart2 className="w-5 h-5 text-orange-600" />
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase">This Month</p>
                  <p className="text-xl font-bold text-gray-900">{insights.thisMonth}</p>
                </div>
              </div>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-teal-100 rounded-lg flex items-center justify-center">
                  <FiMail className="w-5 h-5 text-teal-600" />
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase">With Email</p>
                  <p className="text-xl font-bold text-gray-900">{insights.withEmail}</p>
                </div>
              </div>
            </div>
            <div className="card p-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-indigo-100 rounded-lg flex items-center justify-center">
                  <FiCheckCircle className="w-5 h-5 text-indigo-600" />
                </div>
                <div>
                  <p className="text-xs text-gray-500 uppercase">Email Rate</p>
                  <p className="text-xl font-bold text-gray-900">{insights.emailRate}%</p>
                </div>
              </div>
            </div>
          </div>

          {/* Chart Section */}
          {leadsData?.leads && leadsData.leads.length > 0 && (
            <div className="card">
              <LeadsChart
                leads={leadsData.leads}
                days={7}
                chartType="bar"
                title="Leads Captured (Last 7 Days)"
              />
            </div>
          )}

          {/* Google Sheets Integration Section */}
          <div className="card">
            <div className="flex items-start justify-between">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 bg-green-100 rounded-lg flex items-center justify-center flex-shrink-0">
                  <svg
                    className="w-6 h-6 text-green-600"
                    fill="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" />
                    <path d="M14 2v6h6" />
                    <path d="M8 13h8" />
                    <path d="M8 17h8" />
                    <path d="M8 9h2" />
                  </svg>
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <h2 className="text-xl font-bold text-gray-900">Google Sheets</h2>
                    {isLoadingSheets ? (
                      <span className="flex items-center text-gray-500 text-sm">
                        <FiRefreshCw className="mr-1 animate-spin" />
                        Loading...
                      </span>
                    ) : sheetsStatus?.connected ? (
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
                    Automatically sync leads from this group to Google Sheets in real-time.
                  </p>

                  {sheetsStatus?.connected && sheetsStatus.sheetId && (
                    <div className="bg-gray-50 p-4 rounded-lg mb-4">
                      <p className="text-sm text-gray-700 mb-2">
                        <strong>Connected Sheet:</strong> {sheetsStatus.sheetName || 'Untitled'}
                      </p>
                      <a
                        href={`https://docs.google.com/spreadsheets/d/${sheetsStatus.sheetId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary-600 hover:text-primary-700 text-sm inline-flex items-center"
                      >
                        <FiLink className="mr-1" />
                        Open in Google Sheets
                        <FiExternalLink className="ml-1 w-3 h-3" />
                      </a>
                    </div>
                  )}

                  <div className="flex gap-3">
                    {sheetsStatus?.connected ? (
                      <button
                        onClick={handleDisconnectSheets}
                        disabled={isDisconnectingSheets}
                        className="btn text-red-600 hover:bg-red-50 border border-red-200 flex items-center gap-2"
                      >
                        {isDisconnectingSheets ? (
                          <FiRefreshCw className="w-4 h-4 animate-spin" />
                        ) : (
                          <FiXCircle className="w-4 h-4" />
                        )}
                        Disconnect
                      </button>
                    ) : (
                      <button
                        onClick={handleConnectSheets}
                        disabled={isConnectingSheets}
                        className="btn btn-primary flex items-center gap-2"
                      >
                        {isConnectingSheets ? (
                          <FiRefreshCw className="w-4 h-4 animate-spin" />
                        ) : (
                          <FiLink className="w-4 h-4" />
                        )}
                        Connect Google Sheets
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Leads Table with Filters */}
          <div className="card">
            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-6">
              <h2 className="text-2xl font-bold text-gray-900">Leads</h2>

              <div className="flex flex-wrap gap-3">
                {/* Date Filter */}
                <div className="flex items-center gap-2">
                  <FiFilter className="w-4 h-4 text-gray-500" />
                  <select
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value as DateFilter)}
                    className="input py-2"
                  >
                    <option value="all">All Time</option>
                    <option value="today">Today</option>
                    <option value="week">This Week</option>
                    <option value="month">This Month</option>
                  </select>
                </div>

                {/* Export Dropdown */}
                <div className="relative group">
                  <button
                    disabled={isExporting}
                    className="btn btn-secondary flex items-center gap-2"
                  >
                    {isExporting ? (
                      <FiRefreshCw className="w-4 h-4 animate-spin" />
                    ) : (
                      <FiDownload className="w-4 h-4" />
                    )}
                    Export CSV
                  </button>
                  <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg shadow-lg border border-gray-200 py-1 z-10 hidden group-hover:block">
                    <button
                      onClick={() => handleExport('today')}
                      className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2"
                    >
                      <FiCalendar className="w-4 h-4" />
                      Today's Leads
                    </button>
                    <button
                      onClick={() => handleExport('week')}
                      className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2"
                    >
                      <FiCalendar className="w-4 h-4" />
                      This Week
                    </button>
                    <button
                      onClick={() => handleExport('month')}
                      className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2"
                    >
                      <FiCalendar className="w-4 h-4" />
                      This Month
                    </button>
                    <hr className="my-1" />
                    <button
                      onClick={() => handleExport('all')}
                      className="w-full px-4 py-2 text-left text-sm hover:bg-gray-50 flex items-center gap-2"
                    >
                      <FiDownload className="w-4 h-4" />
                      All Leads
                    </button>
                  </div>
                </div>

                {/* Refresh Button */}
                <button
                  onClick={() => mutateLeads()}
                  className="btn btn-secondary text-sm flex items-center gap-2"
                >
                  <FiRefreshCw className="w-4 h-4" />
                  Refresh
                </button>
              </div>
            </div>

            {/* Filter Info */}
            {dateFilter !== 'all' && (
              <div className="mb-4 p-3 bg-blue-50 rounded-lg flex items-center justify-between">
                <span className="text-sm text-blue-700">
                  Showing leads from{' '}
                  <strong>
                    {dateFilter === 'today' && 'today'}
                    {dateFilter === 'week' && 'this week'}
                    {dateFilter === 'month' && 'this month'}
                  </strong>
                  {' '}({filteredLeads.length} leads)
                </span>
                <button
                  onClick={() => setDateFilter('all')}
                  className="text-sm text-blue-600 hover:text-blue-800"
                >
                  Clear filter
                </button>
              </div>
            )}

            {isLoadingLeads ? (
              <LoadingSpinner fullScreen={false} text="Loading leads..." />
            ) : leadsError ? (
              <div className="text-center py-8">
                <FiXCircle className="w-12 h-12 text-red-400 mx-auto mb-3" />
                <p className="text-gray-600">Failed to load leads. Please try again.</p>
                <button
                  onClick={() => mutateLeads()}
                  className="btn btn-secondary mt-4"
                >
                  Retry
                </button>
              </div>
            ) : filteredLeads.length > 0 ? (
              <LeadsTable
                leads={filteredLeads}
                total={leadsData?.total || 0}
                onRefresh={() => mutateLeads()}
                showGroupColumn={false}
              />
            ) : (
              <div className="text-center py-8">
                <FiUsers className="w-12 h-12 text-gray-400 mx-auto mb-3" />
                <p className="text-gray-600">
                  {dateFilter === 'all'
                    ? 'No leads captured yet for this group.'
                    : `No leads captured ${dateFilter === 'today' ? 'today' : dateFilter === 'week' ? 'this week' : 'this month'}.`}
                </p>
              </div>
            )}
          </div>

          {/* Question Mappings */}
          {group.questions && group.questions.length > 0 && (
            <div className="card">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-bold text-gray-900">Question Mappings</h2>
                <Link
                  href={`/groups/${id}/settings`}
                  className="btn btn-secondary text-sm flex items-center gap-2"
                >
                  <FiSettings className="w-4 h-4" />
                  Edit Mappings
                </Link>
              </div>
              <div className="space-y-2">
                {group.questions.map((q: any, index: number) => (
                  <div
                    key={q.id || index}
                    className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
                  >
                    <div>
                      <p className="font-medium text-gray-900">{q.question_text}</p>
                      <p className="text-sm text-gray-500">
                        Field: <span className="font-mono">{q.field_name}</span>
                      </p>
                    </div>
                    <span className="text-sm text-gray-500 bg-white px-2 py-1 rounded">
                      #{index + 1}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </DashboardLayout>
    </>
  )
}
