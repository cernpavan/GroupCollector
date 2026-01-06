import { useMemo } from 'react'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
} from 'chart.js'
import { Line, Bar } from 'react-chartjs-2'
import { format, subDays, startOfDay, isAfter, parseISO } from 'date-fns'

// Register ChartJS components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
)

interface Lead {
  id: string
  captured_at: string
  [key: string]: any
}

interface LeadsChartProps {
  leads: Lead[]
  days?: number
  chartType?: 'line' | 'bar'
  title?: string
}

export default function LeadsChart({
  leads,
  days = 7,
  chartType = 'bar',
  title = 'Leads Over Time'
}: LeadsChartProps) {
  const chartData = useMemo(() => {
    // Generate labels for the last N days
    const labels: string[] = []
    const dataPoints: number[] = []
    const today = startOfDay(new Date())

    for (let i = days - 1; i >= 0; i--) {
      const date = subDays(today, i)
      labels.push(format(date, 'MMM d'))

      // Count leads for this day
      const count = leads.filter(lead => {
        const leadDate = startOfDay(parseISO(lead.captured_at))
        return format(leadDate, 'yyyy-MM-dd') === format(date, 'yyyy-MM-dd')
      }).length

      dataPoints.push(count)
    }

    return {
      labels,
      datasets: [
        {
          label: 'Leads Captured',
          data: dataPoints,
          borderColor: 'rgb(59, 130, 246)',
          backgroundColor: chartType === 'line'
            ? 'rgba(59, 130, 246, 0.1)'
            : 'rgba(59, 130, 246, 0.8)',
          fill: chartType === 'line',
          tension: 0.3,
          borderRadius: chartType === 'bar' ? 4 : 0,
        }
      ]
    }
  }, [leads, days, chartType])

  const options = {
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        display: false
      },
      title: {
        display: false
      },
      tooltip: {
        backgroundColor: 'rgba(0, 0, 0, 0.8)',
        padding: 12,
        titleFont: {
          size: 14
        },
        bodyFont: {
          size: 13
        },
        callbacks: {
          label: function(context: any) {
            return `${context.parsed.y} lead${context.parsed.y !== 1 ? 's' : ''}`
          }
        }
      }
    },
    scales: {
      x: {
        grid: {
          display: false
        },
        ticks: {
          font: {
            size: 11
          }
        }
      },
      y: {
        beginAtZero: true,
        ticks: {
          stepSize: 1,
          font: {
            size: 11
          }
        },
        grid: {
          color: 'rgba(0, 0, 0, 0.05)'
        }
      }
    }
  }

  const totalLeads = chartData.datasets[0].data.reduce((a, b) => a + b, 0)
  const maxLeads = Math.max(...chartData.datasets[0].data)
  const avgLeads = totalLeads / days

  return (
    <div className="bg-white rounded-lg">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-gray-900">{title}</h3>
        <div className="flex gap-4 text-sm">
          <div className="text-center">
            <span className="block text-gray-500">Total</span>
            <span className="font-bold text-gray-900">{totalLeads}</span>
          </div>
          <div className="text-center">
            <span className="block text-gray-500">Peak</span>
            <span className="font-bold text-gray-900">{maxLeads}</span>
          </div>
          <div className="text-center">
            <span className="block text-gray-500">Avg/Day</span>
            <span className="font-bold text-gray-900">{avgLeads.toFixed(1)}</span>
          </div>
        </div>
      </div>
      <div className="h-64">
        {chartType === 'line' ? (
          <Line data={chartData} options={options} />
        ) : (
          <Bar data={chartData} options={options} />
        )}
      </div>
    </div>
  )
}
