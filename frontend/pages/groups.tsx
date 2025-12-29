import { useState, useEffect } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { useAuth } from '@/context/AuthContext'
import useSWR from 'swr'
import { groupsAPI, statsAPI } from '@/lib/api'
import DashboardLayout from '@/components/DashboardLayout'
import LoadingSpinner from '@/components/LoadingSpinner'
import { FiUsers, FiPlus, FiSettings, FiTrash2, FiPower, FiExternalLink, FiTrendingUp } from 'react-icons/fi'
import toast from 'react-hot-toast'
import Link from 'next/link'

export default function Groups() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const { data: groups, mutate } = useSWR('/groups', () => groupsAPI.getAll().then(res => res.data))
  const { data: stats } = useSWR('/stats', () => statsAPI.get().then(res => res.data))

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [user, authLoading, router])

  const handleToggleGroup = async (groupId: string, currentStatus: boolean) => {
    try {
      await groupsAPI.toggle(groupId)
      mutate()
      toast.success(`Group ${currentStatus ? 'deactivated' : 'activated'}`)
    } catch (error) {
      toast.error('Failed to toggle group')
    }
  }

  const handleDeleteGroup = async (groupId: string, groupName: string) => {
    if (!confirm(`Are you sure you want to delete "${groupName}"? This will also delete all associated leads.`)) {
      return
    }

    try {
      await groupsAPI.delete(groupId)
      mutate()
      toast.success('Group deleted successfully')
    } catch (error) {
      toast.error('Failed to delete group')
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
        <title>Groups - Group Lead Collector</title>
      </Head>

      <DashboardLayout>
        <div className="space-y-6">
          {/* Header */}
          <div className="flex justify-between items-center">
            <div>
              <h1 className="text-3xl font-bold text-gray-900">Facebook Groups</h1>
              <p className="text-gray-600 mt-1">Manage your connected Facebook Groups</p>
            </div>
            <Link href="/groups/connect" className="btn btn-primary flex items-center gap-2">
              <FiPlus className="w-5 h-5" />
              Connect Group
            </Link>
          </div>

          {/* Stats Summary */}
          {stats && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="card">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-600">Total Groups</p>
                    <p className="text-2xl font-bold text-gray-900">{stats.groups || 0}</p>
                  </div>
                  <FiUsers className="w-8 h-8 text-primary-500" />
                </div>
              </div>
              <div className="card">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-600">Total Leads</p>
                    <p className="text-2xl font-bold text-gray-900">{stats.total || 0}</p>
                  </div>
                  <FiTrendingUp className="w-8 h-8 text-green-500" />
                </div>
              </div>
              <div className="card">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-gray-600">This Month</p>
                    <p className="text-2xl font-bold text-gray-900">{stats.month || 0}</p>
                  </div>
                  <FiTrendingUp className="w-8 h-8 text-blue-500" />
                </div>
              </div>
            </div>
          )}

          {/* Groups List */}
          {!groups || groups.length === 0 ? (
            <div className="card text-center py-12">
              <FiUsers className="w-16 h-16 text-gray-400 mx-auto mb-4" />
              <h3 className="text-xl font-bold mb-2">No Groups Connected</h3>
              <p className="text-gray-600 mb-6">
                Connect your first Facebook Group to start capturing leads automatically
              </p>
              <Link href="/groups/connect" className="btn btn-primary inline-flex items-center gap-2">
                <FiPlus className="w-5 h-5" />
                Connect Your First Group
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {groups.map((group: any) => (
                <div key={group.id} className="card hover:shadow-lg transition-shadow">
                  <div className="flex items-start justify-between mb-4">
                    <div className="flex-1">
                      <h3 className="text-lg font-semibold text-gray-900 mb-1">{group.name}</h3>
                      <p className="text-sm text-gray-500">Facebook Group ID: {group.facebook_group_id}</p>
                    </div>
                    <span
                      className={`px-2 py-1 text-xs font-medium rounded-full ${
                        group.is_active
                          ? 'bg-green-100 text-green-800'
                          : 'bg-gray-100 text-gray-800'
                      }`}
                    >
                      {group.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>

                  <div className="space-y-2 mb-4">
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-gray-600">Leads Captured</span>
                      <span className="font-semibold text-gray-900">{group.lead_count || 0}</span>
                    </div>
                    {group.last_lead_at && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-gray-600">Last Lead</span>
                        <span className="text-gray-900">
                          {new Date(group.last_lead_at).toLocaleDateString()}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex gap-2 pt-4 border-t border-gray-200">
                    <Link
                      href={`/groups/${group.id}`}
                      className="flex-1 btn btn-secondary text-sm flex items-center justify-center gap-2"
                    >
                      <FiSettings className="w-4 h-4" />
                      View Details
                    </Link>
                    <button
                      onClick={() => handleToggleGroup(group.id, group.is_active)}
                      className="btn btn-secondary text-sm px-3"
                      title={group.is_active ? 'Deactivate' : 'Activate'}
                    >
                      <FiPower className={`w-4 h-4 ${group.is_active ? 'text-green-600' : 'text-gray-400'}`} />
                    </button>
                    <button
                      onClick={() => handleDeleteGroup(group.id, group.name)}
                      className="btn btn-secondary text-sm px-3 text-red-600 hover:bg-red-50"
                      title="Delete"
                    >
                      <FiTrash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </DashboardLayout>
    </>
  )
}

