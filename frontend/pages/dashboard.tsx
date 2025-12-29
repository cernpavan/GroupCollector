import { useEffect, useState } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { useAuth } from '@/context/AuthContext'
import useSWR from 'swr'
import { statsAPI, leadsAPI, groupsAPI } from '@/lib/api'
import { FiUsers, FiTrendingUp, FiPlus, FiExternalLink, FiArrowRight } from 'react-icons/fi'
import DashboardLayout from '@/components/DashboardLayout'
import LoadingSpinner from '@/components/LoadingSpinner'
import LeadsTable from '@/components/LeadsTable'
import StatsCard from '@/components/StatsCard'
import toast from 'react-hot-toast'
import Link from 'next/link'

export default function Dashboard() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const [selectedGroup, setSelectedGroup] = useState<string>('all')

  const { data: stats } = useSWR('/stats', () => statsAPI.get().then(res => res.data))
  const { data: groups } = useSWR('/groups', () => groupsAPI.getAll().then(res => res.data))
  const { data: leadsData, mutate: mutateLeads } = useSWR(
    `/leads?groupId=${selectedGroup !== 'all' ? selectedGroup : ''}`,
    () => leadsAPI.getAll({ groupId: selectedGroup !== 'all' ? selectedGroup : undefined }).then(res => res.data)
  )

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [user, authLoading, router])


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
        <title>Dashboard - Group Lead Collector</title>
      </Head>

      <DashboardLayout>
        <div className="space-y-6">
          {/* Welcome Section */}
          <div className="card bg-gradient-to-r from-primary-50 to-blue-50 border-primary-200">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-gray-900 mb-1">
                  Welcome back, {user?.name || 'User'}! 👋
                </h1>
                <p className="text-gray-600">
                  Here's what's happening with your lead capture
                </p>
              </div>
              {(!groups || groups.length === 0) && (
                <Link href="/groups/connect" className="btn btn-primary flex items-center gap-2">
                  <FiPlus className="w-5 h-5" />
                  Connect Your First Group
                </Link>
              )}
            </div>
          </div>

          {/* Stats Grid */}
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-semibold text-gray-900">Overview</h2>
              {stats && (
                <span className="text-sm text-gray-500">
                  Total Leads: <span className="font-semibold text-gray-900">{stats.total || 0}</span>
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <StatsCard
                title="Today"
                value={stats?.today || 0}
                icon={<FiTrendingUp />}
                color="blue"
              />
              <StatsCard
                title="This Week"
                value={stats?.week || 0}
                icon={<FiTrendingUp />}
                color="green"
              />
              <StatsCard
                title="This Month"
                value={stats?.month || 0}
                icon={<FiTrendingUp />}
                color="purple"
              />
              <StatsCard
                title="Active Groups"
                value={stats?.groups || 0}
                icon={<FiUsers />}
                color="orange"
              />
            </div>
          </div>

          {/* Groups Quick View */}
          {groups && groups.length > 0 && (
            <div className="card">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-xl font-semibold text-gray-900">Your Groups</h2>
                <Link href="/groups" className="text-primary-600 hover:text-primary-700 text-sm font-medium flex items-center gap-1">
                  View All <FiArrowRight className="w-4 h-4" />
                </Link>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {groups.slice(0, 3).map((group: any) => (
                  <Link
                    key={group.id}
                    href={`/groups/${group.id}`}
                    className="p-4 border border-gray-200 rounded-lg hover:border-primary-300 hover:shadow-md transition-all"
                  >
                    <div className="flex items-start justify-between mb-2">
                      <h3 className="font-semibold text-gray-900 truncate flex-1">{group.name}</h3>
                      <span
                        className={`ml-2 px-2 py-1 text-xs font-medium rounded-full ${
                          group.is_active
                            ? 'bg-green-100 text-green-800'
                            : 'bg-gray-100 text-gray-800'
                        }`}
                      >
                        {group.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-sm text-gray-600">
                      <span>{group.lead_count || 0} leads</span>
                      {group.last_lead_at && (
                        <span className="text-xs">
                          {new Date(group.last_lead_at).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </Link>
                ))}
              </div>
              {groups.length > 3 && (
                <div className="mt-4 text-center">
                  <Link href="/groups" className="text-primary-600 hover:text-primary-700 text-sm font-medium">
                    View {groups.length - 3} more group{groups.length - 3 !== 1 ? 's' : ''} →
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* Leads Section */}
          <div className="card">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-2xl font-bold">Recent Leads</h2>
              <div className="flex gap-3">
                <select
                  value={selectedGroup}
                  onChange={(e) => setSelectedGroup(e.target.value)}
                  className="input"
                >
                  <option value="all">All Groups</option>
                  {groups?.map((group: any) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
                <button
                  onClick={async () => {
                    try {
                      const response = await leadsAPI.export({
                        groupId: selectedGroup !== 'all' ? selectedGroup : undefined
                      })
                      const url = window.URL.createObjectURL(new Blob([response.data]))
                      const link = document.createElement('a')
                      link.href = url
                      link.setAttribute('download', `leads-${Date.now()}.csv`)
                      document.body.appendChild(link)
                      link.click()
                      link.remove()
                      toast.success('Leads exported successfully!')
                    } catch (error) {
                      toast.error('Failed to export leads')
                    }
                  }}
                  className="btn btn-secondary"
                >
                  Export CSV
                </button>
              </div>
            </div>

            {leadsData && (
              <LeadsTable
                leads={leadsData.leads}
                total={leadsData.total}
                onRefresh={() => mutateLeads()}
              />
            )}
          </div>

          {/* Quick Actions */}
          {(!groups || groups.length === 0) && (
            <div className="card text-center py-12">
              <FiUsers className="w-16 h-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-xl font-bold mb-2">No Groups Connected</h3>
              <p className="text-gray-600 mb-6">
                Connect your first Facebook Group to start capturing leads
              </p>
              <button
                onClick={() => router.push('/groups/connect')}
                className="btn btn-primary"
              >
                Connect Facebook Group
              </button>
            </div>
          )}
        </div>
      </DashboardLayout>
    </>
  )
}






