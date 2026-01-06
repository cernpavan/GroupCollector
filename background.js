// Background Service Worker for Group Lead Collector
// For local development, use: http://localhost:3000
// For production, change to: https://app.groupleadcollector.com
const FRONTEND_URL = 'http://localhost:3000';
const API_BASE_URL = 'http://localhost:5000/api';

// Global error handler to prevent service worker crashes
self.addEventListener('error', (event) => {
  console.error('[GroupLeadCollector BG] Uncaught error:', event.error?.message || event.message);
});

self.addEventListener('unhandledrejection', (event) => {
  console.error('[GroupLeadCollector BG] Unhandled promise rejection:', event.reason);
});

// Log when service worker starts
console.log('[GroupLeadCollector BG] ========================================');
console.log('[GroupLeadCollector BG] Service worker starting at:', new Date().toISOString());
console.log('[GroupLeadCollector BG] API_BASE_URL:', API_BASE_URL);
console.log('[GroupLeadCollector BG] ========================================');

// Service worker lifecycle events for debugging
self.addEventListener('install', (event) => {
  console.log('[GroupLeadCollector BG] Service worker INSTALL event');
});

self.addEventListener('activate', (event) => {
  console.log('[GroupLeadCollector BG] Service worker ACTIVATE event');
});

// Keep service worker alive by handling fetch events (optional but helps with debugging)
self.addEventListener('fetch', (event) => {
  // Let Chrome handle all fetches normally
  // This listener just helps keep the service worker registered
});

// Initialize extension
chrome.runtime.onInstalled.addListener(async (details) => {
  console.log('[GroupLeadCollector BG] Extension installed/updated:', details.reason);

  if (details.reason === 'install') {
    // Open dashboard on first install
    chrome.tabs.create({
      url: `${FRONTEND_URL}/dashboard`
    });
  }
});

// Listen for messages from content scripts and web pages
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  // Immediately log to prove the listener is working
  console.log('[GroupLeadCollector BG] ==========================================');
  console.log('[GroupLeadCollector BG] MESSAGE RECEIVED:', request?.type || 'unknown');
  console.log('[GroupLeadCollector BG] From URL:', sender?.url || 'unknown');
  console.log('[GroupLeadCollector BG] Request data:', JSON.stringify(request).substring(0, 200));
  console.log('[GroupLeadCollector BG] ==========================================');

  // Simple PING for testing connectivity - synchronous response
  if (request.type === 'PING') {
    console.log('[GroupLeadCollector BG] PING received, sending PONG');
    sendResponse({ success: true, message: 'PONG', timestamp: Date.now() });
    return false; // Synchronous response - do not keep channel open
  }

  if (request.type === 'CAPTURE_LEAD') {
    console.log('[GroupLeadCollector BG] CAPTURE_LEAD handler triggered for:', request.data?.name);

    // Wrap in try-catch to ensure sendResponse is always called
    (async () => {
      try {
        console.log('[GroupLeadCollector BG] Starting handleLeadCapture...');
        const result = await handleLeadCapture(request.data);
        console.log('[GroupLeadCollector BG] handleLeadCapture succeeded:', result);
        sendResponse({ success: true, result });
      } catch (error) {
        console.error('[GroupLeadCollector BG] handleLeadCapture failed:', error.message);
        sendResponse({ success: false, error: error.message });
      }
    })();

    return true; // Keep channel open for async response
  }

  if (request.type === 'GET_AUTH_TOKEN') {
    console.log('GET_AUTH_TOKEN request received');
    getAuthToken()
      .then(token => {
        console.log('getAuthToken result:', token ? 'Token found' : 'No token');
        sendResponse({ success: true, token: token || null });
      })
      .catch(error => {
        console.error('Error in getAuthToken:', error);
        sendResponse({ success: false, error: error.message, token: null });
      });
    return true; // Keep channel open for async response
  }

  // Handle backend health check (to bypass mixed content issues)
  if (request.type === 'CHECK_BACKEND_HEALTH') {
    console.log('CHECK_BACKEND_HEALTH request received');
    checkBackendHealth()
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ success: false, reachable: false, error: error.message }));
    return true; // Keep channel open for async response
  }

  // Handle API request (to bypass mixed content issues from HTTPS pages)
  if (request.type === 'API_REQUEST') {
    console.log('API_REQUEST received:', request.endpoint);
    makeApiRequest(request.endpoint, request.method, request.body, request.token)
      .then(result => sendResponse(result))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true; // Keep channel open for async response
  }

  // Handle auth token from web app
  if (request.type === 'AUTH_TOKEN') {
    console.log('AUTH_TOKEN message received');
    handleAuthToken(request.accessToken, request.refreshToken, request.user)
      .then(() => {
        console.log('Sending success response');
        sendResponse({ success: true });
      })
      .catch(error => {
        console.error('Error in handleAuthToken:', error);
        sendResponse({ success: false, error: error.message });
      });
    return true; // Keep channel open for async response
  }

  // Return false if message type not handled
  return false;
});

// Check backend health (called from content scripts to bypass mixed content)
async function checkBackendHealth() {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const response = await fetch('http://localhost:5000/health', {
      method: 'GET',
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    if (response.ok) {
      const data = await response.json();
      return { success: true, reachable: true, data };
    } else {
      return { success: false, reachable: false, error: `HTTP ${response.status}` };
    }
  } catch (error) {
    const errorMsg = error.name === 'AbortError' ? 'Connection timeout' : error.message;
    console.error('Backend health check failed:', errorMsg);
    return { success: false, reachable: false, error: errorMsg };
  }
}

// Make API request (called from content scripts to bypass mixed content)
async function makeApiRequest(endpoint, method = 'GET', body = null, token = null) {
  try {
    const url = `${API_BASE_URL}${endpoint}`;
    console.log('Making API request:', method, url);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    const headers = {
      'Content-Type': 'application/json'
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const options = {
      method,
      headers,
      signal: controller.signal
    };

    if (body && (method === 'POST' || method === 'PUT' || method === 'PATCH')) {
      options.body = JSON.stringify(body);
    }

    const response = await fetch(url, options);
    clearTimeout(timeoutId);

    const data = await response.json();

    return {
      success: response.ok,
      status: response.status,
      data
    };
  } catch (error) {
    const errorMsg = error.name === 'AbortError' ? 'Request timeout' : error.message;
    console.error('API request failed:', errorMsg);
    return { success: false, error: errorMsg };
  }
}

// Handle authentication token from web app
async function handleAuthToken(accessToken, refreshToken, user) {
  try {
    console.log('handleAuthToken called with:', { 
      hasAccessToken: !!accessToken, 
      hasRefreshToken: !!refreshToken,
      userEmail: user?.email 
    });
    
    // Calculate token expiry (typically 1 hour)
    const tokenExpiry = new Date(Date.now() + 3600000).toISOString();
    
    await chrome.storage.local.set({
      authToken: accessToken,
      refreshToken: refreshToken,
      tokenExpiry: tokenExpiry,
      userEmail: user?.email || '',
      userName: user?.name || ''
    });
    
    console.log('✅ Auth token stored successfully in chrome.storage.local');
    
    // Broadcast to all extension contexts (popup, content scripts, etc.)
    try {
      chrome.runtime.sendMessage({
        type: 'AUTH_UPDATED'
      });
    } catch (e) {
      // No listeners, that's ok
    }
    
    // Also try to notify via chrome.storage.onChanged
    // This will trigger in popup if it's listening
    
  } catch (error) {
    console.error('❌ Error storing auth token:', error);
    throw error;
  }
}

// Handle lead capture
async function handleLeadCapture(leadData) {
  console.log('[GroupLeadCollector BG] handleLeadCapture called with:', leadData?.name);

  try {
    // Check if user is authenticated
    console.log('[GroupLeadCollector BG] Step 1: Getting auth token...');
    const token = await getAuthToken();
    console.log('[GroupLeadCollector BG] Step 1 complete: token =', token ? 'present' : 'missing');

    if (!token) {
      throw new Error('User not authenticated');
    }

    // Deduplicate - check if lead already exists
    console.log('[GroupLeadCollector BG] Step 2: Checking for duplicates...');
    const existingLead = await checkDuplicateLead(leadData.facebookProfileId, leadData.groupId);
    console.log('[GroupLeadCollector BG] Step 2 complete: existingLead =', existingLead ? 'found' : 'not found');

    if (existingLead) {
      console.log('[GroupLeadCollector BG] Lead already captured:', leadData.facebookProfileId);
      return { status: 'duplicate', leadId: existingLead.id };
    }

    // Send lead to backend with correct field names
    const payload = {
      facebookProfileId: leadData.facebookProfileId,
      name: leadData.name,
      email: leadData.email || null,
      profileUrl: leadData.profileUrl,
      groupId: leadData.groupId,
      groupName: leadData.groupName,
      questions: leadData.questions || [],
      timestamp: new Date().toISOString()
    };

    console.log('[GroupLeadCollector BG] Step 3: Sending lead to API:', payload);
    console.log('[GroupLeadCollector BG] Lead email:', leadData.email || 'not found');

    // Add timeout to prevent hanging - use AbortController for proper timeout handling
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

    let response;
    try {
      console.log('[GroupLeadCollector BG] Fetching:', `${API_BASE_URL}/leads`);
      response = await fetch(`${API_BASE_URL}/leads`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      console.log('[GroupLeadCollector BG] Fetch completed, status:', response.status);
    } catch (fetchError) {
      clearTimeout(timeoutId);
      console.error('[GroupLeadCollector BG] Fetch error:', fetchError.name, fetchError.message);
      if (fetchError.name === 'AbortError') {
        throw new Error('Request timeout - backend server not responding');
      }
      throw new Error(`Network error: ${fetchError.message}`);
    }
    clearTimeout(timeoutId);

    console.log('[GroupLeadCollector BG] Parsing response JSON...');
    const result = await response.json();
    console.log('[GroupLeadCollector BG] Response parsed:', result);

    if (!response.ok) {
      console.error('[GroupLeadCollector BG] API error response:', result);
      throw new Error(`API error: ${response.status} - ${result.error || JSON.stringify(result.errors)}`);
    }

    console.log('[GroupLeadCollector BG] Lead saved successfully:', result);

    // Store locally for quick access
    console.log('[GroupLeadCollector BG] Storing lead locally...');
    await storeLeadLocally(result.lead);
    console.log('[GroupLeadCollector BG] Lead stored locally');

    // Show success notification
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: 'Lead Captured',
      message: `New lead from ${leadData.name} captured successfully!`
    });

    console.log('[GroupLeadCollector BG] Returning result');
    return result;

  } catch (error) {
    console.error('[GroupLeadCollector BG] Error capturing lead:', error.message);
    // Store for retry
    console.log('[GroupLeadCollector BG] Storing failed capture for retry...');
    await storeFailedCapture(leadData, error.message);
    console.log('[GroupLeadCollector BG] Failed capture stored, re-throwing error');
    throw error;
  }
}

// Get authentication token
async function getAuthToken() {
  try {
    const result = await chrome.storage.local.get(['authToken', 'tokenExpiry', 'refreshToken']);
    console.log('Storage check:', { 
      hasAuthToken: !!result.authToken, 
      hasRefreshToken: !!result.refreshToken,
      tokenExpiry: result.tokenExpiry 
    });
    
    if (!result.authToken) {
      console.log('No auth token found in storage');
      return null;
    }
    
    // Check if token is expired
    if (result.tokenExpiry && new Date(result.tokenExpiry) < new Date()) {
      console.log('Token expired, attempting refresh...');
      // Try to refresh token
      const refreshed = await refreshAuthToken();
      return refreshed;
    }
    
    console.log('Token is valid');
    return result.authToken;
  } catch (error) {
    console.error('Error in getAuthToken:', error);
    return null;
  }
}

// Refresh authentication token
async function refreshAuthToken() {
  try {
    const result = await chrome.storage.local.get(['refreshToken']);
    
    if (!result.refreshToken) {
      throw new Error('No refresh token available');
    }
    
    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        refreshToken: result.refreshToken
      })
    });
    
    if (!response.ok) {
      throw new Error('Failed to refresh token');
    }
    
    const data = await response.json();
    
    // Store new tokens
    await chrome.storage.local.set({
      authToken: data.accessToken,
      tokenExpiry: data.expiresAt,
      refreshToken: data.refreshToken
    });
    
    return data.accessToken;
    
  } catch (error) {
    console.error('Error refreshing token:', error);
    // Clear tokens and require re-login
    await chrome.storage.local.remove(['authToken', 'tokenExpiry', 'refreshToken']);
    return null;
  }
}


// Check for duplicate leads
async function checkDuplicateLead(facebookProfileId, groupId) {
  const result = await chrome.storage.local.get(['capturedLeads']);
  const leads = result.capturedLeads || {};
  const key = `${groupId}_${facebookProfileId}`;
  return leads[key] || null;
}

// Store lead locally
async function storeLeadLocally(lead) {
  const result = await chrome.storage.local.get(['capturedLeads']);
  const leads = result.capturedLeads || {};
  const key = `${lead.groupId}_${lead.facebookProfileId}`;
  leads[key] = {
    id: lead.id,
    capturedAt: lead.capturedAt
  };
  await chrome.storage.local.set({ capturedLeads: leads });
}

// Store failed capture for retry
async function storeFailedCapture(leadData, errorMessage) {
  const result = await chrome.storage.local.get(['failedCaptures']);
  const failed = result.failedCaptures || [];
  failed.push({
    leadData,
    errorMessage,
    timestamp: new Date().toISOString(),
    retryCount: 0
  });
  await chrome.storage.local.set({ failedCaptures: failed });
}

// Retry failed captures (runs periodically)
async function retryFailedCaptures() {
  const result = await chrome.storage.local.get(['failedCaptures']);
  const failed = result.failedCaptures || [];
  
  if (failed.length === 0) return;
  
  console.log(`Retrying ${failed.length} failed captures`);
  
  const stillFailed = [];
  
  for (const capture of failed) {
    if (capture.retryCount >= 5) {
      // Max retries reached, skip
      continue;
    }
    
    try {
      await handleLeadCapture(capture.leadData);
      console.log('Retry successful for lead:', capture.leadData.name);
    } catch (error) {
      console.error('Retry failed:', error);
      stillFailed.push({
        ...capture,
        retryCount: capture.retryCount + 1
      });
    }
  }
  
  await chrome.storage.local.set({ failedCaptures: stillFailed });
}

// Retry failed captures every 5 minutes
// Wrap in try-catch to prevent service worker crash if alarms API has issues
try {
  chrome.alarms.create('retryFailedCaptures', { periodInMinutes: 5 });
  console.log('[GroupLeadCollector BG] Alarm created for retryFailedCaptures');
} catch (error) {
  console.error('[GroupLeadCollector BG] Failed to create alarm:', error.message);
}

chrome.alarms.onAlarm.addListener((alarm) => {
  console.log('[GroupLeadCollector BG] Alarm triggered:', alarm.name);
  if (alarm.name === 'retryFailedCaptures') {
    retryFailedCaptures();
  }
});

// Handle Facebook OAuth callback
chrome.runtime.onMessageExternal.addListener((request, sender, sendResponse) => {
  if (request.type === 'FACEBOOK_AUTH_SUCCESS') {
    handleFacebookAuth(request.data)
      .then(() => sendResponse({ success: true }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
});

async function handleFacebookAuth(authData) {
  await chrome.storage.local.set({
    facebookAccessToken: authData.accessToken,
    facebookUserId: authData.userId,
    facebookTokenExpiry: authData.expiresAt
  });
  
  // Fetch user's groups
  await fetchUserGroups();
}

async function fetchUserGroups() {
  const result = await chrome.storage.local.get(['facebookAccessToken']);
  
  if (!result.facebookAccessToken) {
    throw new Error('Facebook not connected');
  }
  
  // This would typically call Facebook Graph API
  // For now, we'll rely on content script detection
  console.log('Facebook connected, monitoring for groups');
}






