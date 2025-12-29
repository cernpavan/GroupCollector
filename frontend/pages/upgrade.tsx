import { useEffect } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { FiCheckCircle } from 'react-icons/fi'

export default function Upgrade() {
  const router = useRouter()

  useEffect(() => {
    // Redirect to dashboard since it's free
    router.push('/dashboard')
  }, [router])

  return (
    <>
      <Head>
        <title>Group Lead Collector - Free Forever</title>
      </Head>

      <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white py-12 px-4">
        <div className="max-w-4xl mx-auto text-center">
          <div className="mb-8">
            <h1 className="text-4xl font-bold text-gray-900 mb-4">
              Group Lead Collector is Free!
            </h1>
            <p className="text-xl text-gray-600 mb-8">
              All features are available at no cost. No subscription needed.
            </p>
          </div>

          <div className="card max-w-2xl mx-auto">
            <div className="mb-6">
              <h2 className="text-2xl font-bold mb-4">What's Included (Free)</h2>
              <ul className="text-left space-y-3">
                <li className="flex items-start">
                  <FiCheckCircle className="text-green-500 mt-1 mr-2 flex-shrink-0" />
                  <span>Unlimited lead capture</span>
                </li>
                <li className="flex items-start">
                  <FiCheckCircle className="text-green-500 mt-1 mr-2 flex-shrink-0" />
                  <span>Unlimited Facebook Groups</span>
                </li>
                <li className="flex items-start">
                  <FiCheckCircle className="text-green-500 mt-1 mr-2 flex-shrink-0" />
                  <span>Google Sheets integration</span>
                </li>
                <li className="flex items-start">
                  <FiCheckCircle className="text-green-500 mt-1 mr-2 flex-shrink-0" />
                  <span>CSV export</span>
                </li>
                <li className="flex items-start">
                  <FiCheckCircle className="text-green-500 mt-1 mr-2 flex-shrink-0" />
                  <span>Real-time sync</span>
                </li>
                <li className="flex items-start">
                  <FiCheckCircle className="text-green-500 mt-1 mr-2 flex-shrink-0" />
                  <span>All features included</span>
                </li>
              </ul>
            </div>

            <button
              onClick={() => router.push('/dashboard')}
              className="btn btn-primary w-full"
            >
              Go to Dashboard
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
