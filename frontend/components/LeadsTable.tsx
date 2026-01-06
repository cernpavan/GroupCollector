import { useState, useMemo } from 'react'
import { format } from 'date-fns'
import { FiExternalLink, FiChevronUp, FiChevronDown } from 'react-icons/fi'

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

interface LeadsTableProps {
  leads: Lead[]
  total: number
  onRefresh: () => void
  showGroupColumn?: boolean
}

type SortField = 'name' | 'email' | 'captured_at' | 'group_name'
type SortDirection = 'asc' | 'desc'

export default function LeadsTable({
  leads,
  total,
  onRefresh,
  showGroupColumn = true
}: LeadsTableProps) {
  const [expandedLead, setExpandedLead] = useState<string | null>(null)
  const [sortField, setSortField] = useState<SortField>('captured_at')
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc')

  // Sort leads
  const sortedLeads = useMemo(() => {
    if (!leads) return []

    return [...leads].sort((a, b) => {
      let aValue: any = a[sortField]
      let bValue: any = b[sortField]

      // Handle null values
      if (aValue === null) aValue = ''
      if (bValue === null) bValue = ''

      // Handle date sorting
      if (sortField === 'captured_at') {
        aValue = new Date(aValue).getTime()
        bValue = new Date(bValue).getTime()
      }

      // Handle string sorting
      if (typeof aValue === 'string') {
        aValue = aValue.toLowerCase()
        bValue = bValue.toLowerCase()
      }

      if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1
      if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1
      return 0
    })
  }, [leads, sortField, sortDirection])

  // Handle sort click
  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc')
    } else {
      setSortField(field)
      setSortDirection('asc')
    }
  }

  // Sort indicator component
  const SortIndicator = ({ field }: { field: SortField }) => {
    if (sortField !== field) {
      return <span className="ml-1 text-gray-300">↕</span>
    }
    return sortDirection === 'asc' ? (
      <FiChevronUp className="inline ml-1 w-4 h-4" />
    ) : (
      <FiChevronDown className="inline ml-1 w-4 h-4" />
    )
  }

  if (!leads || leads.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">No leads captured yet</p>
      </div>
    )
  }

  const colSpan = showGroupColumn ? 6 : 5

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="bg-gray-50 border-b border-gray-200">
          <tr>
            <th
              className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
              onClick={() => handleSort('name')}
            >
              Name
              <SortIndicator field="name" />
            </th>
            <th
              className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
              onClick={() => handleSort('email')}
            >
              Email
              <SortIndicator field="email" />
            </th>
            {showGroupColumn && (
              <th
                className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
                onClick={() => handleSort('group_name')}
              >
                Group
                <SortIndicator field="group_name" />
              </th>
            )}
            <th
              className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider cursor-pointer hover:bg-gray-100"
              onClick={() => handleSort('captured_at')}
            >
              Captured
              <SortIndicator field="captured_at" />
            </th>
            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Status
            </th>
            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {sortedLeads.map((lead) => (
            <>
              <tr key={lead.id} className="hover:bg-gray-50">
                <td className="px-6 py-4 whitespace-nowrap">
                  <div>
                    <div className="text-sm font-medium text-gray-900">
                      {lead.name}
                    </div>
                    <div className="text-sm text-gray-500">
                      {lead.facebook_profile_id}
                    </div>
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  {lead.email ? (
                    <a
                      href={`mailto:${lead.email}`}
                      className="text-sm text-primary-600 hover:text-primary-800"
                    >
                      {lead.email}
                    </a>
                  ) : (
                    <span className="text-sm text-gray-400">-</span>
                  )}
                </td>
                {showGroupColumn && (
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="text-sm text-gray-900">{lead.group_name}</div>
                  </td>
                )}
                <td className="px-6 py-4 whitespace-nowrap">
                  <div className="text-sm text-gray-900">
                    {format(new Date(lead.captured_at), 'MMM d, yyyy')}
                  </div>
                  <div className="text-xs text-gray-500">
                    {format(new Date(lead.captured_at), 'h:mm a')}
                  </div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                  <span
                    className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${
                      lead.synced_to_sheets
                        ? 'bg-green-100 text-green-800'
                        : 'bg-gray-100 text-gray-800'
                    }`}
                  >
                    {lead.synced_to_sheets ? 'Synced' : 'Not synced'}
                  </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm">
                  <button
                    onClick={() => setExpandedLead(expandedLead === lead.id ? null : lead.id)}
                    className="text-primary-600 hover:text-primary-900 mr-3"
                  >
                    {expandedLead === lead.id ? 'Hide' : 'View'}
                  </button>
                  {lead.profile_url && lead.profile_url !== 'unknown' && (
                    <a
                      href={lead.profile_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary-600 hover:text-primary-900 inline-flex items-center"
                    >
                      Profile <FiExternalLink className="ml-1 w-3 h-3" />
                    </a>
                  )}
                </td>
              </tr>
              {expandedLead === lead.id && (
                <tr key={`${lead.id}-expanded`}>
                  <td colSpan={colSpan} className="px-6 py-4 bg-gray-50">
                    <div className="text-sm">
                      <h4 className="font-semibold mb-3">Join Question Answers:</h4>
                      {lead.answers && Object.keys(lead.answers).length > 0 ? (
                        <div className="space-y-3">
                          {Object.entries(lead.answers).map(([key, value]: [string, any]) => (
                            <div key={key}>
                              <p className="font-medium text-gray-700">
                                {value.question}
                              </p>
                              <p className="text-gray-600 mt-1">{value.answer}</p>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-gray-500">No answers available</p>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </>
          ))}
        </tbody>
      </table>

      <div className="px-6 py-4 border-t border-gray-200">
        <div className="text-sm text-gray-500">
          Showing {leads.length} of {total} leads
        </div>
      </div>
    </div>
  )
}
