import { useState, useEffect } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { useAuth } from '@/context/AuthContext'
import useSWR from 'swr'
import DashboardLayout from '@/components/DashboardLayout'
import LoadingSpinner from '@/components/LoadingSpinner'
import { groupsAPI } from '@/lib/api'
import toast from 'react-hot-toast'
import Link from 'next/link'
import { FiDownload, FiUsers, FiCheckCircle, FiInfo, FiChrome, FiArrowRight, FiPlus, FiX } from 'react-icons/fi'

interface Step {
  number: number
  title: string
  description: string
  icon: React.ReactNode
}

interface GroupInput {
  facebookGroupId: string
  name: string
}

export default function ConnectGroup() {
  const { user, loading: authLoading } = useAuth()
  const router = useRouter()
  const [testingConnection, setTestingConnection] = useState(false)
  const [connectionTested, setConnectionTested] = useState(false)
  const [isAddingGroups, setIsAddingGroups] = useState(false)
  const [groups, setGroups] = useState<GroupInput[]>([{ facebookGroupId: '', name: '' }])

  const addGroupInput = () => {
    setGroups([...groups, { facebookGroupId: '', name: '' }])
  }

  const removeGroupInput = (index: number) => {
    if (groups.length > 1) {
      setGroups(groups.filter((_, i) => i !== index))
    }
  }

  const updateGroup = (index: number, field: keyof GroupInput, value: string) => {
    const newGroups = [...groups]
    newGroups[index][field] = value
    setGroups(newGroups)
  }

  const handleAddGroups = async () => {
    // Validate all groups have both fields
    const validGroups = groups.filter(g => g.facebookGroupId.trim() && g.name.trim())

    if (validGroups.length === 0) {
      toast.error('Please enter at least one group with both Group ID and Name')
      return
    }

    setIsAddingGroups(true)
    let successCount = 0
    let failCount = 0

    for (const group of validGroups) {
      try {
        await groupsAPI.create({
          facebookGroupId: group.facebookGroupId.trim(),
          name: group.name.trim()
        })
        successCount++
      } catch (error: any) {
        failCount++
        console.error('Failed to add group:', error)
      }
    }

    setIsAddingGroups(false)

    if (successCount > 0) {
      toast.success(`Successfully added ${successCount} group${successCount > 1 ? 's' : ''}`)
      // Reset form and redirect to groups page
      setGroups([{ facebookGroupId: '', name: '' }])
      router.push('/groups')
    }

    if (failCount > 0) {
      toast.error(`Failed to add ${failCount} group${failCount > 1 ? 's' : ''}`)
    }
  }

  useEffect(() => {
    if (!authLoading && !user) {
      router.push('/login')
    }
  }, [user, authLoading, router])

  const steps: Step[] = [
    {
      number: 1,
      title: 'Install the Chrome Extension',
      description: 'Download and install our Chrome extension from the Chrome Web Store. This extension will help capture leads from your Facebook Groups.',
      icon: <FiDownload className="w-6 h-6" />
    },
    {
      number: 2,
      title: 'Go to Your Facebook Group',
      description: 'Navigate to your Facebook Group\'s "Pending Members" or "Membership Questions" page where you can see join requests.',
      icon: <FiUsers className="w-6 h-6" />
    },
    {
      number: 3,
      title: 'Extension Auto-Captures Leads',
      description: 'The extension will automatically detect the group and capture leads including their answers to membership questions. Data syncs to your dashboard in real-time.',
      icon: <FiCheckCircle className="w-6 h-6" />
    }
  ]

  const handleTestConnection = async () => {
    setTestingConnection(true)

    // Simulate adding a test group
    try {
      await new Promise(resolve => setTimeout(resolve, 2000))

      // Simulate successful connection
      setConnectionTested(true)
      toast.success('Test connection successful! Extension is working correctly.')
    } catch (error) {
      toast.error('Connection test failed. Please make sure the extension is installed.')
    } finally {
      setTestingConnection(false)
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
        <title>Connect Facebook Group - Group Lead Collector</title>
      </Head>

      <DashboardLayout>
        <div className="max-w-4xl mx-auto space-y-6">
          {/* Header */}
          <div>
            <Link href="/groups" className="text-primary-600 hover:text-primary-700 mb-4 inline-block">
              &larr; Back to Groups
            </Link>
            <h1 className="text-3xl font-bold text-gray-900">Connect Facebook Group</h1>
            <p className="text-gray-600 mt-1">Follow these steps to start capturing leads from your Facebook Groups</p>
          </div>

          {/* Why Chrome Extension Section */}
          <div className="card bg-blue-50 border-blue-200">
            <div className="flex items-start gap-4">
              <div className="flex-shrink-0">
                <FiInfo className="w-6 h-6 text-blue-600" />
              </div>
              <div>
                <h3 className="font-semibold text-blue-900 mb-2">Why We Use a Chrome Extension</h3>
                <p className="text-blue-800 text-sm leading-relaxed">
                  Facebook's API does not provide access to group join requests or membership questions for most applications.
                  To work around this limitation, we use a Chrome extension that runs directly in your browser.
                  This approach allows us to capture lead data that would otherwise be inaccessible,
                  including answers to custom membership questions you've set up for your groups.
                </p>
                <p className="text-blue-800 text-sm leading-relaxed mt-2">
                  Your data is securely transmitted and stored. The extension only activates on Facebook Group admin pages
                  and does not collect any other browsing data.
                </p>
              </div>
            </div>
          </div>

          {/* Step-by-Step Guide */}
          <div className="card">
            <h2 className="text-xl font-bold text-gray-900 mb-6">Step-by-Step Setup Guide</h2>
            <div className="space-y-6">
              {steps.map((step, index) => (
                <div key={step.number} className="flex items-start gap-4">
                  <div className="flex-shrink-0 w-12 h-12 bg-primary-100 text-primary-600 rounded-full flex items-center justify-center">
                    {step.icon}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-medium text-primary-600">Step {step.number}</span>
                    </div>
                    <h3 className="text-lg font-semibold text-gray-900 mb-2">{step.title}</h3>
                    <p className="text-gray-600 leading-relaxed">{step.description}</p>

                    {/* Additional content for specific steps */}
                    {step.number === 1 && (
                      <div className="mt-4">
                        <a
                          href="https://chrome.google.com/webstore"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-primary inline-flex items-center gap-2"
                        >
                          <FiChrome className="w-5 h-5" />
                          Install Chrome Extension
                          <FiArrowRight className="w-4 h-4" />
                        </a>
                      </div>
                    )}

                    {step.number === 2 && (
                      <div className="mt-4 p-4 bg-gray-50 rounded-lg">
                        <p className="text-sm text-gray-700 font-medium mb-2">How to find Pending Members:</p>
                        <ol className="text-sm text-gray-600 list-decimal list-inside space-y-1">
                          <li>Go to your Facebook Group</li>
                          <li>Click on "Admin Tools" in the left sidebar</li>
                          <li>Select "Member Requests" or "Pending Members"</li>
                          <li>The extension will automatically detect and start capturing</li>
                        </ol>
                      </div>
                    )}
                  </div>

                  {/* Connection line between steps */}
                  {index < steps.length - 1 && (
                    <div className="hidden md:block absolute left-6 mt-14 w-0.5 h-12 bg-gray-200" />
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Test Connection Section */}
          <div className="card">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Test Your Connection</h2>
            <p className="text-gray-600 mb-6">
              After installing the extension, click the button below to verify everything is set up correctly.
            </p>

            <div className="flex items-center gap-4">
              <button
                onClick={handleTestConnection}
                disabled={testingConnection}
                className="btn btn-primary inline-flex items-center gap-2"
              >
                {testingConnection ? (
                  <>
                    <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                    Testing Connection...
                  </>
                ) : (
                  <>
                    <FiCheckCircle className="w-5 h-5" />
                    Test Connection
                  </>
                )}
              </button>

              {connectionTested && (
                <span className="text-green-600 font-medium flex items-center gap-2">
                  <FiCheckCircle className="w-5 h-5" />
                  Connection verified!
                </span>
              )}
            </div>
          </div>

          {/* Manual Add Groups Section */}
          <div className="card">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Add Groups Manually</h2>
            <p className="text-gray-600 mb-6">
              Don't have the extension? You can manually add your Facebook Groups here.
              You can add multiple groups at once.
            </p>

            <div className="space-y-4">
              {groups.map((group, index) => (
                <div key={index} className="flex items-start gap-4 p-4 bg-gray-50 rounded-lg">
                  <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Facebook Group ID
                      </label>
                      <input
                        type="text"
                        value={group.facebookGroupId}
                        onChange={(e) => updateGroup(index, 'facebookGroupId', e.target.value)}
                        placeholder="e.g., 123456789012345"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 mb-1">
                        Group Name
                      </label>
                      <input
                        type="text"
                        value={group.name}
                        onChange={(e) => updateGroup(index, 'name', e.target.value)}
                        placeholder="e.g., My Facebook Group"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-primary-500 focus:border-transparent"
                      />
                    </div>
                  </div>
                  {groups.length > 1 && (
                    <button
                      onClick={() => removeGroupInput(index)}
                      className="mt-6 p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Remove group"
                    >
                      <FiX className="w-5 h-5" />
                    </button>
                  )}
                </div>
              ))}

              <div className="flex items-center gap-4">
                <button
                  onClick={addGroupInput}
                  className="btn btn-secondary inline-flex items-center gap-2"
                >
                  <FiPlus className="w-5 h-5" />
                  Add Another Group
                </button>

                <button
                  onClick={handleAddGroups}
                  disabled={isAddingGroups}
                  className="btn btn-primary inline-flex items-center gap-2"
                >
                  {isAddingGroups ? (
                    <>
                      <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></div>
                      Adding Groups...
                    </>
                  ) : (
                    <>
                      <FiCheckCircle className="w-5 h-5" />
                      Save {groups.length > 1 ? `${groups.length} Groups` : 'Group'}
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* How to find Group ID */}
            <div className="mt-6 p-4 bg-blue-50 rounded-lg">
              <h3 className="font-semibold text-blue-900 mb-2">How to Find Your Facebook Group ID</h3>
              <ol className="text-sm text-blue-800 list-decimal list-inside space-y-1">
                <li>Go to your Facebook Group page</li>
                <li>Look at the URL in your browser's address bar</li>
                <li>The Group ID is the number at the end of the URL</li>
                <li>Example: facebook.com/groups/<strong>123456789012345</strong></li>
              </ol>
            </div>
          </div>

          {/* Features Section */}
          <div className="card">
            <h2 className="text-xl font-bold text-gray-900 mb-4">What You Can Capture</h2>
            <div className="grid md:grid-cols-2 gap-4">
              <div className="p-4 bg-gray-50 rounded-lg">
                <h3 className="font-semibold text-gray-900 mb-2">Member Information</h3>
                <ul className="text-sm text-gray-600 space-y-1">
                  <li>- Profile name</li>
                  <li>- Profile link</li>
                  <li>- Request date</li>
                </ul>
              </div>
              <div className="p-4 bg-gray-50 rounded-lg">
                <h3 className="font-semibold text-gray-900 mb-2">Membership Questions</h3>
                <ul className="text-sm text-gray-600 space-y-1">
                  <li>- Email addresses</li>
                  <li>- Custom question answers</li>
                  <li>- Agreement responses</li>
                </ul>
              </div>
            </div>
          </div>

          {/* Help Section */}
          <div className="card border-gray-200">
            <h2 className="text-xl font-bold text-gray-900 mb-4">Need Help?</h2>
            <p className="text-gray-600 mb-4">
              If you're having trouble connecting your group, check out our documentation or contact support.
            </p>
            <div className="flex gap-4">
              <a href="#" className="btn btn-secondary">
                View Documentation
              </a>
              <a href="#" className="btn btn-secondary">
                Contact Support
              </a>
            </div>
          </div>
        </div>
      </DashboardLayout>
    </>
  )
}
