// Popup Script - Group Lead Collector
// For local development, use: http://localhost:3000
// For production, change to: https://app.groupleadcollector.com
const FRONTEND_URL = 'http://localhost:3000';
const API_BASE_URL = 'http://localhost:5000/api';

// UI State Management
const UIState = {
  LOADING: 'loading',
  LOGGED_OUT: 'logged-out',
  LOGGED_IN: 'logged-in',
  ERROR: 'error'
};

let currentState = UIState.LOADING;
let isRefreshing = false;

// Listen for auth updates from background script (set up globally)
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('Popup received message:', message);
  if (message.type === 'AUTH_UPDATED') {
    console.log('Auth updated, reloading user state...');
    loadUserState();
  }
  return true;
});

// Also listen for storage changes
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && (changes.authToken || changes.refreshToken)) {
    console.log('Storage changed, reloading user state...');
    loadUserState();
  }
});

// Initialize popup
document.addEventListener('DOMContentLoaded', async () => {
  console.log('Popup DOM loaded');
  showLoadingState();
  attachEventListeners();
  await loadUserState();
});

// Show loading state while checking auth
function showLoadingState() {
  currentState = UIState.LOADING;
  hideAllSections();
  const loadingEl = document.getElementById('loading-state');
  if (loadingEl) {
    loadingEl.style.display = 'block';
  }
}

// Hide all sections for state transitions
function hideAllSections() {
  const sections = [
    'loading-state',
    'logged-out',
    'logged-in',
    'error-state',
    'stats-section',
    'groups-section',
    'sheets-section',
    'actions-section'
  ];
  sections.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
}

// Main function to load and check user state
async function loadUserState() {
  try {
    console.log('Loading user state...');
    showLoadingState();

    // Check chrome.storage.local directly for fast response
    const storageResult = await chrome.storage.local.get([
      'authToken',
      'refreshToken',
      'tokenExpiry',
      'userEmail',
      'userName'
    ]);

    console.log('Storage check:', {
      hasAuthToken: !!storageResult.authToken,
      hasRefreshToken: !!storageResult.refreshToken,
      tokenExpiry: storageResult.tokenExpiry
    });

    // If no token in storage, show logged out immediately
    if (!storageResult.authToken) {
      console.log('No auth token in storage, showing logged out state');
      showLoggedOutState();
      return;
    }

    // Check if token is expired
    const isExpired = storageResult.tokenExpiry && new Date(storageResult.tokenExpiry) < new Date();

    if (isExpired && storageResult.refreshToken) {
      console.log('Token expired, attempting refresh...');
      // Try to refresh token directly
      try {
        const refreshed = await refreshTokenDirectly(storageResult.refreshToken);
        if (refreshed) {
          console.log('Token refreshed successfully');
          await showLoggedInState(storageResult);
          return;
        }
      } catch (e) {
        console.error('Token refresh failed:', e);
      }
      // If refresh failed, show logged out
      showLoggedOutState();
      return;
    }

    // Token exists and not expired - show logged in
    console.log('User is authenticated');
    await showLoggedInState(storageResult);

  } catch (error) {
    console.error('Error loading user state:', error);
    showErrorState('Something went wrong. Please try again.');
  }
}

// Refresh token directly without going through background script
async function refreshTokenDirectly(refreshToken) {
  try {
    const response = await fetch(API_BASE_URL + '/auth/refresh', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ refreshToken })
    });

    if (!response.ok) {
      throw new Error('Refresh failed');
    }

    const data = await response.json();

    // Store new tokens
    await chrome.storage.local.set({
      authToken: data.accessToken,
      tokenExpiry: data.expiresAt
    });

    return data.accessToken;
  } catch (error) {
    console.error('Token refresh error:', error);
    // Clear invalid tokens
    await chrome.storage.local.remove(['authToken', 'tokenExpiry']);
    return null;
  }
}

// Show logged out state with login button
function showLoggedOutState() {
  currentState = UIState.LOGGED_OUT;
  hideAllSections();

  const loggedOutEl = document.getElementById('logged-out');
  if (loggedOutEl) {
    loggedOutEl.style.display = 'block';
  }

  clearUserData();
}

// Show logged in state with all user data
async function showLoggedInState(userData) {
  currentState = UIState.LOGGED_IN;
  hideAllSections();

  // Show logged in section
  const loggedInEl = document.getElementById('logged-in');
  const statsEl = document.getElementById('stats-section');
  const groupsEl = document.getElementById('groups-section');
  const sheetsEl = document.getElementById('sheets-section');
  const actionsEl = document.getElementById('actions-section');

  if (loggedInEl) loggedInEl.style.display = 'block';
  if (statsEl) statsEl.style.display = 'block';
  if (groupsEl) groupsEl.style.display = 'block';
  if (sheetsEl) sheetsEl.style.display = 'block';
  if (actionsEl) actionsEl.style.display = 'block';

  // Load user data if not provided
  if (!userData) {
    userData = await chrome.storage.local.get(['userEmail', 'userName']);
  }

  // Display user info
  displayUserInfo(userData);

  // Load all data in parallel for better performance
  await Promise.allSettled([
    loadStats(),
    loadGroups(),
    loadSheetsStatus(),
    loadCollectionStatus()
  ]);
}

// Show error state with user-friendly message
function showErrorState(message) {
  currentState = UIState.ERROR;
  hideAllSections();

  const errorEl = document.getElementById('error-state');
  if (errorEl) {
    errorEl.style.display = 'block';
    const errorMsg = document.getElementById('error-message');
    if (errorMsg) {
      errorMsg.textContent = message;
    }
  }
}

// Display user information
function displayUserInfo(userData) {
  const userNameEl = document.getElementById('user-name');
  const userEmailEl = document.getElementById('user-email');

  if (userNameEl) {
    userNameEl.textContent = userData.userName || 'User';
  }
  if (userEmailEl) {
    userEmailEl.textContent = userData.userEmail || '';
  }
}

// Clear user data from display
function clearUserData() {
  const elements = ['user-name', 'user-email', 'leads-today', 'leads-week', 'leads-month'];
  elements.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = '-';
  });
}

// Load quick stats from API
async function loadStats() {
  try {
    const token = await getAuthToken();
    if (!token) return;

    const response = await fetch(API_BASE_URL + '/stats', {
      headers: {
        'Authorization': 'Bearer ' + token
      }
    });

    if (response.ok) {
      const stats = await response.json();
      const todayEl = document.getElementById('leads-today');
      const weekEl = document.getElementById('leads-week');
      const monthEl = document.getElementById('leads-month');

      if (todayEl) todayEl.textContent = stats.today || 0;
      if (weekEl) weekEl.textContent = stats.week || 0;
      if (monthEl) monthEl.textContent = stats.month || 0;
    } else if (response.status === 401) {
      console.log('Token invalid, refreshing auth state...');
      handleAuthError();
    }
  } catch (error) {
    console.error('Error loading stats:', error);
    const todayEl = document.getElementById('leads-today');
    const weekEl = document.getElementById('leads-week');
    const monthEl = document.getElementById('leads-month');

    if (todayEl) todayEl.textContent = '-';
    if (weekEl) weekEl.textContent = '-';
    if (monthEl) monthEl.textContent = '-';
  }
}

// Load collection status (collecting/paused)
async function loadCollectionStatus() {
  const statusEl = document.getElementById('collection-status');
  if (!statusEl) return;

  try {
    const result = await chrome.storage.local.get(['collectionPaused']);
    const isPaused = result.collectionPaused || false;
    updateCollectionStatusUI(isPaused);
  } catch (error) {
    console.error('Error loading collection status:', error);
  }
}

// Update collection status UI
function updateCollectionStatusUI(isPaused) {
  const statusEl = document.getElementById('collection-status');
  const toggleBtn = document.getElementById('toggle-collection-btn');

  if (statusEl) {
    if (isPaused) {
      statusEl.innerHTML = '<span class="status-indicator status-paused"></span><span>Collection Paused</span>';
    } else {
      statusEl.innerHTML = '<span class="status-indicator status-active"></span><span>Collecting Leads</span>';
    }
  }

  if (toggleBtn) {
    toggleBtn.textContent = isPaused ? 'Resume Collection' : 'Pause Collection';
    if (isPaused) {
      toggleBtn.classList.remove('btn-warning');
      toggleBtn.classList.add('btn-success');
    } else {
      toggleBtn.classList.remove('btn-success');
      toggleBtn.classList.add('btn-warning');
    }
  }
}

// Load connected groups
async function loadGroups() {
  try {
    const token = await getAuthToken();
    if (!token) return;

    const response = await fetch(API_BASE_URL + '/groups', {
      headers: {
        'Authorization': 'Bearer ' + token
      }
    });

    if (response.ok) {
      const groups = await response.json();
      displayGroups(groups);
    } else if (response.status === 401) {
      handleAuthError();
    }
  } catch (error) {
    console.error('Error loading groups:', error);
    const groupsList = document.getElementById('groups-list');
    if (groupsList) {
      groupsList.innerHTML = '<p class="text-muted text-error">Failed to load groups</p>';
    }
  }
}

// Display groups list
function displayGroups(groups) {
  const groupsList = document.getElementById('groups-list');
  if (!groupsList) return;

  if (!groups || groups.length === 0) {
    groupsList.innerHTML = '<p class="text-muted">No groups connected yet</p>';
    return;
  }

  const groupsArray = Array.isArray(groups) ? groups : [groups];
  let html = '';

  const displayGroups = groupsArray.slice(0, 5);
  for (let i = 0; i < displayGroups.length; i++) {
    const group = displayGroups[i];
    html += '<div class="group-item">';
    html += '<span class="group-icon">G</span>';
    html += '<span class="name">' + escapeHtml(group.name || 'Unknown Group') + '</span>';
    html += '<span class="group-count">' + (group.leadsCount || 0) + '</span>';
    html += '</div>';
  }

  if (groupsArray.length > 5) {
    html += '<p class="text-muted text-center">+ ' + (groupsArray.length - 5) + ' more groups</p>';
  }

  groupsList.innerHTML = html;
}

// Load Google Sheets connection status
async function loadSheetsStatus() {
  try {
    const token = await getAuthToken();
    if (!token) return;

    const response = await fetch(API_BASE_URL + '/integrations/sheets', {
      headers: {
        'Authorization': 'Bearer ' + token
      }
    });

    if (response.ok) {
      const data = await response.json();

      const connectedEl = document.getElementById('sheets-connected');
      const disconnectedEl = document.getElementById('sheets-disconnected');
      const sheetNameEl = document.getElementById('sheet-name');

      if (data.connected) {
        if (connectedEl) connectedEl.style.display = 'block';
        if (disconnectedEl) disconnectedEl.style.display = 'none';
        if (sheetNameEl) sheetNameEl.textContent = data.sheetName || 'Connected Sheet';
      } else {
        if (connectedEl) connectedEl.style.display = 'none';
        if (disconnectedEl) disconnectedEl.style.display = 'block';
      }
    } else if (response.status === 401) {
      handleAuthError();
    }
  } catch (error) {
    console.error('Error loading sheets status:', error);
  }
}

// Get authentication token from storage
async function getAuthToken() {
  const result = await chrome.storage.local.get(['authToken']);
  return result.authToken;
}

// Handle authentication errors
function handleAuthError() {
  console.log('Authentication error, clearing tokens and showing login');
  chrome.storage.local.remove(['authToken', 'tokenExpiry', 'refreshToken'], function() {
    showLoggedOutState();
  });
}

// Event Listeners
function attachEventListeners() {
  // Auth tabs
  const loginTab = document.getElementById('login-tab');
  const signupTab = document.getElementById('signup-tab');
  if (loginTab) loginTab.addEventListener('click', () => switchAuthTab('login'));
  if (signupTab) signupTab.addEventListener('click', () => switchAuthTab('signup'));

  // Auth form submissions
  const loginSubmitBtn = document.getElementById('login-submit-btn');
  const signupSubmitBtn = document.getElementById('signup-submit-btn');
  if (loginSubmitBtn) loginSubmitBtn.addEventListener('click', handleLoginSubmit);
  if (signupSubmitBtn) signupSubmitBtn.addEventListener('click', handleSignupSubmit);

  // Enter key for form submission
  const loginEmail = document.getElementById('login-email');
  const loginPassword = document.getElementById('login-password');
  const signupConfirm = document.getElementById('signup-confirm');

  if (loginEmail) loginEmail.addEventListener('keypress', (e) => { if (e.key === 'Enter') handleLoginSubmit(); });
  if (loginPassword) loginPassword.addEventListener('keypress', (e) => { if (e.key === 'Enter') handleLoginSubmit(); });
  if (signupConfirm) signupConfirm.addEventListener('keypress', (e) => { if (e.key === 'Enter') handleSignupSubmit(); });

  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);

  const refreshBtn = document.getElementById('refresh-btn');
  if (refreshBtn) refreshBtn.addEventListener('click', handleRefresh);

  const retryBtn = document.getElementById('retry-btn');
  if (retryBtn) retryBtn.addEventListener('click', handleRefresh);

  const dashboardBtn = document.getElementById('open-dashboard-btn');
  if (dashboardBtn) dashboardBtn.addEventListener('click', openDashboard);

  const connectGroupBtn = document.getElementById('connect-group-btn');
  if (connectGroupBtn) connectGroupBtn.addEventListener('click', handleConnectGroup);

  const connectSheetsBtn = document.getElementById('connect-sheets-btn');
  if (connectSheetsBtn) connectSheetsBtn.addEventListener('click', handleConnectSheets);

  const changeSheetsBtn = document.getElementById('change-sheet-btn');
  if (changeSheetsBtn) changeSheetsBtn.addEventListener('click', handleConnectSheets);

  const scanBtn = document.getElementById('scan-page-btn');
  if (scanBtn) scanBtn.addEventListener('click', scanCurrentPage);

  const toggleCollectionBtn = document.getElementById('toggle-collection-btn');
  if (toggleCollectionBtn) toggleCollectionBtn.addEventListener('click', toggleCollection);

  // Debug section handlers
  const showDebugLink = document.getElementById('show-debug-link');
  if (showDebugLink) {
    showDebugLink.addEventListener('click', (e) => {
      e.preventDefault();
      const debugSection = document.getElementById('debug-section');
      if (debugSection) {
        debugSection.style.display = 'block';
        debugLog('Debug mode enabled', 'info');
      }
    });
  }

  const hideDebugBtn = document.getElementById('hide-debug-btn');
  if (hideDebugBtn) {
    hideDebugBtn.addEventListener('click', () => {
      const debugSection = document.getElementById('debug-section');
      if (debugSection) debugSection.style.display = 'none';
    });
  }

  const testPingBtn = document.getElementById('test-ping-btn');
  if (testPingBtn) testPingBtn.addEventListener('click', testPingHandler);

  const testBackendBtn = document.getElementById('test-backend-btn');
  if (testBackendBtn) testBackendBtn.addEventListener('click', testBackendHandler);
}

// Debug logging helper
function debugLog(message, type = 'info') {
  const output = document.getElementById('debug-output');
  if (!output) return;

  const time = new Date().toLocaleTimeString();
  const className = type === 'success' ? 'debug-success' :
                    type === 'error' ? 'debug-error' : 'debug-info';
  output.innerHTML += `<span class="${className}">[${time}] ${message}</span>\n`;
  output.scrollTop = output.scrollHeight;
}

// Test PING handler
async function testPingHandler() {
  const output = document.getElementById('debug-output');
  if (output) output.innerHTML = '';

  debugLog('Sending PING to service worker...', 'info');
  const startTime = Date.now();

  try {
    const response = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('PING timeout after 5 seconds'));
      }, 5000);

      chrome.runtime.sendMessage({ type: 'PING' }, (response) => {
        clearTimeout(timeout);
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(response);
        }
      });
    });

    const elapsed = Date.now() - startTime;
    debugLog(`PONG received in ${elapsed}ms`, 'success');
    debugLog(`Response: ${JSON.stringify(response)}`, 'success');
  } catch (error) {
    debugLog(`PING FAILED: ${error.message}`, 'error');
    debugLog('Service worker may not be running. Try reloading the extension.', 'error');
  }
}

// Test backend handler
async function testBackendHandler() {
  debugLog('Checking backend via service worker...', 'info');

  try {
    const response = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Timeout after 10 seconds'));
      }, 10000);

      chrome.runtime.sendMessage({ type: 'CHECK_BACKEND_HEALTH' }, (response) => {
        clearTimeout(timeout);
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          resolve(response);
        }
      });
    });

    if (response && response.reachable) {
      debugLog(`Backend reachable: ${JSON.stringify(response.data)}`, 'success');
    } else {
      debugLog(`Backend not reachable: ${response?.error || 'Unknown error'}`, 'error');
    }
  } catch (error) {
    debugLog(`Backend check failed: ${error.message}`, 'error');
  }
}

// Switch between login and signup tabs
function switchAuthTab(tab) {
  const loginTab = document.getElementById('login-tab');
  const signupTab = document.getElementById('signup-tab');
  const loginForm = document.getElementById('login-form');
  const signupForm = document.getElementById('signup-form');
  const loginError = document.getElementById('login-error');
  const signupError = document.getElementById('signup-error');

  // Clear errors when switching tabs
  if (loginError) loginError.textContent = '';
  if (signupError) signupError.textContent = '';

  if (tab === 'login') {
    loginTab.classList.add('active');
    signupTab.classList.remove('active');
    loginForm.style.display = 'block';
    signupForm.style.display = 'none';
  } else {
    loginTab.classList.remove('active');
    signupTab.classList.add('active');
    loginForm.style.display = 'none';
    signupForm.style.display = 'block';
  }
}

// Handle login form submission
async function handleLoginSubmit() {
  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errorEl = document.getElementById('login-error');
  const submitBtn = document.getElementById('login-submit-btn');

  // Clear previous error
  errorEl.textContent = '';

  // Validate
  if (!email || !password) {
    errorEl.textContent = 'Please enter email and password';
    return;
  }

  // Disable button and show loading
  submitBtn.disabled = true;
  submitBtn.textContent = 'Signing in...';

  try {
    const response = await fetch(API_BASE_URL + '/auth/login', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email, password })
    });

    const data = await response.json();

    if (response.ok && data.accessToken) {
      // Store tokens in chrome.storage.local
      await chrome.storage.local.set({
        authToken: data.accessToken,
        refreshToken: data.refreshToken || '',
        tokenExpiry: data.expiresAt || null,
        userEmail: data.user?.email || email,
        userName: data.user?.name || email.split('@')[0]
      });

      // Notify background script
      chrome.runtime.sendMessage({ type: 'AUTH_UPDATED' });

      // Show logged in state
      showToast('Successfully signed in!', 'success');
      await showLoggedInState({
        userEmail: data.user?.email || email,
        userName: data.user?.name || email.split('@')[0]
      });
    } else {
      // Handle validation errors from express-validator
      if (data.errors && Array.isArray(data.errors)) {
        errorEl.textContent = data.errors.map(e => e.msg).join(', ');
      } else {
        errorEl.textContent = data.message || data.error || 'Invalid email or password';
      }
    }
  } catch (error) {
    console.error('Login error:', error);
    errorEl.textContent = 'Connection failed. Is the server running?';
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign In';
  }
}

// Handle signup form submission
async function handleSignupSubmit() {
  const name = document.getElementById('signup-name').value.trim();
  const email = document.getElementById('signup-email').value.trim();
  const password = document.getElementById('signup-password').value;
  const confirmPassword = document.getElementById('signup-confirm').value;
  const errorEl = document.getElementById('signup-error');
  const submitBtn = document.getElementById('signup-submit-btn');

  // Clear previous error
  errorEl.textContent = '';

  // Validate
  if (!name || !email || !password || !confirmPassword) {
    errorEl.textContent = 'Please fill in all fields';
    return;
  }

  if (password.length < 8) {
    errorEl.textContent = 'Password must be at least 8 characters';
    return;
  }

  if (password !== confirmPassword) {
    errorEl.textContent = 'Passwords do not match';
    return;
  }

  // Basic email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    errorEl.textContent = 'Please enter a valid email address';
    return;
  }

  // Disable button and show loading
  submitBtn.disabled = true;
  submitBtn.textContent = 'Creating account...';

  try {
    const response = await fetch(API_BASE_URL + '/auth/register', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ name, email, password })
    });

    const data = await response.json();

    if (response.ok && data.accessToken) {
      // Store tokens in chrome.storage.local
      await chrome.storage.local.set({
        authToken: data.accessToken,
        refreshToken: data.refreshToken || '',
        tokenExpiry: data.expiresAt || null,
        userEmail: data.user?.email || email,
        userName: data.user?.name || name
      });

      // Notify background script
      chrome.runtime.sendMessage({ type: 'AUTH_UPDATED' });

      // Show logged in state
      showToast('Account created successfully!', 'success');
      await showLoggedInState({
        userEmail: data.user?.email || email,
        userName: data.user?.name || name
      });
    } else {
      // Handle validation errors from express-validator
      if (data.errors && Array.isArray(data.errors)) {
        errorEl.textContent = data.errors.map(e => e.msg).join(', ');
      } else {
        errorEl.textContent = data.message || data.error || 'Failed to create account';
      }
    }
  } catch (error) {
    console.error('Signup error:', error);
    errorEl.textContent = 'Connection failed. Is the server running?';
  } finally {
    submitBtn.disabled = false;
    submitBtn.textContent = 'Create Account';
  }
}

// Handle logout
async function handleLogout() {
  const confirmed = confirm('Are you sure you want to logout?');
  if (!confirmed) return;

  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.disabled = true;
    logoutBtn.textContent = 'Logging out...';
  }

  try {
    const token = await getAuthToken();
    if (token) {
      try {
        await fetch(API_BASE_URL + '/auth/logout', {
          method: 'POST',
          headers: {
            'Authorization': 'Bearer ' + token
          }
        });
      } catch (e) {
        console.log('Logout API call failed (non-critical):', e);
      }
    }

    await chrome.storage.local.remove([
      'authToken',
      'refreshToken',
      'tokenExpiry',
      'userEmail',
      'userName',
      'collectionPaused'
    ]);

    showLoggedOutState();

  } catch (error) {
    console.error('Error during logout:', error);
    await chrome.storage.local.clear();
    showLoggedOutState();
  }
}

// Handle refresh - manually re-check auth status
async function handleRefresh() {
  if (isRefreshing) return;

  isRefreshing = true;
  const refreshBtn = document.getElementById('refresh-btn');

  if (refreshBtn) {
    refreshBtn.disabled = true;
    refreshBtn.classList.add('spinning');
  }

  try {
    await loadUserState();
  } finally {
    isRefreshing = false;
    if (refreshBtn) {
      refreshBtn.disabled = false;
      refreshBtn.classList.remove('spinning');
    }
  }
}

// Toggle lead collection (pause/resume)
async function toggleCollection() {
  try {
    const result = await chrome.storage.local.get(['collectionPaused']);
    const isPaused = result.collectionPaused || false;
    const newState = !isPaused;

    await chrome.storage.local.set({ collectionPaused: newState });
    updateCollectionStatusUI(newState);

    chrome.runtime.sendMessage({
      type: 'COLLECTION_STATE_CHANGED',
      paused: newState
    });

  } catch (error) {
    console.error('Error toggling collection:', error);
    showToast('Failed to toggle collection status', 'error');
  }
}

// Open dashboard in new tab
function openDashboard() {
  chrome.tabs.create({
    url: FRONTEND_URL + '/dashboard'
  });
}

// Handle connect group
function handleConnectGroup() {
  chrome.tabs.create({
    url: FRONTEND_URL + '/groups/connect'
  });
}

// Handle connect sheets
function handleConnectSheets() {
  chrome.tabs.create({
    url: FRONTEND_URL + '/integrations'
  });
}

// Scan current page for leads
async function scanCurrentPage() {
  const scanBtn = document.getElementById('scan-page-btn');

  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    const tab = tabs[0];

    if (!tab || !tab.url || !tab.url.includes('facebook.com/groups')) {
      showToast('Please navigate to a Facebook Group page first', 'warning');
      return;
    }

    if (scanBtn) {
      scanBtn.disabled = true;
      scanBtn.textContent = 'Scanning...';
    }

    await chrome.tabs.sendMessage(tab.id, { type: 'SCAN_PAGE' });

    showToast('Scanning page for leads...', 'success');

    setTimeout(function() {
      if (scanBtn) {
        scanBtn.disabled = false;
        scanBtn.textContent = 'Scan Current Page';
      }
    }, 3000);

  } catch (error) {
    console.error('Error scanning page:', error);
    showToast('Could not scan page. Make sure you are on a Facebook Group page.', 'error');

    if (scanBtn) {
      scanBtn.disabled = false;
      scanBtn.textContent = 'Scan Current Page';
    }
  }
}

// Show toast notification
function showToast(message, type) {
  type = type || 'info';

  const existingToast = document.querySelector('.toast');
  if (existingToast) {
    existingToast.remove();
  }

  const toast = document.createElement('div');
  toast.className = 'toast toast-' + type;
  toast.textContent = message;

  document.body.appendChild(toast);

  setTimeout(function() {
    toast.classList.add('show');
  }, 10);

  setTimeout(function() {
    toast.classList.remove('show');
    setTimeout(function() {
      toast.remove();
    }, 300);
  }, 3000);
}

// Utility: Escape HTML to prevent XSS
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
