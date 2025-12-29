// Background Service Worker for Group Lead Collector
// For local development, use: http://localhost:3000
// For production, change to: https://app.groupleadcollector.com
const FRONTEND_URL = 'http://localhost:3000';
const API_BASE_URL = 'http://localhost:5000/api';

// Initialize extension
chrome.runtime.onInstalled.addListener(async (details) => {
  console.log('Group Lead Collector installed', details);
  
  if (details.reason === 'install') {
    // Open dashboard on first install
    chrome.tabs.create({
      url: `${FRONTEND_URL}/dashboard`
    });
  }
});

// Listen for messages from content scripts and web pages
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Background received message:', request.type, 'from:', sender?.url);
  
  if (request.type === 'CAPTURE_LEAD') {
    handleLeadCapture(request.data)
      .then(result => sendResponse({ success: true, result }))
      .catch(error => sendResponse({ success: false, error: error.message }));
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
  try {
    // Check if user is authenticated
    const token = await getAuthToken();
    if (!token) {
      throw new Error('User not authenticated');
    }
    
    // Deduplicate - check if lead already exists
    const existingLead = await checkDuplicateLead(leadData.facebookProfileId, leadData.groupId);
    if (existingLead) {
      console.log('Lead already captured:', leadData.facebookProfileId);
      return { status: 'duplicate', leadId: existingLead.id };
    }
    
    // Send lead to backend with correct field names
    const payload = {
      facebookProfileId: leadData.facebookProfileId,
      name: leadData.name,
      profileUrl: leadData.profileUrl,
      groupId: leadData.groupId,
      groupName: leadData.groupName,
      questions: leadData.questions || [],
      timestamp: new Date().toISOString()
    };

    console.log('Sending lead to API:', payload);

    const response = await fetch(`${API_BASE_URL}/leads`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify(payload)
    });

    const result = await response.json();

    if (!response.ok) {
      console.error('API error response:', result);
      throw new Error(`API error: ${response.status} - ${result.error || JSON.stringify(result.errors)}`);
    }

    console.log('Lead saved successfully:', result);
    
    // Store locally for quick access
    await storeLeadLocally(result.lead);
    
    // Show success notification
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: 'Lead Captured',
      message: `New lead from ${leadData.name} captured successfully!`
    });
    
    return result;
    
  } catch (error) {
    console.error('Error capturing lead:', error);
    // Store for retry
    await storeFailedCapture(leadData, error.message);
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
chrome.alarms.create('retryFailedCaptures', { periodInMinutes: 5 });
chrome.alarms.onAlarm.addListener((alarm) => {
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






