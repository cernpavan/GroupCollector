import Head from 'next/head'
import Link from 'next/link'
import { FiCheckCircle, FiZap, FiTrendingUp, FiUsers } from 'react-icons/fi'

export default function Home() {
  return (
    <>
      <Head>
        <title>Group Lead Collector - Automate Facebook Group Lead Capture</title>
        <meta name="description" content="Automatically capture and organize Facebook Group join-question data" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="/favicon.ico" />
      </Head>

      <div className="min-h-screen bg-gradient-to-b from-gray-50 to-white">
        {/* Header */}
        <header className="container mx-auto px-4 py-6">
          <nav className="flex justify-between items-center">
            <div className="text-2xl font-bold bg-gradient-to-r from-primary-500 to-primary-600 bg-clip-text text-transparent">
              Group Lead Collector
            </div>
            <div className="space-x-4">
              <Link href="/login" className="text-gray-600 hover:text-gray-900">
                Login
              </Link>
              <Link href="/register" className="btn btn-primary">
                Get Started
              </Link>
            </div>
          </nav>
        </header>

        {/* Hero Section */}
        <section className="container mx-auto px-4 py-20 text-center">
          <h1 className="text-5xl md:text-6xl font-bold text-gray-900 mb-6">
            Never Lose a Lead from Your
            <span className="bg-gradient-to-r from-primary-500 to-primary-600 bg-clip-text text-transparent">
              {' '}Facebook Groups
            </span>
          </h1>
          <p className="text-xl text-gray-600 mb-8 max-w-2xl mx-auto">
            Automatically capture and organize Facebook Group join-question data into Google Sheets. 
            Follow up faster and never miss an opportunity.
          </p>
          <div className="flex gap-4 justify-center">
            <Link href="/register" className="btn btn-primary text-lg px-8 py-3">
              Get Started Free
            </Link>
            <a href="#features" className="btn btn-secondary text-lg px-8 py-3">
              Learn More
            </a>
          </div>
          <p className="text-sm text-gray-500 mt-4">
            Completely free • No credit card required
          </p>
        </section>

        {/* Features */}
        <section id="features" className="container mx-auto px-4 py-20">
          <h2 className="text-4xl font-bold text-center mb-12">
            Everything You Need to Capture Leads
          </h2>
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
            <FeatureCard
              icon={<FiZap className="w-8 h-8" />}
              title="Automatic Capture"
              description="Extension automatically captures join requests as they come in"
            />
            <FeatureCard
              icon={<FiCheckCircle className="w-8 h-8" />}
              title="Google Sheets Sync"
              description="Leads instantly sync to your Google Sheets in real-time"
            />
            <FeatureCard
              icon={<FiUsers className="w-8 h-8" />}
              title="Multiple Groups"
              description="Connect and manage multiple Facebook Groups from one dashboard"
            />
            <FeatureCard
              icon={<FiTrendingUp className="w-8 h-8" />}
              title="Analytics"
              description="Track lead capture rates and group performance"
            />
          </div>
        </section>

        {/* How It Works */}
        <section className="bg-gray-50 py-20">
          <div className="container mx-auto px-4">
            <h2 className="text-4xl font-bold text-center mb-12">
              Setup in Under 5 Minutes
            </h2>
            <div className="max-w-4xl mx-auto">
              <Step number={1} title="Install Chrome Extension" />
              <Step number={2} title="Connect Your Facebook Groups" />
              <Step number={3} title="Link Google Sheets" />
              <Step number={4} title="Start Capturing Leads Automatically" />
            </div>
          </div>
        </section>

        {/* Features Highlight */}
        <section className="container mx-auto px-4 py-20">
          <h2 className="text-4xl font-bold text-center mb-12">
            Completely Free to Use
          </h2>
          <div className="max-w-lg mx-auto">
            <div className="card text-center border-2 border-primary-500">
              <div className="mb-4">
                <h3 className="text-2xl font-bold mb-2">Free Forever</h3>
                <div className="text-5xl font-bold text-primary-600 mb-2">
                  $0<span className="text-xl text-gray-600">/forever</span>
                </div>
                <p className="text-gray-600">No credit card required</p>
              </div>
              <ul className="text-left space-y-3 mb-8">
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
                  <span>All features included</span>
                </li>
              </ul>
              <Link href="/register" className="btn btn-primary w-full text-lg">
                Get Started Free
              </Link>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="bg-gray-900 text-white py-12">
          <div className="container mx-auto px-4 text-center">
            <p>&copy; 2024 Group Lead Collector. All rights reserved.</p>
            <div className="mt-4 space-x-6">
              <Link href="/terms" className="text-gray-400 hover:text-white">
                Terms
              </Link>
              <Link href="/privacy" className="text-gray-400 hover:text-white">
                Privacy
              </Link>
              <Link href="/help" className="text-gray-400 hover:text-white">
                Help
              </Link>
            </div>
          </div>
        </footer>
      </div>
    </>
  )
}

function FeatureCard({ icon, title, description }: any) {
  return (
    <div className="card text-center hover:shadow-lg transition-shadow">
      <div className="text-primary-600 mb-4 flex justify-center">{icon}</div>
      <h3 className="text-xl font-bold mb-2">{title}</h3>
      <p className="text-gray-600">{description}</p>
    </div>
  )
}

function Step({ number, title }: any) {
  return (
    <div className="flex items-center mb-8">
      <div className="w-12 h-12 rounded-full bg-primary-600 text-white flex items-center justify-center font-bold text-xl flex-shrink-0">
        {number}
      </div>
      <div className="ml-6">
        <h3 className="text-xl font-semibold">{title}</h3>
      </div>
    </div>
  )
}






