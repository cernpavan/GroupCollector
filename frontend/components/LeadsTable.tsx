import { useState } from 'react'
import { format } from 'date-fns'
import { FiExternalLink } from 'react-icons/fi'

interface Lead {
  id: string
  name: string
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
}

export default function LeadsTable({ leads, total, onRefresh }: LeadsTableProps) {
  const [expandedLead, setExpandedLead] = useState<string | null>(null)

  if (!leads || leads.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">No leads captured yet</p>
      </div>
    )
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="bg-gray-50 border-b border-gray-200">
          <tr>
            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Name
            </th>
            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Group
            </th>
            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Captured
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
          {leads.map((lead) => (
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
                  <div className="text-sm text-gray-900">{lead.group_name}</div>
                </td>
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
                  {lead.profile_url && (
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
                <tr>
                  <td colSpan={5} className="px-6 py-4 bg-gray-50">
                    <div className="text-sm">
                      <h4 className="font-semibold mb-3">Join Question Answers:</h4>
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









