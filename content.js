// Content Script for Facebook Group Join Request Pages
// Enhanced version with robust DOM detection and error handling

(function() {
  'use strict';

  // ============================================================================
  // CONFIGURATION
  // ============================================================================

  const CONFIG = {
    DEBUG: true,
    DEBOUNCE_DELAY: 300,
    SCAN_THROTTLE: 1000,
    MUTATION_BATCH_DELAY: 150,
    MAX_RETRY_ATTEMPTS: 3,
    OBSERVER_TIMEOUT: 30000,
    SCROLL_CHECK_INTERVAL: 500,
    LOCAL_STORAGE_MODE: true  // Save locally without backend
  };

  // ============================================================================
  // LOGGING UTILITIES
  // ============================================================================

  const Logger = {
    prefix: '[GroupLeadCollector]',

    log(...args) {
      if (CONFIG.DEBUG) {
        console.log(this.prefix, ...args);
      }
    },

    info(...args) {
      console.info(this.prefix, ...args);
    },

    warn(...args) {
      console.warn(this.prefix, ...args);
    },

    error(...args) {
      console.error(this.prefix, ...args);
    },

    debug(...args) {
      if (CONFIG.DEBUG) {
        console.debug(this.prefix, '[DEBUG]', ...args);
      }
    }
  };

  Logger.info('Content script loaded');

  // ============================================================================
  // STATE MANAGEMENT
  // ============================================================================

  const State = {
    observer: null,
    urlObserver: null,
    capturedLeads: new Set(),
    processedElements: new WeakSet(),
    isScanning: false,
    lastScanTime: 0,
    pendingMutations: [],
    mutationTimeout: null,
    currentGroupInfo: null
  };

  // ============================================================================
  // UTILITY FUNCTIONS
  // ============================================================================

  function debounce(func, wait) {
    let timeout;
    return function executedFunction(...args) {
      const later = () => {
        clearTimeout(timeout);
        func(...args);
      };
      clearTimeout(timeout);
      timeout = setTimeout(later, wait);
    };
  }

  function throttle(func, limit) {
    let inThrottle;
    return function executedFunction(...args) {
      if (!inThrottle) {
        func(...args);
        inThrottle = true;
        setTimeout(() => inThrottle = false, limit);
      }
    };
  }

  function safeQuerySelector(element, selector) {
    try {
      return element.querySelector(selector);
    } catch (e) {
      Logger.debug('Selector failed:', selector, e.message);
      return null;
    }
  }

  function safeQuerySelectorAll(element, selector) {
    try {
      return Array.from(element.querySelectorAll(selector));
    } catch (e) {
      Logger.debug('Selector failed:', selector, e.message);
      return [];
    }
  }

  function queryWithFallbacks(element, selectors) {
    for (const selector of selectors) {
      const result = safeQuerySelector(element, selector);
      if (result) {
        Logger.debug('Selector matched:', selector);
        return result;
      }
    }
    return null;
  }

  function queryAllWithFallbacks(element, selectorGroups) {
    const results = [];
    for (const selector of selectorGroups) {
      const found = safeQuerySelectorAll(element, selector);
      if (found.length > 0) {
        Logger.debug('Selector matched:', selector, 'found:', found.length);
        results.push(...found);
      }
    }
    const seen = new Set();
    return results.filter(el => {
      if (seen.has(el)) return false;
      seen.add(el);
      return true;
    });
  }

  // ============================================================================
  // PAGE DETECTION
  // ============================================================================

  const PageDetector = {
    isPendingMembersPage() {
      const url = window.location.href;
      const urlPatterns = [
        /\/groups\/[^\/]+\/pending/i,
        /\/groups\/[^\/]+\/member-requests/i,
        /\/groups\/[^\/]+\/members\/pending/i
      ];

      if (urlPatterns.some(pattern => pattern.test(url))) {
        Logger.debug('URL matches pending members pattern');
        return true;
      }

      const domIndicators = [
        '[data-pagelet*="PendingMembers"]',
        '[data-pagelet*="MemberRequests"]',
        '[aria-label*="pending" i]',
        '[aria-label*="member request" i]'
      ];

      for (const selector of domIndicators) {
        if (safeQuerySelector(document, selector)) {
          Logger.debug('DOM indicator found:', selector);
          return true;
        }
      }

      const mainContent = document.querySelector('[role="main"]');
      if (mainContent) {
        const text = mainContent.textContent.toLowerCase();
        if (text.includes('pending members') ||
            text.includes('member requests') ||
            (text.includes('approve') && text.includes('decline'))) {
          Logger.debug('Text-based detection matched');
          return true;
        }
      }

      return false;
    },

    isMembershipQuestionsPage() {
      const url = window.location.href;
      const urlPatterns = [
        /\/groups\/[^\/]+\/membership_questions/i,
        /\/groups\/[^\/]+\/member-questions/i,
        /\/groups\/[^\/]+\/membership\/questions/i
      ];

      if (urlPatterns.some(pattern => pattern.test(url))) {
        Logger.debug('URL matches membership questions pattern');
        return true;
      }

      const domIndicators = [
        '[data-pagelet*="MembershipQuestion"]',
        '[data-pagelet*="JoinQuestion"]',
        '[aria-label*="membership question" i]',
        '[aria-label*="answer" i][aria-label*="question" i]'
      ];

      for (const selector of domIndicators) {
        if (safeQuerySelector(document, selector)) {
          Logger.debug('Membership questions DOM indicator found:', selector);
          return true;
        }
      }

      return false;
    },

    isRelevantPage() {
      return this.isPendingMembersPage() || this.isMembershipQuestionsPage();
    },

    getPageType() {
      if (this.isMembershipQuestionsPage()) return 'membership_questions';
      if (this.isPendingMembersPage()) return 'pending_members';
      return 'unknown';
    }
  };

  // ============================================================================
  // DOM SELECTORS - Multiple fallbacks for Facebook's dynamic classes
  // ============================================================================

  const Selectors = {
    joinRequestCards: [
      '[data-pagelet*="MembershipQuestion"]',
      '[data-pagelet*="PendingMember"]',
      '[data-pagelet*="MemberRequest"]',
      'div[role="article"][aria-describedby]',
      'div[role="listitem"][data-visualcompletion]',
      '[role="main"] div[role="article"]',
      '[role="feed"] > div > div[data-visualcompletion]',
      'div[data-visualcompletion="ignore-dynamic"]',
      'div[role="row"]',
      'div[role="listitem"]'
    ],

    profileLinks: [
      'a[href*="/user/"]',
      'a[href*="profile.php?id="]',
      'a[data-hovercard-prefer-more-content-show]',
      'a[data-hovercard]',
      'h2 a[role="link"]',
      'h3 a[role="link"]',
      'span[dir="auto"] > a[role="link"]',
      'a[href^="https://www.facebook.com/"][role="link"]:not([href*="/groups/"]):not([href*="/help"]):not([href*="photo"]):not([href*="video"]):not([href*="policies"])',
      'a[href*="facebook.com"]:not([href*="groups"]):not([href*="photo"]):not([href*="video"]):not([href*="help"]):not([href*="policies"])'
    ],

    nameElements: [
      'h2 a[role="link"] span',
      'h3 a[role="link"] span',
      'a[role="link"] strong',
      'a[role="link"] span[dir="auto"]',
      '[data-hovercard] span',
      'a[role="link"]:first-of-type span:not([class*="timestamp"])'
    ],

    questionContainers: [
      '[data-pagelet*="Question"]',
      '[data-pagelet*="MembershipAnswer"]',
      '[aria-label*="question" i]',
      '[aria-label*="answer" i]',
      'div[role="article"] > div > div > div'
    ],

    questionText: [
      'span[dir="auto"]:first-child',
      'strong',
      'div > span:first-of-type'
    ],

    answerText: [
      'span[dir="auto"]:last-child',
      'span:not(strong)',
      'div > span:last-of-type'
    ],

    groupName: [
      'h1[id] a',
      'h1[id] span',
      '[role="banner"] h1',
      '[data-pagelet="GroupsPageContent"] h1',
      'a[href*="/groups/"][role="link"] span[dir="auto"]',
      '[aria-label*="group" i] h1'
    ],

    actionButtons: [
      '[aria-label*="Approve" i]',
      '[aria-label*="Decline" i]',
      '[aria-label*="Accept" i]',
      '[aria-label*="Reject" i]',
      'div[role="button"]'
    ],

    scrollContainer: [
      '[role="main"]',
      '[data-pagelet="GroupsPageContent"]',
      'div[style*="overflow"][style*="auto"]'
    ]
  };

  // ============================================================================
  // DATA EXTRACTION
  // ============================================================================

  const DataExtractor = {
    extractProfileIdFromUrl(url) {
      if (!url) return null;
      try {
        const urlObj = new URL(url);
        const idParam = urlObj.searchParams.get('id');
        if (idParam && /^\d+$/.test(idParam)) return idParam;
        const userMatch = url.match(/\/user\/(\d+)/);
        if (userMatch) return userMatch[1];
        const pathname = urlObj.pathname;
        const peopleMatch = pathname.match(/\/people\/[^\/]+\/(\d+)/);
        if (peopleMatch) return peopleMatch[1];
        const parts = pathname.split('/').filter(p => p && !['profile.php', 'people', 'groups', 'photo', 'video', 'posts'].includes(p));
        if (parts.length > 0) {
          const candidate = parts[0];
          if (!['watch', 'marketplace', 'gaming', 'events', 'news'].includes(candidate)) return candidate;
        }
        return null;
      } catch (error) {
        Logger.error('Error extracting profile ID:', error);
        return null;
      }
    },

    extractGroupIdFromUrl(url) {
      if (!url) url = window.location.href;
      try {
        const numericMatch = url.match(/\/groups\/(\d+)/);
        if (numericMatch) return { id: numericMatch[1], type: 'numeric', raw: numericMatch[1] };
        const customMatch = url.match(/\/groups\/([a-zA-Z][a-zA-Z0-9._-]*)/);
        if (customMatch) return { id: customMatch[1], type: 'custom', raw: customMatch[1] };
        return null;
      } catch (error) {
        Logger.error('Error extracting group ID:', error);
        return null;
      }
    },

    extractGroupName() {
      const element = queryWithFallbacks(document, Selectors.groupName);
      if (element) return element.textContent.trim().replace(/\s+/g, ' ').substring(0, 200);
      const title = document.title;
      const groupMatch = title.match(/^(.+?)\s*[|\-]/);
      if (groupMatch) return groupMatch[1].trim();
      return 'Unknown Group';
    },

    // Extract email addresses from questions/answers text
    extractEmailFromQuestions(questions) {
      Logger.info('extractEmailFromQuestions called with:', JSON.stringify(questions));

      if (!questions || questions.length === 0) {
        Logger.debug('No questions provided for email extraction');
        return null;
      }

      // Email regex pattern - matches common email formats
      const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi;

      for (const qa of questions) {
        Logger.debug('Checking Q&A pair:', JSON.stringify(qa));

        // Check in the answer first (most likely location)
        if (qa.answer) {
          Logger.debug('Checking answer for email:', qa.answer);
          const answerMatches = qa.answer.match(emailRegex);
          if (answerMatches && answerMatches.length > 0) {
            const cleanedEmail = this.cleanExtractedEmail(answerMatches[0]);
            Logger.info('Found email in answer:', answerMatches[0], '-> cleaned:', cleanedEmail);
            return cleanedEmail;
          }
        }

        // Also check in the question text (less common but possible)
        if (qa.question) {
          Logger.debug('Checking question for email:', qa.question);
          const questionMatches = qa.question.match(emailRegex);
          if (questionMatches && questionMatches.length > 0) {
            const cleanedEmail = this.cleanExtractedEmail(questionMatches[0]);
            Logger.info('Found email in question:', questionMatches[0], '-> cleaned:', cleanedEmail);
            return cleanedEmail;
          }
        }
      }

      Logger.debug('No email found in any Q&A pairs');
      return null;
    },

    // Try to expand "View answers" link if it exists
    expandViewAnswers(cardElement) {
      const viewAnswersTexts = ['View answers', 'See answers', 'Show answers', 'View response', 'See response'];
      const allElements = cardElement.querySelectorAll('span, div, a');

      for (const el of allElements) {
        const text = el.textContent.trim();
        if (viewAnswersTexts.some(t => text.toLowerCase().includes(t.toLowerCase()))) {
          Logger.info('Found "View answers" element, clicking:', text);
          const clickable = el.closest('[role="button"]') || el.closest('a') || el;
          if (clickable) {
            try {
              clickable.click();
              Logger.info('Clicked View answers');
              return true;
            } catch (e) {
              Logger.debug('Failed to click View answers:', e);
            }
          }
        }
      }
      return false;
    },

    extractQuestionsAndAnswers(cardElement) {
      Logger.info('extractQuestionsAndAnswers called');

      // First, try to expand "View answers" if collapsed
      const expanded = this.expandViewAnswers(cardElement);
      if (expanded) {
        Logger.info('Expanded view answers, waiting for content...');
      }

      // Collect all Q&A pairs from multiple methods
      let allQuestions = [];

      // Method 1: Find Q&A pairs using div traversal
      const qaPairs = this.findQAPairs(cardElement);
      Logger.info('findQAPairs found:', qaPairs.length, 'pairs:', JSON.stringify(qaPairs));
      allQuestions = allQuestions.concat(qaPairs);

      // Method 2: Look for question containers
      const questionContainers = queryAllWithFallbacks(cardElement, Selectors.questionContainers);
      Logger.debug('Found', questionContainers.length, 'question containers');
      questionContainers.forEach(container => {
        const q = this.extractQuestionFromContainer(container);
        const a = this.extractAnswerFromContainer(container);
        Logger.debug('Container Q:', q, 'A:', a);
        if (q && a && q !== a) {
          // Avoid duplicates
          const exists = allQuestions.some(qa =>
            qa.question.toLowerCase() === q.toLowerCase()
          );
          if (!exists) {
            allQuestions.push({ question: q, answer: a });
          }
        }
      });

      // Method 3: Fallback to extracting from raw text
      const textQA = this.extractQAFromText(cardElement);
      Logger.info('extractQAFromText found:', JSON.stringify(textQA));
      textQA.forEach(qa => {
        const exists = allQuestions.some(existing =>
          existing.question.toLowerCase() === qa.question.toLowerCase()
        );
        if (!exists) {
          allQuestions.push(qa);
        }
      });

      // Filter and clean all collected Q&A pairs
      const finalFiltered = this.filterAndCleanQAPairs(allQuestions);
      Logger.info('Final questions after all methods:', JSON.stringify(finalFiltered));
      return finalFiltered;
    },

    // Final cleanup and filtering of Q&A pairs before returning
    filterAndCleanQAPairs(pairs) {
      if (!pairs || pairs.length === 0) return [];

      // Patterns that indicate unwanted metadata in questions or answers
      const unwantedPatterns = [
        /^\d+\s+groups?\s+in\s+common$/i,
        /^joined\s+facebook/i,
        /^requested\s+\d+/i,
        /^(approve|decline|capture|view\s+profile)$/i,
        /^(pending|approved|declined)$/i,
        /^\d+\s+(mutual\s+)?friends?$/i,
        /^(see|show|hide|more|less)\s/i,
        /^(member\s+since|joined)/i,
        /^no\s+answer/i,
      ];

      const isUnwanted = (text) => {
        if (!text || text.trim().length === 0) return true;
        const trimmed = text.trim();
        return unwantedPatterns.some(pattern => pattern.test(trimmed));
      };

      return pairs.filter(pair => {
        // Filter out pairs with unwanted questions or answers
        if (isUnwanted(pair.question) || isUnwanted(pair.answer)) {
          Logger.debug('Filtering out unwanted Q&A pair:', pair);
          return false;
        }
        // Filter out pairs where question and answer are essentially the same
        if (pair.question.toLowerCase().trim() === pair.answer.toLowerCase().trim()) {
          return false;
        }
        return true;
      }).map(pair => ({
        question: pair.question.trim(),
        answer: this.cleanAnswer(pair.answer)
      }));
    },

    findQAPairs(element) {
      const pairs = [];
      const divs = element.querySelectorAll('div');
      let currentQuestion = null;
      let questionDiv = null;

      // Facebook metadata patterns to filter out (these are NOT questions)
      const metadataPatterns = [
        /^\d+\s+groups?\s+in\s+common$/i,           // "2 groups in common"
        /^joined\s+facebook\s+\d+\s+(day|week|month|year)s?\s+ago$/i, // "Joined Facebook 5 days ago"
        /^requested\s+\d+\s+(minute|hour|day|week|month)s?\s+ago$/i,  // "Requested 5 minutes ago"
        /^(approve|decline|view\s+profile|capture|cancel|close|submit|confirm)$/i, // Button labels
        /^(pending|approved|declined|rejected)$/i,  // Status labels
        /^(mutual\s+friends?|friends?\s+in\s+common)$/i, // Friend info
        /^(admin|moderator|member|invited\s+by)$/i, // Role labels
        /^\d+\s+(mutual\s+)?friends?$/i,            // "5 mutual friends"
        /^(see|show|hide|more|less|view)\s*(all|details)?$/i, // Navigation/toggle labels
        /^(about|info|details|profile)$/i,          // Section labels
        /^(public|private|visible\s+to)$/i,         // Visibility labels
        /^(lives?\s+in|from|works?\s+at|studied\s+at)/i, // Profile metadata
        /^(joined|member\s+since)/i,                // Membership metadata
        /^no\s+answer(\s+provided)?$/i,             // Empty answer indicators
        /^(answer|question)\s*:?$/i,                // Generic labels
      ];

      // Check if text is Facebook metadata (should be filtered out)
      const isMetadata = (text) => {
        const trimmed = text.trim();
        if (trimmed.length === 0) return true;
        return metadataPatterns.some(pattern => pattern.test(trimmed));
      };

      // Common question patterns (with or without question marks)
      const questionPatterns = [
        /\?$/,                                    // Ends with question mark
        /^(enter|provide|what|share|your|tell|why|how|when|where|who|which|describe|explain|do you|are you|have you|can you|will you|would you)/i, // Common question starters
        /email|gmail|phone|mobile|number|name|website|link|business|company|reason|purpose|pet|age|city|location|address|country|occupation|job|work|interest|hobby/i,   // Common field keywords
        /^[A-Z].*[:?]$/,                          // Starts with capital, ends with : or ?
        /^[A-Z][a-z]+(\s+[a-z]+){1,8}\??$/        // Sentence-like text (capital start, 2-9 words)
      ];

      const isLikelyQuestion = (text) => {
        if (text.length > 500 || text.length < 3) return false;
        // First check if it's metadata - if so, it's NOT a question
        if (isMetadata(text)) return false;

        // IMPORTANT: If text looks like an actual answer (email address or phone number),
        // it should NOT be considered a question, even if it contains keywords like "gmail"
        // This fixes the bug where "user@gmail.com" was being treated as a question
        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (emailPattern.test(text.trim())) {
          Logger.debug('Text is an email address, not a question:', text);
          return false;
        }

        // If text is mostly digits (phone number), it's not a question
        const digitsOnly = text.replace(/[\s\-\(\)\+\.]/g, '');
        if (/^\d{5,}$/.test(digitsOnly)) {
          Logger.debug('Text is a phone number, not a question:', text);
          return false;
        }

        const matches = questionPatterns.some(pattern => pattern.test(text));
        if (matches) {
          Logger.debug('Text matched question pattern:', text);
        }
        return matches;
      };

      // Validate that an answer makes sense for the question
      const isValidAnswer = (question, answer) => {
        if (!answer || answer.length === 0) return false;
        if (isMetadata(answer)) return false;

        const lowerQuestion = question.toLowerCase();
        const lowerAnswer = answer.toLowerCase();

        // Email validation: if question asks for email/gmail, answer should look like an email
        if (lowerQuestion.includes('email') || lowerQuestion.includes('gmail')) {
          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          // Be lenient - accept if it contains an email-like pattern or is clearly an email
          const containsEmail = /[^\s@]+@[^\s@]+\.[^\s@]+/.test(answer);
          if (!containsEmail && !emailRegex.test(answer.trim())) {
            Logger.debug('Answer does not look like email for email question:', answer);
            return false;
          }
        }

        // Phone validation: if question asks for phone, answer should have digits (be lenient)
        if (lowerQuestion.includes('phone') || lowerQuestion.includes('mobile') || lowerQuestion.includes('contact number')) {
          const hasDigits = /\d{5,}/.test(answer.replace(/[\s\-\(\)\.+]/g, ''));
          if (!hasDigits) {
            Logger.debug('Answer does not look like phone for phone question:', answer);
            // Be lenient - still accept if it has some digits
            if (!/\d/.test(answer)) {
              return false;
            }
          }
        }

        // Answer should not be the same as the question
        if (lowerAnswer === lowerQuestion) return false;

        // Answer should not be a subset of the question or vice versa
        if (lowerQuestion.includes(lowerAnswer) && answer.length < 20) return false;

        return true;
      };

      // Skip words for buttons and navigation
      const skipWords = ['approve', 'decline', 'view', 'more', 'see', 'show', 'hide', 'pending', 'requested', 'capture', 'cancel', 'close', 'submit', 'confirm', 'profile'];

      divs.forEach(div => {
        const text = div.textContent.trim();
        const isNotButton = !div.closest('[role="button"]');
        const isNotLink = div.tagName !== 'A' && !div.closest('a');

        // Skip metadata text entirely
        if (isMetadata(text)) {
          return;
        }

        // Check if this looks like a question
        if (isLikelyQuestion(text) && isNotButton) {
          currentQuestion = text;
          questionDiv = div;
        } else if (currentQuestion && text && text !== currentQuestion && text.length < 1000 && text.length > 0) {
          // This might be an answer
          if (isNotButton && isNotLink && text.length > 0) {
            const lowerText = text.toLowerCase();
            const isSkipWord = skipWords.some(w => lowerText === w || lowerText.startsWith(w + ' '));

            if (!isSkipWord && isValidAnswer(currentQuestion, text)) {
              pairs.push({ question: currentQuestion, answer: this.cleanAnswer(text) });
              currentQuestion = null;
              questionDiv = null;
            }
          }
        }
      });
      return pairs;
    },

    // Clean up answer text before saving
    cleanAnswer(text) {
      if (!text) return '';
      let cleaned = text.trim();
      // Remove leading/trailing quotes if they're unbalanced
      if ((cleaned.startsWith('"') && !cleaned.endsWith('"')) ||
          (cleaned.endsWith('"') && !cleaned.startsWith('"'))) {
        cleaned = cleaned.replace(/^"|"$/g, '');
      }
      // Normalize whitespace
      cleaned = cleaned.replace(/\s+/g, ' ');
      return cleaned;
    },

    // Clean extracted email by removing garbage prefixes
    cleanExtractedEmail(rawEmail) {
      if (!rawEmail) return null;

      let email = rawEmail.toLowerCase();
      const atIndex = email.indexOf('@');

      if (atIndex <= 0) return email;

      let localPart = email.substring(0, atIndex);
      const domain = email.substring(atIndex);

      // Common garbage prefixes that get concatenated with emails
      // These come from Facebook metadata like "4 days ago" and field labels like "gmail:"
      const garbagePrefixes = [
        'ago',           // from "X days ago"
        'gmail',         // from label "gmail:"
        'email',         // from label "email:"
        'mail',          // from label "mail:"
        'yahoo',         // from label
        'hotmail',       // from label
        'outlook',       // from label
        'address',       // from "email address:"
        'contact',       // from "contact:"
        'minutes',       // from "X minutes ago"
        'hours',         // from "X hours ago"
        'days',          // from "X days ago"
        'weeks',         // from "X weeks ago"
        'months',        // from "X months ago"
        'years',         // from "X years ago"
      ];

      // Repeatedly remove garbage prefixes from the local part
      let cleaned = true;
      let iterations = 0;
      while (cleaned && iterations < 10) {
        cleaned = false;
        iterations++;
        for (const garbage of garbagePrefixes) {
          if (localPart.startsWith(garbage)) {
            localPart = localPart.substring(garbage.length);
            cleaned = true;
            Logger.debug('Removed garbage prefix:', garbage, '-> remaining:', localPart);
            break;
          }
        }
      }

      // Make sure we still have a valid local part
      if (localPart.length === 0) {
        Logger.warn('Email local part empty after cleanup, returning original');
        return rawEmail.toLowerCase();
      }

      const cleanedEmail = localPart + domain;
      Logger.info('Cleaned email:', rawEmail, '->', cleanedEmail);
      return cleanedEmail;
    },

    extractQuestionFromContainer(container) {
      const allText = container.textContent;
      const questionMatch = allText.match(/([^.!?\n]+\?)/);
      if (questionMatch) return questionMatch[1].trim();
      const qElement = queryWithFallbacks(container, Selectors.questionText);
      if (qElement) return qElement.textContent.trim();
      return null;
    },

    extractAnswerFromContainer(container) {
      const aElement = queryWithFallbacks(container, Selectors.answerText);
      if (aElement) {
        const text = aElement.textContent.trim();
        if (!text.endsWith('?')) return text;
      }
      return null;
    },

    extractQAFromText(element) {
      const questions = [];
      const text = element.textContent;

      // Pattern 1: Question ending with ? followed by answer
      const qaPattern = /([^.!?\n]+\?)\s*([^?]+?)(?=\n|$|[^.!?\n]+\?)/g;
      let match;
      while ((match = qaPattern.exec(text)) !== null) {
        const question = match[1].trim();
        const answer = match[2].trim();
        if (question && answer && answer.length > 0 && answer.length < 1000) {
          questions.push({ question, answer });
        }
      }

      // Pattern 2: Look for consecutive spans that might be Q&A pairs
      const spans = element.querySelectorAll('span[dir="auto"]');
      const spanTexts = Array.from(spans).map(s => s.textContent.trim()).filter(t => t.length > 0);
      Logger.debug('Found span texts:', spanTexts);

      for (let i = 0; i < spanTexts.length - 1; i++) {
        const potential_q = spanTexts[i];
        const potential_a = spanTexts[i + 1];

        // Skip if either is too short or too long
        if (potential_q.length < 3 || potential_q.length > 200) continue;
        if (potential_a.length < 1 || potential_a.length > 500) continue;

        // Check if this looks like a Q&A pair
        const isQuestion = /\?$/.test(potential_q) ||
          /^(what|who|why|how|when|where|which|enter|provide|share|your|tell)/i.test(potential_q) ||
          /email|phone|name|pet|age|number|mobile/i.test(potential_q);

        if (isQuestion) {
          // Avoid duplicates
          const exists = questions.some(q =>
            q.question.toLowerCase() === potential_q.toLowerCase() ||
            q.answer.toLowerCase() === potential_a.toLowerCase()
          );
          if (!exists) {
            Logger.debug('Found Q&A from spans:', potential_q, '->', potential_a);
            questions.push({ question: potential_q, answer: potential_a });
          }
        }
      }

      return questions;
    },

    extractLeadData(cardElement) {
      try {
        Logger.debug('Extracting lead data from card...');

        // Try multiple methods to find profile link
        let profileLink = null;
        let profileUrl = null;
        let profileId = null;

        // Method 1: Standard selectors
        profileLink = queryWithFallbacks(cardElement, Selectors.profileLinks);
        if (profileLink) {
          profileUrl = profileLink.href;
          // Make sure it's not a group link
          if (profileUrl && profileUrl.includes('/groups/')) {
            Logger.debug('Found link is a group link, skipping:', profileUrl);
            profileLink = null;
            profileUrl = null;
          }
        }

        // Method 2: Find ANY link that's NOT a group link
        if (!profileLink) {
          const allLinks = cardElement.querySelectorAll('a[href]');
          Logger.debug('Searching through', allLinks.length, 'links in card');
          for (const link of allLinks) {
            const href = link.href || '';
            // Skip group links, help links, etc.
            if (href.includes('/groups/') || href.includes('/help') ||
                href.includes('photo') || href.includes('video') ||
                href.includes('policies') || href.includes('#') ||
                !href.includes('facebook.com')) {
              continue;
            }
            Logger.debug('Found potential profile link:', href);
            profileLink = link;
            profileUrl = href;
            break;
          }
        }

        // Method 3: Look for links with specific patterns (user ID, profile)
        if (!profileLink) {
          const userLink = cardElement.querySelector('a[href*="/user/"], a[href*="profile.php"]');
          if (userLink) {
            profileLink = userLink;
            profileUrl = userLink.href;
            Logger.debug('Found user link:', profileUrl);
          }
        }

        // Method 4: Look for the name element and get its parent link
        if (!profileLink) {
          const nameSpans = cardElement.querySelectorAll('span[dir="auto"]');
          for (const span of nameSpans) {
            const text = span.textContent.trim();
            // Look for name-like text (2-50 chars, no special chars)
            if (text.length >= 2 && text.length <= 50 &&
                !text.includes('\n') && !text.match(/^\d+$/) &&
                !text.includes('Requested') && !text.includes('ago') &&
                !text.includes('common') && !text.includes('Joined')) {
              // Check if parent or ancestor is a link
              let parent = span.parentElement;
              for (let i = 0; i < 5 && parent; i++) {
                if (parent.tagName === 'A' && parent.href) {
                  const href = parent.href;
                  if (!href.includes('/groups/') && href.includes('facebook.com')) {
                    Logger.debug('Found name link:', text, '->', href);
                    profileLink = parent;
                    profileUrl = href;
                    break;
                  }
                }
                parent = parent.parentElement;
              }
              if (profileLink) break;
            }
          }
        }

        // Method 5: Extract name directly and generate a placeholder profile ID
        let name = null;
        const nameElement = queryWithFallbacks(cardElement, Selectors.nameElements);
        if (nameElement) {
          name = nameElement.textContent.trim();
        }

        // Also try to find name from any prominent text in the card
        if (!name || name.length === 0) {
          const spans = cardElement.querySelectorAll('span[dir="auto"], strong');
          for (const span of spans) {
            const text = span.textContent.trim();
            // Look for name-like text (first significant text that looks like a name)
            if (text.length >= 2 && text.length <= 50 &&
                !text.includes('\n') && !text.match(/^\d+$/) &&
                !text.includes('Requested') && !text.includes('ago') &&
                !text.includes('common') && !text.includes('Joined') &&
                !text.includes('Approve') && !text.includes('Decline') &&
                !text.includes('group') && !text.includes('Filter')) {
              name = text;
              Logger.debug('Found name from span:', name);
              break;
            }
          }
        }

        if (profileLink) {
          name = name || profileLink.textContent.trim();
        }

        // If we still don't have a profile link but have a name, try to work with what we have
        if (!profileUrl && name) {
          Logger.debug('No profile URL found, but have name:', name);
          // Generate a unique ID based on name and timestamp
          profileId = 'name_' + name.replace(/\s+/g, '_').toLowerCase() + '_' + Date.now();
          profileUrl = 'unknown';
        } else if (profileUrl) {
          profileId = this.extractProfileIdFromUrl(profileUrl);
        }

        if (!profileId) {
          Logger.debug('Could not extract profile ID');
          // Last resort: use the card's position/content hash
          const cardText = cardElement.textContent.substring(0, 100);
          profileId = 'card_' + btoa(cardText).substring(0, 20);
          Logger.debug('Using fallback profile ID:', profileId);
        }

        if (!name || name.length === 0) {
          Logger.debug('Could not extract name');
          return null;
        }

        name = name.replace(/\s+/g, ' ').substring(0, 200);
        const groupInfo = this.extractGroupIdFromUrl(window.location.href);
        if (!groupInfo) { Logger.debug('Could not extract group ID'); return null; }
        const groupName = this.extractGroupName();
        const questions = this.extractQuestionsAndAnswers(cardElement);
        const uniqueId = groupInfo.raw + '_' + profileId;

        // Extract email from questions/answers
        let email = this.extractEmailFromQuestions(questions);

        // Fallback: scan the raw card text for email if not found in questions
        if (!email) {
          const cardText = cardElement.textContent || '';
          const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/gi;
          const emailMatches = cardText.match(emailRegex);
          if (emailMatches && emailMatches.length > 0) {
            email = this.cleanExtractedEmail(emailMatches[0]);
            Logger.info('Found email in raw card text (cleaned):', email);
          }
        }

        if (email) {
          Logger.info('Final extracted email:', email);
        } else {
          Logger.debug('No email found in card');
        }

        if (State.capturedLeads.has(uniqueId)) {
          Logger.debug('Lead already captured:', uniqueId);
          return null;
        }

        Logger.info('Successfully extracted lead:', name, 'ID:', profileId, email ? 'Email: ' + email : '');
        return {
          uniqueId,
          name,
          email,
          facebookProfileId: profileId,
          profileUrl: profileUrl || 'unknown',
          groupId: groupInfo.raw,
          groupIdType: groupInfo.type,
          groupName,
          questions,
          pageType: PageDetector.getPageType(),
          capturedAt: new Date().toISOString(),
          userAgent: navigator.userAgent,
          sourceUrl: window.location.href
        };
      } catch (error) {
        Logger.error('Error extracting lead data:', error);
        return null;
      }
    }
  };

  // ============================================================================
  // LEAD CAPTURE
  // ============================================================================

  const LeadCapture = {
    async captureLead(lead, buttonElement) {
      if (!lead || State.capturedLeads.has(lead.uniqueId)) {
        if (buttonElement) {
          this.updateButtonState(buttonElement, 'already-captured');
        }
        return false;
      }

      Logger.info('Capturing lead:', lead.name, lead.uniqueId);
      Logger.info('Lead data with email:', JSON.stringify({
        name: lead.name,
        email: lead.email,
        questions: lead.questions
      }));

      // Update button to loading state
      if (buttonElement) {
        this.updateButtonState(buttonElement, 'loading');
      }

      State.capturedLeads.add(lead.uniqueId);

      // LOCAL STORAGE MODE: Save locally first, then try backend
      if (CONFIG.LOCAL_STORAGE_MODE) {
        try {
          await this.saveLeadLocally(lead);
          Logger.info('Lead saved locally:', lead.name);
          if (buttonElement) {
            this.updateButtonState(buttonElement, 'captured');
          }
          this.highlightCapturedCard(lead);
          this.showNotification('Saved: ' + lead.name, 'success');

          // Try to sync to backend in background (non-blocking)
          this.syncToBackend(lead).catch(err => {
            Logger.debug('Backend sync failed (will retry later):', err.message);
          });

          return true;
        } catch (localError) {
          Logger.error('Error saving locally:', localError);
        }
      }

      // Try backend if local mode is off or local save failed
      try {
        // Add timeout to prevent hanging
        const timeoutPromise = new Promise((_, reject) => {
          setTimeout(() => reject(new Error('Request timeout - is the backend server running?')), 10000);
        });

        const messagePromise = chrome.runtime.sendMessage({ type: 'CAPTURE_LEAD', data: lead });

        const response = await Promise.race([messagePromise, timeoutPromise]);

        if (response && response.success) {
          Logger.info('Lead captured successfully:', lead.name);
          if (buttonElement) {
            this.updateButtonState(buttonElement, 'captured');
          }
          this.highlightCapturedCard(lead);
          this.showNotification('Captured: ' + lead.name, 'success');
          return true;
        } else {
          const errorMsg = response?.error || 'Unknown error';
          Logger.error('Failed to capture lead:', errorMsg);
          State.capturedLeads.delete(lead.uniqueId);
          if (buttonElement) {
            this.updateButtonState(buttonElement, 'error');
          }
          // Show more helpful error message
          if (errorMsg.includes('auth') || errorMsg.includes('token') || errorMsg.includes('401')) {
            this.showNotification('Please login first (click extension icon)', 'error');
          } else if (errorMsg.includes('network') || errorMsg.includes('fetch')) {
            this.showNotification('Backend server not running', 'error');
          } else {
            this.showNotification('Failed: ' + errorMsg.substring(0, 50), 'error');
          }
          return false;
        }
      } catch (error) {
        Logger.error('Error sending lead to background:', error);
        State.capturedLeads.delete(lead.uniqueId);
        if (buttonElement) {
          this.updateButtonState(buttonElement, 'error');
        }
        // Show helpful error message
        if (error.message.includes('timeout')) {
          this.showNotification('Timeout - check if backend is running', 'error');
        } else if (error.message.includes('Extension context')) {
          this.showNotification('Please refresh the page', 'error');
        } else {
          this.showNotification('Connection error - check console', 'error');
        }
        return false;
      }
    },

    // Save lead to Chrome local storage
    async saveLeadLocally(lead) {
      return new Promise((resolve, reject) => {
        chrome.storage.local.get(['localLeads'], (result) => {
          const leads = result.localLeads || [];
          leads.push({
            ...lead,
            savedAt: new Date().toISOString(),
            synced: false
          });
          chrome.storage.local.set({ localLeads: leads }, () => {
            if (chrome.runtime.lastError) {
              reject(chrome.runtime.lastError);
            } else {
              resolve();
            }
          });
        });
      });
    },

    // Try to sync lead to backend (non-blocking)
    async syncToBackend(lead) {
      try {
        Logger.info('Attempting to sync lead to backend:', lead.name);

        // First, test background script connectivity with a PING
        Logger.info('Testing background script connectivity...');
        const pingResponse = await new Promise((resolve) => {
          const pingTimeout = setTimeout(() => {
            Logger.error('PING timeout - background script not responding');
            resolve({ success: false, error: 'Background script not responding to PING' });
          }, 5000);

          try {
            chrome.runtime.sendMessage({ type: 'PING' }, (response) => {
              clearTimeout(pingTimeout);
              if (chrome.runtime.lastError) {
                Logger.error('PING runtime error:', chrome.runtime.lastError.message);
                resolve({ success: false, error: chrome.runtime.lastError.message });
              } else {
                Logger.info('PING response:', response);
                resolve(response || { success: false, error: 'No PING response' });
              }
            });
          } catch (e) {
            clearTimeout(pingTimeout);
            Logger.error('PING exception:', e.message);
            resolve({ success: false, error: e.message });
          }
        });

        if (!pingResponse.success) {
          Logger.error('Background script not responding. Try reloading the extension.');
          return false;
        }
        Logger.info('Background script is responsive, proceeding with sync...');
        Logger.info('Sending lead with email:', lead.email || 'no email');

        // Use callback-based sendMessage wrapped in Promise (more reliable than Promise.race)
        const response = await new Promise((resolve) => {
          const timeoutId = setTimeout(() => {
            Logger.warn('Sync timeout for:', lead.name);
            resolve({ success: false, error: 'Sync timeout - background script not responding' });
          }, 15000);

          try {
            Logger.info('Sending CAPTURE_LEAD message for:', lead.name);
            chrome.runtime.sendMessage({ type: 'CAPTURE_LEAD', data: lead }, (response) => {
              clearTimeout(timeoutId);
              Logger.info('CAPTURE_LEAD response received:', response);
              if (chrome.runtime.lastError) {
                Logger.error('Runtime error:', chrome.runtime.lastError.message);
                resolve({ success: false, error: chrome.runtime.lastError.message });
              } else {
                resolve(response || { success: false, error: 'No response from background' });
              }
            });
          } catch (e) {
            clearTimeout(timeoutId);
            resolve({ success: false, error: e.message });
          }
        });

        Logger.info('Sync response:', response);

        if (response && response.success) {
          Logger.info('Lead synced successfully:', lead.name);
          // Mark as synced in local storage
          chrome.storage.local.get(['localLeads'], (result) => {
            const leads = result.localLeads || [];
            const index = leads.findIndex(l => l.uniqueId === lead.uniqueId);
            if (index !== -1) {
              leads[index].synced = true;
              leads[index].syncedAt = new Date().toISOString();
              chrome.storage.local.set({ localLeads: leads });
              Logger.info('Marked as synced in local storage');
            }
          });
          this.showNotification('Synced to database: ' + lead.name, 'success');
          return true;
        } else {
          const error = response?.error || 'Unknown sync error';
          Logger.error('Sync failed:', error);
          this.showNotification('Sync failed: ' + error.substring(0, 30), 'warning');
          return false;
        }
      } catch (error) {
        Logger.error('Sync error:', error.message);
        return false;
      }
    },

    // Sync all unsynced leads to backend
    async syncAllLeads() {
      return new Promise((resolve) => {
        chrome.storage.local.get(['localLeads'], async (result) => {
          const leads = result.localLeads || [];
          const unsyncedLeads = leads.filter(l => !l.synced);

          if (unsyncedLeads.length === 0) {
            this.showNotification('All leads already synced!', 'info');
            resolve({ synced: 0, failed: 0 });
            return;
          }

          Logger.info('Syncing', unsyncedLeads.length, 'unsynced leads...');
          let synced = 0;
          let failed = 0;

          for (const lead of unsyncedLeads) {
            try {
              const success = await this.syncToBackend(lead);
              if (success) {
                synced++;
              } else {
                failed++;
              }
              // Small delay between syncs
              await new Promise(r => setTimeout(r, 500));
            } catch (e) {
              failed++;
            }
          }

          this.showNotification(`Synced: ${synced}, Failed: ${failed}`, synced > 0 ? 'success' : 'warning');
          resolve({ synced, failed });
        });
      });
    },

    updateButtonState(button, state) {
      switch (state) {
        case 'loading':
          button.disabled = true;
          button.innerHTML = '<span class="glc-spinner"></span> Capturing...';
          button.style.backgroundColor = '#6c757d';
          break;
        case 'captured':
          button.disabled = true;
          button.innerHTML = '✓ Captured';
          button.style.backgroundColor = '#4CAF50';
          button.style.cursor = 'default';
          break;
        case 'already-captured':
          button.disabled = true;
          button.innerHTML = '✓ Already Captured';
          button.style.backgroundColor = '#4CAF50';
          button.style.cursor = 'default';
          break;
        case 'error':
          button.disabled = false;
          button.innerHTML = '⚠ Retry';
          button.style.backgroundColor = '#f44336';
          break;
        default:
          button.disabled = false;
          button.innerHTML = '📥 Capture';
          button.style.backgroundColor = '#1877f2';
      }
    },

    highlightCapturedCard(lead) {
      const cards = queryAllWithFallbacks(document, Selectors.joinRequestCards);
      for (const card of cards) {
        const profileLink = queryWithFallbacks(card, Selectors.profileLinks);
        if (profileLink && profileLink.href.includes(lead.facebookProfileId)) { this.applyHighlightStyles(card); break; }
      }
    },

    applyHighlightStyles(element) {
      if (element.dataset.glcCaptured) return;
      element.dataset.glcCaptured = 'true';
      element.style.borderLeft = '4px solid #4CAF50';
      element.style.backgroundColor = 'rgba(76, 175, 80, 0.05)';
      element.style.transition = 'all 0.3s ease';
    },

    showNotification(message, type) {
      type = type || 'info';
      const existing = document.querySelector('.glc-notification');
      if (existing) existing.remove();
      const colors = { success: '#4CAF50', error: '#f44336', info: '#2196F3', warning: '#ff9800' };
      const notification = document.createElement('div');
      notification.className = 'glc-notification';
      notification.textContent = message;
      notification.style.cssText = 'position: fixed; bottom: 20px; right: 20px; background: ' + (colors[type] || colors.info) + '; color: white; padding: 12px 20px; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.2); z-index: 10000; font-family: -apple-system, BlinkMacSystemFont, sans-serif; font-size: 14px; animation: glcSlideIn 0.3s ease;';
      if (!document.querySelector('#glc-styles')) {
        const style = document.createElement('style');
        style.id = 'glc-styles';
        style.textContent = '@keyframes glcSlideIn { from { transform: translateX(100%); opacity: 0; } to { transform: translateX(0); opacity: 1; } } .glc-spinner { display: inline-block; width: 12px; height: 12px; border: 2px solid #ffffff; border-radius: 50%; border-top-color: transparent; animation: glcSpin 0.8s linear infinite; } @keyframes glcSpin { to { transform: rotate(360deg); } }';
        document.head.appendChild(style);
      }
      document.body.appendChild(notification);
      setTimeout(function() { notification.style.animation = 'glcSlideIn 0.3s ease reverse'; setTimeout(function() { notification.remove(); }, 300); }, 3000);
    }
  };

  // ============================================================================
  // CAPTURE BUTTON INJECTOR
  // ============================================================================

  const ButtonInjector = {
    injectedCards: new WeakSet(),

    injectStyles() {
      if (document.querySelector('#glc-button-styles')) return;

      const style = document.createElement('style');
      style.id = 'glc-button-styles';
      style.textContent = `
        .glc-capture-btn {
          display: inline-flex !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 6px !important;
          padding: 8px 16px !important;
          margin: 4px 8px 4px 0 !important;
          background-color: #1877f2 !important;
          color: white !important;
          border: none !important;
          border-radius: 6px !important;
          font-size: 14px !important;
          font-weight: 600 !important;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif !important;
          cursor: pointer !important;
          transition: all 0.2s ease !important;
          box-shadow: 0 2px 4px rgba(0,0,0,0.1) !important;
          min-width: 110px !important;
          height: 36px !important;
          z-index: 9999 !important;
        }
        .glc-capture-btn:hover:not(:disabled) {
          background-color: #166fe5 !important;
          transform: translateY(-1px) !important;
          box-shadow: 0 4px 8px rgba(0,0,0,0.15) !important;
        }
        .glc-capture-btn:active:not(:disabled) {
          transform: translateY(0) !important;
        }
        .glc-capture-btn:disabled {
          opacity: 0.9 !important;
          cursor: default !important;
        }
        .glc-capture-btn.captured {
          background-color: #4CAF50 !important;
        }
        .glc-button-container {
          display: inline-flex !important;
          align-items: center !important;
          margin-right: 8px !important;
          vertical-align: middle !important;
        }
        .glc-spinner {
          display: inline-block;
          width: 12px;
          height: 12px;
          border: 2px solid #ffffff;
          border-radius: 50%;
          border-top-color: transparent;
          animation: glcSpin 0.8s linear infinite;
        }
        @keyframes glcSpin {
          to { transform: rotate(360deg); }
        }
      `;
      document.head.appendChild(style);
    },

    createCaptureButton(cardElement) {
      const button = document.createElement('button');
      button.className = 'glc-capture-btn';
      button.innerHTML = '📥 Capture';
      button.type = 'button';

      // Check if already captured
      const lead = DataExtractor.extractLeadData(cardElement);
      if (lead && State.capturedLeads.has(lead.uniqueId)) {
        button.innerHTML = '✓ Captured';
        button.style.backgroundColor = '#4CAF50';
        button.disabled = true;
        button.classList.add('captured');
      }

      button.addEventListener('click', async (e) => {
        e.preventDefault();
        e.stopPropagation();

        Logger.info('Capture button clicked');
        const leadData = DataExtractor.extractLeadData(cardElement);
        if (leadData) {
          Logger.info('Lead data extracted:', leadData.name);
          await LeadCapture.captureLead(leadData, button);
        } else {
          Logger.error('Could not extract lead data from card');
          LeadCapture.showNotification('Could not extract lead data', 'error');
        }
      });

      return button;
    },

    findActionButtonsContainer(cardElement) {
      Logger.debug('Looking for action buttons in card...');

      // Strategy 1: Find elements with "Approve" or "Decline" text
      const allElements = cardElement.querySelectorAll('*');
      for (const el of allElements) {
        const text = el.textContent.trim().toLowerCase();
        // Check if this element directly contains the text (not nested)
        if (el.childNodes.length <= 3) {
          if (text === 'approve' || text === 'decline' || text === 'accept' || text === 'reject') {
            Logger.debug('Found action button with text:', text);
            // Go up to find the container with both buttons
            let parent = el.parentElement;
            for (let i = 0; i < 5 && parent; i++) {
              const parentText = parent.textContent.toLowerCase();
              if ((parentText.includes('approve') || parentText.includes('accept')) &&
                  (parentText.includes('decline') || parentText.includes('reject'))) {
                Logger.debug('Found action container at level', i);
                return parent;
              }
              parent = parent.parentElement;
            }
            // Return immediate parent if we couldn't find a better container
            return el.parentElement;
          }
        }
      }

      // Strategy 2: Find by aria-label
      const approveBtn = cardElement.querySelector('[aria-label*="Approve" i], [aria-label*="Accept" i]');
      if (approveBtn) {
        Logger.debug('Found approve button by aria-label');
        let parent = approveBtn.parentElement;
        for (let i = 0; i < 3 && parent; i++) {
          if (parent.querySelector('[aria-label*="Decline" i], [aria-label*="Reject" i]')) {
            return parent;
          }
          parent = parent.parentElement;
        }
        return approveBtn.parentElement;
      }

      // Strategy 3: Find role="button" elements
      const buttons = cardElement.querySelectorAll('[role="button"]');
      Logger.debug('Found', buttons.length, 'role=button elements');
      for (const btn of buttons) {
        const text = btn.textContent.toLowerCase().trim();
        if (text.includes('approve') || text.includes('decline')) {
          Logger.debug('Found action button:', text);
          return btn.parentElement;
        }
      }

      // Strategy 4: Look for button-like divs at the bottom
      const divs = Array.from(cardElement.querySelectorAll('div'));
      for (let i = divs.length - 1; i >= 0; i--) {
        const div = divs[i];
        const text = div.textContent.toLowerCase();
        if (text.includes('approve') && text.includes('decline') && div.children.length >= 2) {
          Logger.debug('Found action container by text search');
          return div;
        }
      }

      Logger.debug('Could not find action button container');
      return null;
    },

    injectButtonIntoCard(cardElement) {
      if (this.injectedCards.has(cardElement)) return false;
      if (cardElement.querySelector('.glc-capture-btn')) return false;

      // Verify this is a valid join request card with a profile link
      const hasProfileLink = queryWithFallbacks(cardElement, Selectors.profileLinks);
      if (!hasProfileLink) {
        Logger.debug('Card has no profile link, skipping');
        return false;
      }

      const actionContainer = this.findActionButtonsContainer(cardElement);
      if (!actionContainer) {
        Logger.debug('Could not find action button container in card');
        // Try to inject at the end of the card anyway
        const captureButton = this.createCaptureButton(cardElement);
        const wrapper = document.createElement('div');
        wrapper.className = 'glc-button-container';
        wrapper.style.cssText = 'padding: 8px; display: flex; justify-content: flex-start;';
        wrapper.appendChild(captureButton);
        cardElement.appendChild(wrapper);
        this.injectedCards.add(cardElement);
        Logger.info('Capture button appended to card (fallback)');
        return true;
      }

      const captureButton = this.createCaptureButton(cardElement);

      // Insert at the beginning of the action container
      if (actionContainer.firstChild) {
        actionContainer.insertBefore(captureButton, actionContainer.firstChild);
      } else {
        actionContainer.appendChild(captureButton);
      }

      this.injectedCards.add(cardElement);
      Logger.info('Capture button injected into card');
      return true;
    },

    // Find all member request cards on the page
    findMemberRequestCards() {
      const cards = [];
      const seenElements = new Set();

      const addCard = (card) => {
        if (card && !seenElements.has(card)) {
          seenElements.add(card);
          cards.push(card);
        }
      };

      Logger.debug('=== Starting card detection ===');

      // Method 0: Find cards by locating Approve/Decline buttons and walking up
      // This is the most reliable method when buttons exist
      const approveButtons = document.querySelectorAll('[aria-label*="Approve" i], [aria-label*="Accept" i]');
      const declineButtons = document.querySelectorAll('[aria-label*="Decline" i], [aria-label*="Reject" i]');
      Logger.debug('Found approve buttons:', approveButtons.length, 'decline buttons:', declineButtons.length);

      // Helper to find profile link with multiple patterns
      const findProfileLink = (container) => {
        // Pattern 1: Standard facebook.com links (exclude groups, help, photos, videos)
        let link = container.querySelector('a[href*="facebook.com"]:not([href*="/groups/"]):not([href*="/help"]):not([href*="photo"]):not([href*="video"]):not([href*="policies"])');
        if (link) return link;

        // Pattern 2: Links with user ID
        link = container.querySelector('a[href*="/user/"]');
        if (link) return link;

        // Pattern 3: Profile links with hovercard
        link = container.querySelector('a[data-hovercard-prefer-more-content-show]');
        if (link) return link;

        // Pattern 4: Links that are profile-like (have image inside and short text)
        const allLinks = container.querySelectorAll('a[role="link"]');
        for (const l of allLinks) {
          const href = l.href || '';
          // Skip obviously non-profile links
          if (href.includes('/groups/') || href.includes('/help') || href.includes('photo') ||
              href.includes('video') || href.includes('policies') || href.includes('settings')) continue;
          // Check if it looks like a profile link (has image or short name text)
          const hasImg = l.querySelector('image, img, svg');
          const text = l.textContent.trim();
          if (hasImg || (text.length > 0 && text.length < 50 && !text.includes('\n'))) {
            return l;
          }
        }
        return null;
      };

      // Process approve buttons to find cards
      approveButtons.forEach(btn => {
        let container = btn.parentElement;
        let bestCard = null;
        let bestSize = Infinity;
        let attempts = 0;

        while (container && attempts < 25) {
          const height = container.offsetHeight;
          const width = container.offsetWidth;

          // Skip containers that are too small or too large
          // Max height 600px to avoid selecting the whole page
          if (height >= 100 && height <= 600 && width >= 200 && width <= 1200) {
            const profileLink = findProfileLink(container);
            const hasImage = container.querySelector('image, img, svg[aria-label]');
            const hasDecline = container.querySelector('[aria-label*="Decline" i], [aria-label*="Reject" i]');

            // A good card should have both buttons, profile link, and image
            if (profileLink && hasImage && hasDecline) {
              const size = height * width;
              // Prefer smaller containers (more specific)
              if (size < bestSize) {
                bestCard = container;
                bestSize = size;
                Logger.debug('Candidate card from approve button, size:', width, 'x', height);
              }
            }
          }
          container = container.parentElement;
          attempts++;
        }

        if (bestCard) {
          Logger.debug('Selected card from approve button, size:', bestCard.offsetWidth, 'x', bestCard.offsetHeight);
          addCard(bestCard);
        }
      });

      // Also check decline buttons in case approve wasn't found
      if (cards.length === 0) {
        declineButtons.forEach(btn => {
          let container = btn.parentElement;
          let bestCard = null;
          let bestSize = Infinity;
          let attempts = 0;

          while (container && attempts < 25) {
            const height = container.offsetHeight;
            const width = container.offsetWidth;

            if (height >= 100 && height <= 600 && width >= 200 && width <= 1200) {
              const profileLink = findProfileLink(container);
              const hasImage = container.querySelector('image, img, svg[aria-label]');

              if (profileLink && hasImage) {
                const size = height * width;
                if (size < bestSize) {
                  bestCard = container;
                  bestSize = size;
                }
              }
            }
            container = container.parentElement;
            attempts++;
          }

          if (bestCard) {
            Logger.debug('Selected card from decline button, size:', bestCard.offsetWidth, 'x', bestCard.offsetHeight);
            addCard(bestCard);
          }
        });
      }
      Logger.debug('After button-based search:', cards.length);

      // Method 0b: Find by button text content (Approve/Decline as text)
      const allButtons = document.querySelectorAll('[role="button"]');
      allButtons.forEach(btn => {
        const text = btn.textContent.trim().toLowerCase();
        if (text === 'approve' || text === 'decline' || text === 'accept' || text === 'reject') {
          let container = btn.parentElement;
          let attempts = 0;
          while (container && attempts < 20) {
            const hasProfileLink = container.querySelector('a[href*="facebook.com"]:not([href*="/groups/"]):not([href*="photo"]):not([href*="video"])');
            const height = container.offsetHeight;
            const width = container.offsetWidth;

            if (hasProfileLink && height >= 80 && width >= 200) {
              Logger.debug('Found card from button text "' + text + '", size:', width, 'x', height);
              addCard(container);
              break;
            }
            container = container.parentElement;
            attempts++;
          }
        }
      });
      Logger.debug('After button text search:', cards.length);

      // Method 1: Find by data attributes (Facebook's data-pagelet)
      const dataSelectors = [
        '[data-pagelet*="Member"]',
        '[data-pagelet*="Pending"]',
        '[data-pagelet*="Request"]',
        '[data-pagelet*="Join"]',
        '[data-pagelet*="membership"]',
        '[data-pagelet*="pending"]'
      ];
      dataSelectors.forEach(selector => {
        try {
          document.querySelectorAll(selector).forEach(c => addCard(c));
        } catch (e) {}
      });
      Logger.debug('After data-pagelet search:', cards.length);

      // Method 2: Find by role="article" with action buttons
      const articles = document.querySelectorAll('[role="article"]');
      Logger.debug('Found articles:', articles.length);
      articles.forEach(article => {
        const text = article.textContent.toLowerCase();
        // Check for approve/decline in any language variant
        const hasApprove = text.includes('approve') || text.includes('accept') || text.includes('confirm');
        const hasDecline = text.includes('decline') || text.includes('reject') || text.includes('remove');
        // Also check for profile link presence
        const hasProfileLink = article.querySelector('a[href*="facebook.com"]:not([href*="/groups/"]):not([href*="photo"]):not([href*="video"])');

        if ((hasApprove || hasDecline) && hasProfileLink) {
          addCard(article);
        }
      });
      Logger.debug('After articles search:', cards.length);

      // Method 3: Find by role="listitem" or role="row"
      const listItems = document.querySelectorAll('[role="listitem"], [role="row"]');
      Logger.debug('Found list items:', listItems.length);
      listItems.forEach(item => {
        const hasProfileLink = item.querySelector('a[href*="facebook.com"]:not([href*="/groups/"])');
        const hasImage = item.querySelector('image, img[src*="fbcdn"], svg[aria-label]');
        const hasButton = item.querySelector('[role="button"]');

        if (hasProfileLink && (hasImage || hasButton)) {
          // Check if it looks like a member request
          const text = item.textContent.toLowerCase();
          if (text.includes('approve') || text.includes('decline') ||
              text.includes('answer') || text.includes('joined') ||
              text.includes('mutual') || text.includes('member')) {
            addCard(item);
          }
        }
      });
      Logger.debug('After listitem search:', cards.length);

      // Method 4: Find cards by looking for profile images with nearby action buttons
      const mainContent = document.querySelector('[role="main"]');
      if (mainContent) {
        // Look for divs that contain both a profile link and buttons
        const allDivs = mainContent.querySelectorAll('div');
        Logger.debug('Scanning divs in main content:', allDivs.length);

        allDivs.forEach(div => {
          // Skip if too small or too large
          const height = div.offsetHeight;
          if (height < 80 || height > 800) return;

          // Must have a profile link
          const hasProfileLink = div.querySelector('a[href*="facebook.com"]:not([href*="/groups/"]):not([href*="photo"])');
          if (!hasProfileLink) return;

          // Check for indicators this is a member request card
          const hasButtons = div.querySelectorAll('[role="button"]').length >= 1;
          const hasImage = div.querySelector('image, img, svg');
          const text = div.textContent.toLowerCase();

          // Look for member request indicators
          const indicators = ['approve', 'decline', 'accept', 'reject', 'answer', 'question', 'joined', 'request', 'pending', 'mutual friend'];
          const hasIndicator = indicators.some(ind => text.includes(ind));

          if (hasProfileLink && hasImage && (hasButtons || hasIndicator)) {
            // Find the appropriate container (not too small, not the entire page)
            let container = div;
            let attempts = 0;
            while (container.parentElement &&
                   container.parentElement !== mainContent &&
                   container.parentElement.tagName !== 'BODY' &&
                   attempts < 10) {
              const parentHeight = container.parentElement.offsetHeight;
              // Stop if parent is significantly larger (likely a list container)
              if (parentHeight > height * 3) break;
              container = container.parentElement;
              attempts++;
            }
            addCard(container);
          }
        });
      }
      Logger.debug('After div search:', cards.length);

      // Method 5: Find by looking for SVG profile images (Facebook's new avatar system)
      const avatarContainers = document.querySelectorAll('[data-visualcompletion="ignore-dynamic"]');
      Logger.debug('Found visual completion containers:', avatarContainers.length);
      avatarContainers.forEach(container => {
        const hasProfileLink = container.querySelector('a[href*="facebook.com"]:not([href*="/groups/"])');
        const hasButton = container.querySelector('[role="button"]');
        if (hasProfileLink && hasButton) {
          // Walk up to find a reasonably sized card
          let card = container;
          while (card.parentElement && card.offsetHeight < 100) {
            card = card.parentElement;
          }
          addCard(card);
        }
      });
      Logger.debug('After avatar search:', cards.length);

      // Method 6: Look for any element containing profile pictures with names
      const allLinks = document.querySelectorAll('[role="main"] a[href*="facebook.com"]:not([href*="/groups/"]):not([href*="photo"]):not([href*="video"])');
      Logger.debug('Found profile links:', allLinks.length);
      allLinks.forEach(link => {
        // Find the containing card-like element
        let container = link.parentElement;
        let attempts = 0;
        while (container && attempts < 15) {
          const height = container.offsetHeight;
          const width = container.offsetWidth;
          // Look for card-sized containers
          if (height >= 80 && height <= 600 && width >= 200) {
            const hasButton = container.querySelector('[role="button"]');
            const text = container.textContent.toLowerCase();
            const hasIndicator = text.includes('approve') || text.includes('decline') ||
                                text.includes('answer') || text.includes('joined') ||
                                text.includes('pending') || text.includes('request');
            if (hasButton || hasIndicator) {
              addCard(container);
              break;
            }
          }
          container = container.parentElement;
          attempts++;
        }
      });
      Logger.debug('After profile link search:', cards.length);

      // Deduplicate - remove cards that are children of other cards
      const uniqueCards = [];
      const sortedCards = [...cards].sort((a, b) => {
        // Prefer smaller containers (more specific)
        return (a.offsetHeight * a.offsetWidth) - (b.offsetHeight * b.offsetWidth);
      });

      sortedCards.forEach(card => {
        const isChild = uniqueCards.some(other => other.contains(card));
        const isParent = uniqueCards.some(other => card.contains(other));
        if (!isChild && !isParent) {
          uniqueCards.push(card);
        }
      });

      Logger.info('Found', uniqueCards.length, 'unique member request cards');

      // Debug: Log info about found cards
      if (CONFIG.DEBUG && uniqueCards.length > 0) {
        uniqueCards.forEach((card, i) => {
          const profileLink = card.querySelector('a[href*="facebook.com"]:not([href*="/groups/"])');
          const name = card.querySelector('a[role="link"] span, strong, h2, h3');
          Logger.debug('Card', i + 1, ':', {
            height: card.offsetHeight,
            hasProfile: !!profileLink,
            profileUrl: profileLink?.href?.substring(0, 50),
            name: name?.textContent?.substring(0, 30)
          });
        });
      }

      return uniqueCards;
    },

    injectButtonsIntoPage() {
      this.injectStyles();

      // First try our custom finder
      let cards = this.findMemberRequestCards();

      // If that didn't work, try the selector-based approach
      if (cards.length === 0) {
        cards = queryAllWithFallbacks(document, Selectors.joinRequestCards);
        cards = cards.filter(card => Scanner.isJoinRequestCard(card));
      }

      Logger.info('Processing', cards.length, 'cards for button injection');

      let injectedCount = 0;
      cards.forEach(card => {
        if (this.injectButtonIntoCard(card)) {
          injectedCount++;
        }
      });

      Logger.info('Successfully injected buttons into', injectedCount, 'cards');
      return injectedCount;
    }
  };

  // ============================================================================
  // SCANNING ENGINE
  // ============================================================================

  const Scanner = {
    scanTimeout: null,

    // Inject buttons into page (called instead of auto-capture)
    scanForLeads: function(rootElement) {
      rootElement = rootElement || document.body;
      if (this.scanTimeout) clearTimeout(this.scanTimeout);
      const now = Date.now();
      const timeSinceLastScan = now - State.lastScanTime;
      if (timeSinceLastScan < CONFIG.SCAN_THROTTLE) {
        this.scanTimeout = setTimeout(this.performScan.bind(this, rootElement), CONFIG.SCAN_THROTTLE - timeSinceLastScan);
        return;
      }
      this.performScan(rootElement);
    },

    performScan: function(rootElement) {
      if (State.isScanning) { Logger.debug('Scan already in progress, skipping'); return; }
      State.isScanning = true;
      State.lastScanTime = Date.now();
      Logger.debug('Injecting capture buttons');
      try {
        // Inject capture buttons instead of auto-capturing
        ButtonInjector.injectButtonsIntoPage();
      } catch (error) {
        Logger.error('Error during button injection:', error);
      }
      finally { State.isScanning = false; }
    },

    // Manual scan that auto-captures all visible leads (triggered from popup)
    performManualScan: function() {
      Logger.info('Performing manual scan - capturing all visible leads');
      const cards = queryAllWithFallbacks(document, Selectors.joinRequestCards);
      let capturedCount = 0;

      cards.forEach(function(card) {
        if (!Scanner.isJoinRequestCard(card)) return;
        const lead = DataExtractor.extractLeadData(card);
        if (lead && !State.capturedLeads.has(lead.uniqueId)) {
          LeadCapture.captureLead(lead, card.querySelector('.glc-capture-btn'));
          capturedCount++;
        }
      });

      Logger.info('Manual scan complete. Captured: ' + capturedCount + ' leads');
      LeadCapture.showNotification('Captured ' + capturedCount + ' leads', capturedCount > 0 ? 'success' : 'info');
    },

    isJoinRequestCard: function(element) {
      const hasActionButtons = queryWithFallbacks(element, Selectors.actionButtons) !== null;
      const hasProfileLink = queryWithFallbacks(element, Selectors.profileLinks) !== null;
      if (!hasProfileLink) return false;
      if (hasActionButtons) return true;
      const parent = element.closest('[data-pagelet*="Pending"], [data-pagelet*="Member"]');
      if (parent) return true;
      const text = element.textContent.toLowerCase();
      const indicators = ['approve', 'decline', 'answer', 'question', 'joined'];
      return indicators.some(function(i) { return text.includes(i); });
    }
  };

  // ============================================================================
  // MUTATION OBSERVER
  // ============================================================================

  const ObserverManager = {
    startObserver: function() {
      if (State.observer) { Logger.debug('Observer already running'); return; }
      Logger.info('Starting mutation observer');
      var self = this;
      var handleMutationsDebounced = debounce(function(mutations) {
        var hasRelevantChanges = false;
        for (var i = 0; i < mutations.length; i++) {
          var mutation = mutations[i];
          if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
            for (var j = 0; j < mutation.addedNodes.length; j++) {
              var node = mutation.addedNodes[j];
              if (node.nodeType === Node.ELEMENT_NODE && self.mightContainJoinRequests(node)) { hasRelevantChanges = true; break; }
            }
          }
          if (hasRelevantChanges) break;
        }
        if (hasRelevantChanges) { Logger.debug('Relevant DOM changes detected, injecting buttons'); ButtonInjector.injectButtonsIntoPage(); }
      }, CONFIG.MUTATION_BATCH_DELAY);

      State.observer = new MutationObserver(function(mutations) {
        State.pendingMutations.push.apply(State.pendingMutations, mutations);
        if (State.mutationTimeout) clearTimeout(State.mutationTimeout);
        State.mutationTimeout = setTimeout(function() { handleMutationsDebounced(State.pendingMutations); State.pendingMutations = []; }, CONFIG.MUTATION_BATCH_DELAY);
      });
      var container = queryWithFallbacks(document, Selectors.scrollContainer) || document.body;
      State.observer.observe(container, { childList: true, subtree: true, attributes: false, characterData: false });
      Logger.info('Mutation observer started on:', container.tagName);
    },

    mightContainJoinRequests: function(element) {
      var tagName = element.tagName;
      if (['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD'].indexOf(tagName) !== -1) return false;
      var dataAttrs = element.dataset || {};
      var dataString = JSON.stringify(dataAttrs).toLowerCase();
      if (dataString.indexOf('member') !== -1 || dataString.indexOf('pending') !== -1 || dataString.indexOf('question') !== -1) return true;
      if (element.getAttribute('role') === 'article') return true;
      for (var i = 0; i < Selectors.joinRequestCards.length; i++) {
        var selector = Selectors.joinRequestCards[i];
        try { if (element.matches && element.matches(selector)) return true; if (element.querySelector && element.querySelector(selector)) return true; } catch (e) {}
      }
      return false;
    },

    stopObserver: function() {
      if (State.observer) { State.observer.disconnect(); State.observer = null; Logger.info('Mutation observer stopped'); }
      if (State.mutationTimeout) { clearTimeout(State.mutationTimeout); State.mutationTimeout = null; }
    }
  };

  // ============================================================================
  // URL CHANGE HANDLER (Facebook SPA)
  // ============================================================================

  const UrlWatcher = {
    lastUrl: window.location.href,
    startWatching: function() {
      if (State.urlObserver) return;
      var self = this;
      State.urlObserver = new MutationObserver(function() {
        var currentUrl = window.location.href;
        if (currentUrl !== self.lastUrl) { Logger.info('URL changed from', self.lastUrl, 'to', currentUrl); self.lastUrl = currentUrl; self.handleUrlChange(); }
      });
      State.urlObserver.observe(document.body, { childList: true, subtree: true });
      window.addEventListener('popstate', function() { self.handleUrlChange(); });
      Logger.debug('URL watcher started');
    },

    handleUrlChange: function() {
      ObserverManager.stopObserver();
      State.processedElements = new WeakSet();
      ButtonInjector.injectedCards = new WeakSet();

      const isGroupsPage = window.location.href.includes('facebook.com/groups');

      if (isGroupsPage) {
        Logger.info('Navigated to Facebook Groups page');

        // Ensure control panel exists
        ControlPanel.create();

        setTimeout(function() {
          ObserverManager.startObserver();
          const count = ButtonInjector.injectButtonsIntoPage();
          if (count > 0) {
            ControlPanel.updateStatus(count + ' buttons added', true);
          } else {
            ControlPanel.updateStatus('Click to scan', false);
          }
        }, 1500);

        // Re-inject after more content loads
        setTimeout(function() { ButtonInjector.injectButtonsIntoPage(); }, 3000);
        setTimeout(function() { ButtonInjector.injectButtonsIntoPage(); }, 5000);
      } else {
        Logger.info('Navigated away from Groups page');
        // Remove control panel if not on groups page
        const panel = document.getElementById('glc-control-panel');
        if (panel) panel.remove();
        ControlPanel.panel = null;
      }
    }
  };

  // ============================================================================
  // MESSAGE HANDLING
  // ============================================================================

  chrome.runtime.onMessage.addListener(function(request, sender, sendResponse) {
    Logger.debug('Received message:', request.type);
    switch (request.type) {
      case 'SCAN_PAGE':
        // Manual scan from popup - capture all visible leads
        Scanner.performManualScan();
        sendResponse({ success: true, message: 'Manual scan completed' });
        break;
      case 'INJECT_BUTTONS':
        // Just inject buttons without capturing
        ButtonInjector.injectButtonsIntoPage();
        sendResponse({ success: true, message: 'Buttons injected' });
        break;
      case 'GET_STATUS':
        sendResponse({
          success: true,
          data: {
            isRelevantPage: PageDetector.isRelevantPage(),
            pageType: PageDetector.getPageType(),
            capturedCount: State.capturedLeads.size,
            observerActive: State.observer !== null,
            buttonsInjected: document.querySelectorAll('.glc-capture-btn').length
          }
        });
        break;
      case 'CLEAR_CACHE':
        State.capturedLeads.clear();
        State.processedElements = new WeakSet();
        ButtonInjector.injectedCards = new WeakSet();
        // Re-inject buttons with fresh state
        ButtonInjector.injectButtonsIntoPage();
        sendResponse({ success: true, message: 'Cache cleared and buttons refreshed' });
        break;
      default:
        sendResponse({ success: false, error: 'Unknown message type' });
    }
    return true;
  });

  // ============================================================================
  // FLOATING CONTROL PANEL
  // ============================================================================

  const ControlPanel = {
    panel: null,

    create() {
      if (this.panel) return;

      // Create floating panel
      this.panel = document.createElement('div');
      this.panel.id = 'glc-control-panel';
      this.panel.innerHTML = `
        <div class="glc-panel-header">
          <span>📥 Lead Collector</span>
          <button class="glc-panel-minimize" title="Minimize">−</button>
        </div>
        <div class="glc-panel-body">
          <div class="glc-status">
            <span class="glc-status-dot"></span>
            <span class="glc-status-text">Ready</span>
          </div>
          <div class="glc-stats">
            <span>Captured: <strong id="glc-captured-count">0</strong></span>
          </div>
          <button id="glc-inject-btn" class="glc-action-btn">
            🔍 Add Capture Buttons
          </button>
          <button id="glc-capture-all-btn" class="glc-action-btn secondary">
            📥 Capture All Visible
          </button>
          <button id="glc-debug-btn" class="glc-action-btn debug">
            🔧 Debug Page
          </button>
          <button id="glc-view-leads-btn" class="glc-action-btn view-leads">
            📋 View Saved Leads
          </button>
          <button id="glc-check-connection-btn" class="glc-action-btn connection">
            🔌 Check Connection
          </button>
          <button id="glc-sync-now-btn" class="glc-action-btn sync">
            🔄 Sync to Database
          </button>
        </div>
      `;

      // Add styles
      const style = document.createElement('style');
      style.id = 'glc-panel-styles';
      style.textContent = `
        #glc-control-panel {
          position: fixed;
          top: 80px;
          right: 20px;
          width: 220px;
          background: white;
          border-radius: 12px;
          box-shadow: 0 4px 20px rgba(0,0,0,0.15);
          z-index: 999999;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          overflow: hidden;
        }
        #glc-control-panel.minimized .glc-panel-body {
          display: none;
        }
        #glc-control-panel.minimized {
          width: auto;
        }
        .glc-panel-header {
          background: linear-gradient(135deg, #1877f2 0%, #166fe5 100%);
          color: white;
          padding: 10px 12px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          cursor: move;
          font-weight: 600;
          font-size: 13px;
        }
        .glc-panel-minimize {
          background: rgba(255,255,255,0.2);
          border: none;
          color: white;
          width: 24px;
          height: 24px;
          border-radius: 4px;
          cursor: pointer;
          font-size: 16px;
          line-height: 1;
        }
        .glc-panel-minimize:hover {
          background: rgba(255,255,255,0.3);
        }
        .glc-panel-body {
          padding: 12px;
        }
        .glc-status {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 10px;
          font-size: 12px;
          color: #666;
        }
        .glc-status-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #4CAF50;
        }
        .glc-stats {
          font-size: 12px;
          color: #333;
          margin-bottom: 12px;
          padding: 8px;
          background: #f5f5f5;
          border-radius: 6px;
        }
        .glc-action-btn {
          width: 100%;
          padding: 10px;
          margin-bottom: 8px;
          background: #1877f2;
          color: white;
          border: none;
          border-radius: 6px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s;
        }
        .glc-action-btn:hover {
          background: #166fe5;
          transform: translateY(-1px);
        }
        .glc-action-btn:active {
          transform: translateY(0);
        }
        .glc-action-btn.secondary {
          background: #42b72a;
        }
        .glc-action-btn.secondary:hover {
          background: #36a420;
        }
        .glc-action-btn.debug {
          background: #ff9800;
          font-size: 11px;
        }
        .glc-action-btn.debug:hover {
          background: #f57c00;
        }
        .glc-action-btn.view-leads {
          background: #9c27b0;
          font-size: 11px;
        }
        .glc-action-btn.view-leads:hover {
          background: #7b1fa2;
        }
        .glc-action-btn.connection {
          background: #607d8b;
          font-size: 11px;
        }
        .glc-action-btn.connection:hover {
          background: #455a64;
        }
        .glc-action-btn.sync {
          background: #2196f3;
          font-size: 11px;
        }
        .glc-action-btn.sync:hover {
          background: #1976d2;
        }
        .glc-action-btn:disabled {
          background: #ccc;
          cursor: not-allowed;
          transform: none;
        }
        .glc-debug-overlay {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          background: rgba(0,0,0,0.8);
          z-index: 999998;
          overflow: auto;
          padding: 20px;
        }
        .glc-debug-panel {
          background: white;
          border-radius: 12px;
          max-width: 800px;
          margin: 0 auto;
          padding: 20px;
          font-family: monospace;
          font-size: 12px;
        }
        .glc-debug-panel h2 {
          margin: 0 0 15px 0;
          font-size: 18px;
        }
        .glc-debug-panel pre {
          background: #f5f5f5;
          padding: 10px;
          border-radius: 6px;
          overflow-x: auto;
          white-space: pre-wrap;
        }
        .glc-debug-close {
          position: fixed;
          top: 20px;
          right: 20px;
          background: #f44336;
          color: white;
          border: none;
          padding: 10px 20px;
          border-radius: 6px;
          cursor: pointer;
          z-index: 999999;
        }
        .glc-highlight-card {
          outline: 3px solid #1877f2 !important;
          outline-offset: 2px !important;
        }
      `;
      document.head.appendChild(style);
      document.body.appendChild(this.panel);

      // Add event listeners (with preventDefault and stopPropagation to avoid scrolling)
      this.panel.querySelector('.glc-panel-minimize').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.panel.classList.toggle('minimized');
      });

      this.panel.querySelector('#glc-inject-btn').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.injectButtons();
      });

      this.panel.querySelector('#glc-capture-all-btn').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.captureAll();
      });

      this.panel.querySelector('#glc-debug-btn').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.showDebugInfo();
      });

      this.panel.querySelector('#glc-view-leads-btn').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.showSavedLeads();
      });

      this.panel.querySelector('#glc-check-connection-btn').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.checkConnection();
      });

      this.panel.querySelector('#glc-sync-now-btn').addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.syncNow();
      });

      // Load saved leads count
      this.updateLeadsCount();

      // Make draggable
      this.makeDraggable();

      Logger.info('Control panel created');
    },

    makeDraggable() {
      const header = this.panel.querySelector('.glc-panel-header');
      let isDragging = false;
      let offsetX, offsetY;

      header.addEventListener('mousedown', (e) => {
        if (e.target.classList.contains('glc-panel-minimize')) return;
        isDragging = true;
        offsetX = e.clientX - this.panel.offsetLeft;
        offsetY = e.clientY - this.panel.offsetTop;
      });

      document.addEventListener('mousemove', (e) => {
        if (!isDragging) return;
        this.panel.style.left = (e.clientX - offsetX) + 'px';
        this.panel.style.top = (e.clientY - offsetY) + 'px';
        this.panel.style.right = 'auto';
      });

      document.addEventListener('mouseup', () => {
        isDragging = false;
      });
    },

    updateStatus(text, isActive) {
      const statusText = this.panel.querySelector('.glc-status-text');
      const statusDot = this.panel.querySelector('.glc-status-dot');
      if (statusText) statusText.textContent = text;
      if (statusDot) statusDot.style.background = isActive ? '#4CAF50' : '#ff9800';
    },

    updateCount() {
      this.updateLeadsCount();
    },

    injectButtons() {
      const btn = this.panel.querySelector('#glc-inject-btn');
      btn.disabled = true;
      btn.textContent = '⏳ Scanning...';
      this.updateStatus('Scanning page...', true);

      setTimeout(() => {
        const count = ButtonInjector.injectButtonsIntoPage();
        btn.disabled = false;
        btn.textContent = '🔍 Add Capture Buttons';

        if (count > 0) {
          this.updateStatus(count + ' buttons added', true);
          LeadCapture.showNotification('Added ' + count + ' capture buttons!', 'success');
        } else {
          this.updateStatus('No cards found', false);
          LeadCapture.showNotification('No member request cards found. Make sure you are on the Member Requests page.', 'warning');
        }
      }, 500);
    },

    captureAll() {
      const btn = this.panel.querySelector('#glc-capture-all-btn');
      btn.disabled = true;
      btn.textContent = '⏳ Capturing...';
      this.updateStatus('Capturing all...', true);

      setTimeout(() => {
        Scanner.performManualScan();
        btn.disabled = false;
        btn.textContent = '📥 Capture All Visible';
        this.updateStatus('Ready', true);
        this.updateCount();
      }, 500);
    },

    showDebugInfo() {
      // Remove existing overlay
      const existing = document.querySelector('.glc-debug-overlay');
      if (existing) existing.remove();

      // Gather debug information
      const debugInfo = this.gatherDebugInfo();

      // Create overlay
      const overlay = document.createElement('div');
      overlay.className = 'glc-debug-overlay';
      overlay.innerHTML = `
        <button class="glc-debug-close">✕ Close</button>
        <div class="glc-debug-panel">
          <h2>🔧 Lead Collector Debug Info</h2>

          <h3>Page Info</h3>
          <pre>${JSON.stringify(debugInfo.pageInfo, null, 2)}</pre>

          <h3>Detection Results</h3>
          <pre>${JSON.stringify(debugInfo.detection, null, 2)}</pre>

          <h3>Found Elements</h3>
          <pre>${JSON.stringify(debugInfo.elements, null, 2)}</pre>

          <h3>Profile Links Found (${debugInfo.profileLinks.length})</h3>
          <pre>${debugInfo.profileLinks.slice(0, 10).join('\n') || 'None found'}</pre>

          <h3>Buttons/Actions Found (${debugInfo.buttons.length})</h3>
          <pre>${debugInfo.buttons.slice(0, 10).join('\n') || 'None found'}</pre>

          <h3>Cards Found: ${debugInfo.cards.length}</h3>
          ${debugInfo.cards.length > 0 ? '<p>Cards are highlighted with blue outline on the page.</p>' : '<p style="color: red;">No member request cards detected!</p>'}
          <pre>${debugInfo.cardsInfo || 'No cards to display'}</pre>

          <h3>Troubleshooting Tips</h3>
          <ul>
            <li>Make sure you're on the Member Requests page (URL should contain /pending or /member-requests)</li>
            <li>Scroll down to load more member requests</li>
            <li>Wait a few seconds for the page to fully load</li>
            <li>Try refreshing the page</li>
            <li>Check if Facebook's layout has changed</li>
          </ul>
        </div>
      `;

      document.body.appendChild(overlay);

      // Highlight found cards
      debugInfo.cards.forEach(card => {
        card.classList.add('glc-highlight-card');
      });

      // Close button handler
      overlay.querySelector('.glc-debug-close').addEventListener('click', () => {
        overlay.remove();
        // Remove highlights
        document.querySelectorAll('.glc-highlight-card').forEach(el => {
          el.classList.remove('glc-highlight-card');
        });
      });

      // Click outside to close
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          overlay.remove();
          document.querySelectorAll('.glc-highlight-card').forEach(el => {
            el.classList.remove('glc-highlight-card');
          });
        }
      });
    },

    updateLeadsCount() {
      chrome.storage.local.get(['localLeads'], (result) => {
        const leads = result.localLeads || [];
        const synced = leads.filter(l => l.synced).length;
        const unsynced = leads.length - synced;
        const countEl = this.panel?.querySelector('#glc-captured-count');
        if (countEl) {
          if (unsynced > 0) {
            countEl.innerHTML = `${leads.length} <span style="color: #ff9800; font-size: 10px;">(${unsynced} not synced)</span>`;
          } else {
            countEl.textContent = leads.length;
          }
        }
      });
    },

    showSavedLeads() {
      // Remove existing overlay
      const existing = document.querySelector('.glc-debug-overlay');
      if (existing) existing.remove();

      chrome.storage.local.get(['localLeads'], (result) => {
        const leads = result.localLeads || [];
        const syncedCount = leads.filter(l => l.synced).length;
        const unsyncedCount = leads.length - syncedCount;

        // Create overlay
        const overlay = document.createElement('div');
        overlay.className = 'glc-debug-overlay';
        overlay.innerHTML = `
          <button class="glc-debug-close">✕ Close</button>
          <div class="glc-debug-panel">
            <h2>📋 Saved Leads (${leads.length})</h2>

            ${leads.length > 0 ? `
              <div style="display: flex; gap: 15px; margin-bottom: 15px;">
                <div style="flex: 1; padding: 10px; background: #e8f5e9; border-radius: 6px; text-align: center;">
                  <div style="font-size: 24px; font-weight: bold; color: green;">${syncedCount}</div>
                  <div style="font-size: 11px; color: #666;">Synced to DB</div>
                </div>
                <div style="flex: 1; padding: 10px; background: ${unsyncedCount > 0 ? '#fff3e0' : '#e8f5e9'}; border-radius: 6px; text-align: center;">
                  <div style="font-size: 24px; font-weight: bold; color: ${unsyncedCount > 0 ? 'orange' : 'green'};">${unsyncedCount}</div>
                  <div style="font-size: 11px; color: #666;">Local Only</div>
                </div>
              </div>
              ${unsyncedCount > 0 ? `
                <div style="margin-bottom: 15px; padding: 10px; background: #fff3e0; border-radius: 6px; border-left: 4px solid #ff9800;">
                  <strong>⚠️ ${unsyncedCount} leads not synced!</strong><br>
                  <small>Click "Sync to Database" button in the control panel, or use button below.</small>
                </div>
              ` : ''}
            ` : ''}

            ${leads.length === 0 ? '<p>No leads captured yet. Click "Add Capture Buttons" and then click the Capture button on each member request card.</p>' : ''}

            <div style="max-height: 500px; overflow-y: auto;">
              ${leads.map((lead, i) => `
                <div style="border: 1px solid #ddd; padding: 10px; margin: 10px 0; border-radius: 6px; background: ${lead.synced ? '#e8f5e9' : '#fff3e0'};">
                  <strong>${i + 1}. ${lead.name}</strong>
                  <span style="float: right; font-size: 11px; color: ${lead.synced ? 'green' : 'orange'};">
                    ${lead.synced ? '✓ Synced' : '⏳ Local only'}
                  </span>
                  <br>
                  <small>
                    <b>Profile ID:</b> ${lead.facebookProfileId}<br>
                    <b>Group:</b> ${lead.groupName || lead.groupId}<br>
                    <b>Saved:</b> ${new Date(lead.savedAt || lead.capturedAt).toLocaleString()}<br>
                    ${lead.questions && lead.questions.length > 0 ? `<b>Answers:</b> ${lead.questions.length} Q&A` : ''}
                  </small>
                </div>
              `).join('')}
            </div>

            <div style="margin-top: 15px; padding-top: 15px; border-top: 1px solid #ddd;">
              ${unsyncedCount > 0 ? `
                <button id="glc-sync-unsynced" style="background: #4CAF50; color: white; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; margin-right: 10px; margin-bottom: 10px;">
                  🔄 Sync ${unsyncedCount} Leads to Database
                </button>
              ` : ''}
              <button id="glc-export-csv" style="background: #1877f2; color: white; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer; margin-right: 10px;">
                📥 Export as CSV
              </button>
              <button id="glc-clear-leads" style="background: #f44336; color: white; border: none; padding: 10px 20px; border-radius: 6px; cursor: pointer;">
                🗑️ Clear All Leads
              </button>
            </div>
          </div>
        `;

        document.body.appendChild(overlay);

        // Close button handler
        overlay.querySelector('.glc-debug-close').addEventListener('click', () => {
          overlay.remove();
        });

        // Sync unsynced leads
        overlay.querySelector('#glc-sync-unsynced')?.addEventListener('click', async () => {
          const syncBtn = overlay.querySelector('#glc-sync-unsynced');
          if (syncBtn) {
            syncBtn.disabled = true;
            syncBtn.textContent = '⏳ Syncing...';
          }
          overlay.remove();
          await this.syncNow();
        });

        // Export CSV
        overlay.querySelector('#glc-export-csv')?.addEventListener('click', () => {
          this.exportLeadsAsCSV(leads);
        });

        // Clear leads
        overlay.querySelector('#glc-clear-leads')?.addEventListener('click', () => {
          if (confirm('Are you sure you want to delete all saved leads?')) {
            chrome.storage.local.set({ localLeads: [] }, () => {
              State.capturedLeads.clear();
              this.updateLeadsCount();
              overlay.remove();
              LeadCapture.showNotification('All leads cleared', 'info');
            });
          }
        });

        // Click outside to close
        overlay.addEventListener('click', (e) => {
          if (e.target === overlay) {
            overlay.remove();
          }
        });
      });
    },

    async checkConnection() {
      const btn = this.panel.querySelector('#glc-check-connection-btn');
      btn.disabled = true;
      btn.textContent = '⏳ Checking...';

      try {
        // Check 1: Get auth token directly from chrome.storage.local
        let hasToken = false;
        let token = null;
        try {
          const storageResult = await new Promise((resolve, reject) => {
            if (!chrome || !chrome.storage || !chrome.storage.local) {
              reject(new Error('chrome.storage.local not available'));
              return;
            }
            chrome.storage.local.get(['authToken', 'tokenExpiry', 'userEmail'], (result) => {
              if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
              } else {
                resolve(result);
              }
            });
          });

          Logger.info('🔍 Connection check - Storage:', {
            hasToken: !!storageResult.authToken,
            tokenLength: storageResult.authToken ? storageResult.authToken.length : 0,
            email: storageResult.userEmail,
            expiry: storageResult.tokenExpiry
          });

          if (storageResult.authToken) {
            const isExpired = storageResult.tokenExpiry && new Date(storageResult.tokenExpiry) < new Date();
            if (!isExpired) {
              hasToken = true;
              token = storageResult.authToken;
            } else {
              Logger.warn('Token expired');
            }
          }
        } catch (e) {
          Logger.error('Storage access failed:', e);
        }

        // Check 2: Try to reach backend health endpoint via background script (bypasses mixed content)
        let backendReachable = false;
        let backendError = null;
        try {
          const healthResult = await new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'CHECK_BACKEND_HEALTH' }, (response) => {
              if (chrome.runtime.lastError) {
                resolve({ success: false, reachable: false, error: chrome.runtime.lastError.message });
              } else {
                resolve(response || { success: false, reachable: false, error: 'No response' });
              }
            });
          });
          backendReachable = healthResult.reachable;
          if (!healthResult.success) {
            backendError = healthResult.error;
          }
        } catch (e) {
          backendError = e.message;
        }

        // Check 3: Get groups if authenticated via background script (bypasses mixed content)
        let groups = [];
        if (hasToken && backendReachable && token) {
          try {
            const groupsResult = await new Promise((resolve) => {
              chrome.runtime.sendMessage({
                type: 'API_REQUEST',
                endpoint: '/groups',
                method: 'GET',
                token: token
              }, (response) => {
                if (chrome.runtime.lastError) {
                  resolve({ success: false, error: chrome.runtime.lastError.message });
                } else {
                  resolve(response || { success: false, error: 'No response' });
                }
              });
            });
            if (groupsResult.success && groupsResult.data) {
              groups = groupsResult.data.groups || groupsResult.data || [];
            }
          } catch (e) {
            Logger.debug('Failed to fetch groups:', e);
          }
        }

        // Show results
        const existing = document.querySelector('.glc-debug-overlay');
        if (existing) existing.remove();

        const overlay = document.createElement('div');
        overlay.className = 'glc-debug-overlay';
        overlay.innerHTML = `
          <button class="glc-debug-close">✕ Close</button>
          <div class="glc-debug-panel">
            <h2>🔌 Connection Status</h2>

            <div style="margin: 15px 0; padding: 15px; border-radius: 8px; background: ${backendReachable ? '#e8f5e9' : '#ffebee'};">
              <h3 style="margin: 0 0 10px 0;">
                ${backendReachable ? '✅' : '❌'} Backend Server (localhost:5000)
              </h3>
              <p style="margin: 0; color: ${backendReachable ? 'green' : 'red'};">
                ${backendReachable ? 'Connected and running' : 'Not reachable - ' + (backendError || 'Server not running')}
              </p>
              ${!backendReachable ? '<p style="margin-top: 10px; font-size: 12px; color: #666;">Start the backend: <code>cd backend && npm start</code></p>' : ''}
            </div>

            <div style="margin: 15px 0; padding: 15px; border-radius: 8px; background: ${hasToken ? '#e8f5e9' : '#fff3e0'};">
              <h3 style="margin: 0 0 10px 0;">
                ${hasToken ? '✅' : '⚠️'} Authentication
              </h3>
              <p style="margin: 0; color: ${hasToken ? 'green' : 'orange'};">
                ${hasToken ? 'Logged in with valid token' : 'Not authenticated'}
              </p>
              ${!hasToken ? '<p style="margin-top: 10px; font-size: 12px; color: #666;"><strong>To login:</strong> Click the extension icon in toolbar → Sign In</p>' : ''}
            </div>

            ${groups.length > 0 ? `
              <div style="margin: 15px 0; padding: 15px; border-radius: 8px; background: #e3f2fd;">
                <h3 style="margin: 0 0 10px 0;">📁 Your Groups (${groups.length})</h3>
                ${groups.map(g => `
                  <div style="padding: 8px; margin: 5px 0; background: white; border-radius: 4px; font-size: 12px;">
                    <strong>${g.name}</strong><br>
                    <span style="color: #666;">FB ID: ${g.facebook_group_id}</span><br>
                    <span style="color: #666;">UUID: ${g.id}</span><br>
                    <span style="color: #666;">Leads: ${g.lead_count || 0}</span>
                  </div>
                `).join('')}
              </div>
            ` : hasToken ? `
              <div style="margin: 15px 0; padding: 15px; border-radius: 8px; background: #e8f5e9;">
                <h3 style="margin: 0 0 10px 0;">📁 No Groups Yet - That's OK!</h3>
                <p style="margin: 0; font-size: 12px; color: #666;">
                  Groups are auto-created when you sync leads. Just capture leads and click "Sync to Database"!
                </p>
              </div>
            ` : ''}

            <div style="margin: 15px 0; padding: 15px; border-radius: 8px; background: #f5f5f5;">
              <h3 style="margin: 0 0 10px 0;">📍 Current Page</h3>
              <p style="margin: 0; font-size: 12px;">
                <strong>Facebook Group ID:</strong> ${DataExtractor.extractGroupIdFromUrl(window.location.href)?.raw || 'Unknown'}<br>
                <strong>Group Name:</strong> ${DataExtractor.extractGroupName()}<br>
                <strong>Page Type:</strong> ${PageDetector.getPageType()}
              </p>
            </div>

            <h3>How It Works:</h3>
            <ol style="font-size: 12px; color: #666; padding-left: 20px;">
              <li><strong>Sign In:</strong> Click extension icon → Sign In (or Sign Up)</li>
              <li><strong>Capture:</strong> Click "Capture" buttons on member requests</li>
              <li><strong>Sync:</strong> Click "Sync to Database" button</li>
              <li><strong>View:</strong> Open Dashboard to see all leads</li>
            </ol>
            <p style="font-size: 11px; color: #888; margin-top: 10px;">
              Groups are auto-created from Facebook Group ID when you sync.
            </p>
          </div>
        `;

        document.body.appendChild(overlay);

        overlay.querySelector('.glc-debug-close').addEventListener('click', () => overlay.remove());
        overlay.addEventListener('click', (e) => { if (e.target === overlay) overlay.remove(); });

      } catch (error) {
        Logger.error('Connection check failed:', error);
        LeadCapture.showNotification('Connection check failed: ' + error.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = '🔌 Check Connection';
      }
    },

    async syncNow() {
      const btn = this.panel.querySelector('#glc-sync-now-btn');
      btn.disabled = true;
      btn.textContent = '⏳ Syncing...';

      try {
        // Get auth token directly from chrome.storage.local
        let token = null;
        try {
          // Use callback style which is more reliable in content scripts
          const storageResult = await new Promise((resolve, reject) => {
            if (!chrome || !chrome.storage || !chrome.storage.local) {
              reject(new Error('chrome.storage.local not available'));
              return;
            }
            chrome.storage.local.get(['authToken', 'tokenExpiry', 'userEmail'], (result) => {
              if (chrome.runtime.lastError) {
                reject(new Error(chrome.runtime.lastError.message));
              } else {
                resolve(result);
              }
            });
          });

          Logger.info('🔑 Storage result:', {
            hasToken: !!storageResult.authToken,
            tokenLength: storageResult.authToken ? storageResult.authToken.length : 0,
            userEmail: storageResult.userEmail,
            expiry: storageResult.tokenExpiry
          });

          // Check if token exists and is not expired
          if (storageResult.authToken) {
            const isExpired = storageResult.tokenExpiry && new Date(storageResult.tokenExpiry) < new Date();
            if (!isExpired) {
              token = storageResult.authToken;
              Logger.info('✅ Token is valid');
            } else {
              Logger.warn('⚠️ Token is expired, expiry:', storageResult.tokenExpiry);
            }
          } else {
            Logger.warn('⚠️ No authToken in storage');
          }
        } catch (e) {
          Logger.error('❌ Token check failed:', e.message);
        }

        if (!token) {
          LeadCapture.showNotification('Not logged in! Click extension icon → Sign In', 'error');
          return;
        }

        // Check backend via background script (bypasses mixed content)
        let backendReachable = false;
        try {
          const healthResult = await new Promise((resolve) => {
            chrome.runtime.sendMessage({ type: 'CHECK_BACKEND_HEALTH' }, (response) => {
              if (chrome.runtime.lastError) {
                resolve({ success: false, reachable: false, error: chrome.runtime.lastError.message });
              } else {
                resolve(response || { success: false, reachable: false, error: 'No response' });
              }
            });
          });
          backendReachable = healthResult.reachable;
        } catch (e) {
          Logger.error('Backend check failed:', e);
        }

        if (!backendReachable) {
          LeadCapture.showNotification('Backend not running. Start it: cd backend && npm start', 'error');
          return;
        }

        // Get unsynced leads
        const result = await new Promise(resolve => {
          chrome.storage.local.get(['localLeads'], resolve);
        });
        const leads = result.localLeads || [];
        const unsyncedLeads = leads.filter(l => !l.synced);

        if (unsyncedLeads.length === 0) {
          LeadCapture.showNotification('All leads already synced!', 'info');
          return;
        }

        Logger.info(`Syncing ${unsyncedLeads.length} leads directly to backend...`);
        let synced = 0;
        let failed = 0;

        for (const lead of unsyncedLeads) {
          try {
            btn.textContent = `⏳ ${synced + failed + 1}/${unsyncedLeads.length}...`;

            // Prepare payload
            const payload = {
              facebookProfileId: lead.facebookProfileId,
              name: lead.name,
              profileUrl: lead.profileUrl,
              groupId: lead.groupId,
              groupName: lead.groupName,
              questions: lead.questions || [],
              timestamp: lead.savedAt || new Date().toISOString()
            };

            Logger.info('Syncing lead:', payload.name, 'to group:', payload.groupId);

            // API call via background script (bypasses mixed content)
            const apiResult = await new Promise((resolve) => {
              chrome.runtime.sendMessage({
                type: 'API_REQUEST',
                endpoint: '/leads',
                method: 'POST',
                body: payload,
                token: token
              }, (response) => {
                if (chrome.runtime.lastError) {
                  resolve({ success: false, error: chrome.runtime.lastError.message });
                } else {
                  resolve(response || { success: false, error: 'No response' });
                }
              });
            });

            Logger.info('API response:', apiResult.status, apiResult.data);

            if (apiResult.success) {
              synced++;
              // Mark as synced in local storage
              const idx = leads.findIndex(l => l.uniqueId === lead.uniqueId);
              if (idx !== -1) {
                leads[idx].synced = true;
                leads[idx].syncedAt = new Date().toISOString();
                leads[idx].backendId = apiResult.data?.lead?.id;
              }
              Logger.info('✅ Synced:', lead.name);
            } else if (apiResult.status === 401) {
              LeadCapture.showNotification('Session expired! Click extension icon → Sign In again', 'error');
              return;
            } else {
              failed++;
              const errorMsg = apiResult.data?.error || (apiResult.data?.errors ? apiResult.data.errors.map(e => e.msg).join(', ') : apiResult.error || 'Unknown error');
              Logger.error('Sync failed for', lead.name, ':', errorMsg);
            }

            // Small delay between requests
            await new Promise(r => setTimeout(r, 300));
          } catch (e) {
            failed++;
            Logger.error('Sync error for', lead.name, ':', e.message);
          }
        }

        // Save updated leads back to storage
        await new Promise(resolve => {
          chrome.storage.local.set({ localLeads: leads }, resolve);
        });

        // Update UI
        this.updateLeadsCount();

        if (synced > 0) {
          LeadCapture.showNotification(`Synced ${synced} leads! ${failed > 0 ? `(${failed} failed)` : ''}`, 'success');
        } else {
          LeadCapture.showNotification(`Sync failed: ${failed} leads could not be synced`, 'error');
        }

      } catch (error) {
        Logger.error('Sync failed:', error);
        LeadCapture.showNotification('Sync failed: ' + error.message, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = '🔄 Sync to Database';
      }
    },

    exportLeadsAsCSV(leads) {
      if (leads.length === 0) {
        LeadCapture.showNotification('No leads to export', 'warning');
        return;
      }

      // Create CSV content
      const headers = ['Name', 'Profile ID', 'Profile URL', 'Group ID', 'Group Name', 'Captured At', 'Synced', 'Questions & Answers'];
      const rows = leads.map(lead => [
        lead.name,
        lead.facebookProfileId,
        lead.profileUrl,
        lead.groupId,
        lead.groupName || '',
        lead.savedAt || lead.capturedAt,
        lead.synced ? 'Yes' : 'No',
        (lead.questions || []).map(q => `Q: ${q.question} A: ${q.answer}`).join(' | ')
      ]);

      const csvContent = [headers, ...rows]
        .map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
        .join('\n');

      // Download
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `leads_${new Date().toISOString().split('T')[0]}.csv`;
      a.click();
      URL.revokeObjectURL(url);

      LeadCapture.showNotification(`Exported ${leads.length} leads to CSV`, 'success');
    },

    gatherDebugInfo() {
      const mainContent = document.querySelector('[role="main"]');

      // Find all profile links (excluding help, groups, photos, videos, policies)
      const profileLinks = [];
      document.querySelectorAll('a[href*="facebook.com"]').forEach(link => {
        const href = link.href;
        if (!href.includes('/groups/') && !href.includes('photo') && !href.includes('video') &&
            !href.includes('/help') && !href.includes('policies') && !href.includes('settings') &&
            !href.includes('business') && !href.includes('privacy')) {
          profileLinks.push(href.substring(0, 80));
        }
      });

      // Also look for potential profile links by other patterns
      document.querySelectorAll('a[role="link"]').forEach(link => {
        const href = link.href || '';
        const text = link.textContent.trim();
        // If link has short text (like a name) and an image, it might be a profile link
        if (text.length > 0 && text.length < 50 && !text.includes('\n')) {
          const hasImg = link.querySelector('image, img, svg');
          if (hasImg && href && !profileLinks.includes(href.substring(0, 80))) {
            profileLinks.push(`[with img] ${href.substring(0, 60)} - "${text.substring(0, 20)}"`);
          }
        }
      });

      // Find all buttons
      const buttons = [];
      document.querySelectorAll('[role="button"]').forEach(btn => {
        const text = btn.textContent.trim().substring(0, 50);
        if (text) buttons.push(text);
      });

      // Find cards using our detection
      const cards = ButtonInjector.findMemberRequestCards();
      const cardsInfo = cards.map((card, i) => {
        // Find all links in the card
        const allLinks = card.querySelectorAll('a[href]');
        const nonGroupLinks = [];
        allLinks.forEach(link => {
          const href = link.href || '';
          if (!href.includes('/groups/') && href.includes('facebook.com')) {
            nonGroupLinks.push(href.substring(0, 60));
          }
        });

        // Find potential names
        const spans = card.querySelectorAll('span[dir="auto"], strong');
        const potentialNames = [];
        spans.forEach(span => {
          const text = span.textContent.trim();
          if (text.length >= 2 && text.length <= 50 && !text.includes('\n') &&
              !text.includes('Requested') && !text.includes('ago') &&
              !text.includes('Approve') && !text.includes('Decline')) {
            potentialNames.push(text.substring(0, 30));
          }
        });

        const profileLink = card.querySelector('a[href*="facebook.com"]:not([href*="/groups/"])');

        return `Card ${i + 1}:
  Size: ${card.offsetWidth}x${card.offsetHeight}
  Profile link: ${profileLink ? profileLink.href.substring(0, 60) : 'NOT FOUND'}
  Non-group links (${nonGroupLinks.length}): ${nonGroupLinks.slice(0, 3).join(', ') || 'None'}
  Potential names: ${potentialNames.slice(0, 5).join(', ') || 'None found'}
  Text preview: ${card.textContent.replace(/\s+/g, ' ').substring(0, 100)}...`;
      }).join('\n\n');

      return {
        pageInfo: {
          url: window.location.href,
          pageType: PageDetector.getPageType(),
          isPendingPage: PageDetector.isPendingMembersPage(),
          isMembershipPage: PageDetector.isMembershipQuestionsPage(),
          hasMainContent: !!mainContent,
          title: document.title
        },
        detection: {
          dataPagelets: document.querySelectorAll('[data-pagelet]').length,
          articles: document.querySelectorAll('[role="article"]').length,
          listItems: document.querySelectorAll('[role="listitem"]').length,
          rows: document.querySelectorAll('[role="row"]').length,
          visualCompletion: document.querySelectorAll('[data-visualcompletion]').length,
          roleButtons: document.querySelectorAll('[role="button"]').length
        },
        elements: {
          approveButtons: document.querySelectorAll('[aria-label*="Approve" i], [aria-label*="Accept" i]').length,
          declineButtons: document.querySelectorAll('[aria-label*="Decline" i], [aria-label*="Reject" i]').length,
          approveText: (document.body.textContent.match(/approve/gi) || []).length,
          declineText: (document.body.textContent.match(/decline/gi) || []).length
        },
        profileLinks: [...new Set(profileLinks)],
        buttons: [...new Set(buttons)].filter(t => t.length > 0 && t.length < 30),
        cards: cards,
        cardsInfo: cardsInfo
      };
    }
  };

  // ============================================================================
  // INITIALIZATION
  // ============================================================================

  function initialize() {
    Logger.info('Initializing Group Lead Collector');
    Logger.info('Current URL:', window.location.href);
    Logger.info('Page type:', PageDetector.getPageType());

    // Check if we're on ANY Facebook groups page
    const isGroupsPage = window.location.href.includes('facebook.com/groups');

    if (isGroupsPage) {
      Logger.info('On Facebook Groups page, setting up...');

      // Always create control panel on groups pages
      ControlPanel.create();

      // Start watching for URL changes
      UrlWatcher.startWatching();

      // Start observer for dynamic content
      ObserverManager.startObserver();

      // Try to inject buttons after page loads
      setTimeout(function() {
        const count = ButtonInjector.injectButtonsIntoPage();
        if (count > 0) {
          ControlPanel.updateStatus(count + ' buttons ready', true);
        } else {
          ControlPanel.updateStatus('Click to scan', false);
        }
      }, 2000);

      // Re-try after more content loads
      setTimeout(function() { ButtonInjector.injectButtonsIntoPage(); }, 4000);
      setTimeout(function() { ButtonInjector.injectButtonsIntoPage(); }, 6000);
    } else {
      Logger.info('Not on Facebook Groups page');
    }
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', initialize); }
  else { initialize(); }

  Logger.info('Group Lead Collector content script ready');
})();
