// Configuration file for Group Lead Collector Extension
// This file is accessible from content scripts

const CONFIG = {
  API_BASE_URL: 'http://localhost:5000/api',
  VERSION: '1.0.0'
};

// Make it available globally
if (typeof window !== 'undefined') {
  window.GROUP_LEAD_COLLECTOR_CONFIG = CONFIG;
}




