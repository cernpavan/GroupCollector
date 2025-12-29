// Content script for extension authentication page
// This runs on http://localhost:3000/extension-auth

(function() {
  'use strict';
  
  console.log('Extension auth content script loaded');
  
  // Listen for messages from the page (sent via postMessage)
  window.addEventListener('message', (event) => {
    // Only accept messages from same origin
    if (event.origin !== 'http://localhost:3000') {
      return;
    }
    
    if (event.data.type === 'EXTENSION_AUTH_TOKENS') {
      console.log('✅ Received tokens from page, sending to background...');
      
      // Send to background script
      chrome.runtime.sendMessage({
        type: 'AUTH_TOKEN',
        accessToken: event.data.accessToken,
        refreshToken: event.data.refreshToken,
        user: event.data.user
      }, (response) => {
        if (chrome.runtime.lastError) {
          console.error('❌ Error sending to background:', chrome.runtime.lastError);
        } else {
          console.log('Response from background:', response);
          if (response && response.success) {
            console.log('✅ Auth token stored successfully!');
            // Notify page to close
            window.postMessage({ type: 'EXTENSION_AUTH_SUCCESS' }, '*');
            // Close tab after a moment
            setTimeout(() => {
              window.close();
            }, 1500);
          }
        }
      });
    }
  });
  
  // Request tokens from the page
  function requestTokens() {
    console.log('Requesting tokens from page...');
    window.postMessage({ type: 'EXTENSION_REQUEST_TOKENS' }, '*');
  }
  
  // Wait for page to be ready, then request tokens
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      console.log('DOM loaded, requesting tokens in 500ms...');
      setTimeout(requestTokens, 500);
    });
  } else {
    console.log('Page already loaded, requesting tokens in 500ms...');
    setTimeout(requestTokens, 500);
  }
  
  // Fallback: request again after 2 seconds
  setTimeout(requestTokens, 2000);
})();

