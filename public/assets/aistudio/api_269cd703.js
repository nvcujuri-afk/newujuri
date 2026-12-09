(function () {
  if (typeof window === 'undefined') return;
  window.NVC = window.NVC || {};
  NVC.Api = NVC.Api || {};

  const cfg = NVC.Config && NVC.Config.GOOGLE_SHEETS_CONFIG;

  function getSessionToken() {
    const currentUser = typeof window !== 'undefined' && window.state && window.state.currentUser;
    if (currentUser && currentUser.sessionToken) return currentUser.sessionToken;
    try {
      const session = JSON.parse(localStorage.getItem('nvc_session') || '{}');
      if (session.user && session.user.sessionToken) return session.user.sessionToken;
    } catch (error) {
      console.warn('Could not read the saved Google Sheets session token:', error);
    }
    return '';
  }

  function getBranchHiddenComplaintsStorageKey() {
    const currentUser = window.state && window.state.currentUser;
    if (!currentUser || currentUser.role !== 'shakha') return '';
    const userId = String(currentUser.username || currentUser.id || '').trim().toLowerCase();
    return userId ? `nvc_hidden_complaints_${encodeURIComponent(userId)}` : '';
  }

  function getBranchHiddenComplaintIds() {
    const storageKey = getBranchHiddenComplaintsStorageKey();
    if (!storageKey) return [];
    try {
      const ids = JSON.parse(localStorage.getItem(storageKey) || '[]');
      return Array.isArray(ids) ? ids.map(id => String(id).trim()) : [];
    } catch (error) {
      console.warn('Could not read locally hidden complaints:', error);
      return [];
    }
  }

  NVC.Api.hideComplaintLocally = function (complaintId) {
    const storageKey = getBranchHiddenComplaintsStorageKey();
    if (!storageKey) return { success: false, message: 'यो सुविधा शाखा प्रयोगकर्ताका लागि मात्र उपलब्ध छ' };

    try {
      const ids = getBranchHiddenComplaintIds();
      const id = String(complaintId).trim();
      if (!ids.includes(id)) {
        ids.push(id);
        localStorage.setItem(storageKey, JSON.stringify(ids));
      }

      const stateObj = window.state || (NVC.State && NVC.State.state) || {};
      const complaints = (stateObj.complaints || []).filter(complaint =>
        String(complaint.id || complaint['उजुरी दर्ता नं'] || '').trim() !== id
      );
      if (NVC.State && typeof NVC.State.set === 'function') NVC.State.set('complaints', complaints);
      else stateObj.complaints = complaints;
      return { success: true };
    } catch (error) {
      console.error('Could not hide complaint in this browser:', error);
      return { success: false, message: 'उजुरी यस ब्राउजरबाट हटाउन सकिएन' };
    }
  };

  /**
   * समितिको निर्णय प्रस्ताव (मोडेलको पाठ) अनुसार छानविन प्रकृया सुझाव मिलाउने — दर्ता फारम AI बक्सको लागि।
   * निर्णय वाक्यांशहरू प्राथमिकता: विशिष्ट (लामो) पहिले, सामान्य पछि।
   */
  function alignInvestigationProcedureToCommitteeDecision(committeeDecision, modelProcedure) {
    const d = String(committeeDecision || '').trim();
    if (!d) return modelProcedure || '';
    const pairs = [
      {
        re: /अख्तियार दुरुपयोग अनुसन्धान आयोगलाई सम्बोधन/i,
        proc: 'अख्तियार दुरुपयोग अनुसन्धान आयोगसँग समन्वय राख्दै केन्द्रलाई बोधार्थ अभिलेख गर्ने; थप आधार प्रमाण वा उजुरी प्राप्त भएपछि समितिमा पुनः प्रस्तुत गर्ने।'
      },
      {
        re: /अन्य निकायलाई सम्बोधन गरी केन्द्रलाई बोधार्थ.*सो निकायमा लेखी पठाउने/i,
        proc: 'सम्बोधित अन्य निकायमा आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी आउने गरी लेखी पठाउने; प्रतिवेदन प्राप्त भएपछि अभिलेख तथा अनुगमन गर्ने।'
      },
      {
        re: /उजुरीमा उल्लेखित व्यहोरा स्पष्ट नभएकोले.*तामेलीमा राख्ने/i,
        proc: 'उजुरीमा उल्लेखित व्यहोरा स्पष्ट नभएकोले तामेलीमा राखी थप स्पष्ट विवरण सहितको उजुरी प्राप्त भएपछि छानविन प्रक्रिया सञ्चालन गर्ने।'
      },
      {
        re: /उजुरीका सम्बन्धमा पछि थप आधार प्रमाण फेला परेमा.*तामेलीमा राख्ने/i,
        proc: 'थप आधार प्रमाण प्राप्त भएपछि सोही बमोजिम कारबाही हुने सम्भावनाका लागि उजुरीलाई तामेलीमा राखी नियमित अनुगमन गर्ने।'
      },
      {
        re: /छानविन गर्न टोली गठन गर्ने/i,
        proc: 'उजुरीमा उल्लेखित विषयमा छानविन गर्न समितिबाट टोली गठन गरी कार्यदिशा, समयसीमा र प्रतिवेदन ढाँचा तोकी अनुसन्धान अघि बढाउने।'
      },
      {
        re: /छानविन गरी राय सहितको प्रतिवेदन पठाउन लेखी पठाउने/i,
        proc: 'उजुरीमा उल्लेखित विषयमा छानविन गरी राय सहितको प्रतिवेदन तयार पारी सम्बन्धित निकाय वा केन्द्रमा पठाउने प्रकृया पूरा गर्न सुझाउने।'
      },
      {
        re: /आवश्यक छानविन गरी कारबाही कारबाही गर्न लेखी पठाउने/i,
        proc: 'आवश्यक छानविन सम्पन्न गरी निष्कर्षसहित कानुन बमोजिम कारबाही अघि बढाउने प्रक्रिया (प्रमाण सङ्कलन, खण्डिक विभाजन, निर्णय) मार्गनिर्देश गर्ने।'
      },
      {
        re: /आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी गराउन लेखी पठाउने/i,
        proc: 'छानविन तथा कारबाही गरी प्राप्त नतिजा र जानकारी केन्द्रमा पेश गर्न आवश्यक पत्राचार र प्रतिवेदन तयार गर्ने प्रकृया अघि बढाउने।'
      },
      {
        re: /सम्बद्ध विवरण कागजात सहित राय\/?प्रतिक्रिया माग गर्ने/i,
        proc: 'सम्बद्ध विवरण कागजात सहित राय/प्रतिक्रिया माग गरी छानविन अघि बढाउने।'
      },
      {
        re: /बुँदागत रुपमा राय प्रतिक्रिया माग गर्ने/i,
        proc: 'उजुरीमा उल्लेखित विषयमा बुँदागत रुपमा राय/प्रतिक्रिया माग गरी प्राप्त जवाफका आधारमा छानविन गर्ने।'
      }
    ];
    for (let i = 0; i < pairs.length; i++) {
      if (pairs[i].re.test(d)) return pairs[i].proc;
    }
    return modelProcedure || '';
  }

  try {
    NVC.Api.alignInvestigationProcedureToCommitteeDecision = alignInvestigationProcedureToCommitteeDecision;
  } catch (e) { /* ignore */ }

  // Full-featured JSONP-based GET (moved from script.js)
  NVC.Api.getFromGoogleSheets = async function (action, params = {}) {
    if (!cfg || !cfg.ENABLED) {
      console.log('ℹ️ Google Sheets disabled');
      return { success: false, data: [], message: 'Integration disabled' };
    }
    if (!cfg.API_KEY) return { success: false, data: [], message: 'API Key missing' };
    if (!cfg.WEB_APP_URL || cfg.WEB_APP_URL.includes('script.google.com/macros/s/') === false) {
      return { success: false, data: [], message: 'Invalid Web App URL' };
    }

    let url = cfg.WEB_APP_URL;
    url += `?action=${encodeURIComponent(action)}`;
    url += `&apiKey=${encodeURIComponent(cfg.API_KEY)}`;
    const requestParams = { ...(params || {}) };
    if (action !== 'authenticateUser') {
      const sessionToken = getSessionToken();
      if (sessionToken) requestParams.authToken = sessionToken;
    }
    Object.keys(requestParams).forEach(key => {
      const v = requestParams[key];
      if (v !== undefined && v !== null && v !== '') url += `&${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`;
    });
    const callbackName = `jsonp_${action}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    url += `&callback=${callbackName}`;
    url += `&t=${Date.now()}`;

    const parseResponseText = (text) => {
      const trimmed = String(text).trim();

      // Check if response is HTML (error page) instead of JSON
      if (trimmed.startsWith('<!DOCTYPE') || trimmed.startsWith('<html') || trimmed.startsWith('<')) {
        console.warn('Received HTML response instead of JSON, likely a 404 or error page');
        return { success: false, message: 'Google Apps Script endpoint not available (404 error)', data: [] };
      }

      let parsed = null;
      try {
        if (trimmed.startsWith(`${callbackName}(`) && trimmed.endsWith(')')) {
          parsed = JSON.parse(trimmed.substring(callbackName.length + 1, trimmed.length - 1));
        } else {
          parsed = JSON.parse(trimmed);
        }
      } catch (parseError) {
        console.warn('Failed to parse response as JSON:', parseError, 'Response text:', trimmed.substring(0, 200));
        return { success: false, message: 'Invalid JSON response from server', data: [] };
      }

      if (Array.isArray(parsed)) {
        return { success: true, data: parsed, count: parsed.length };
      }
      if (parsed && Array.isArray(parsed.data) && parsed.success === undefined) {
        parsed.success = true;
      }
      if (parsed && parsed.success === undefined) {
        parsed.success = !!parsed.data || !!parsed.id;
      }
      return parsed;
    };

    if (typeof fetch === 'function') {
      try {
        const response = await fetch(url, { method: 'GET', credentials: 'omit', cache: 'no-store' });

        // Check for HTTP errors
        if (!response.ok) {
          console.warn(`HTTP error: ${response.status} ${response.statusText}`);
          if (response.status === 404) {
            return { success: false, message: 'Google Apps Script endpoint not found (404)', data: [] };
          }
          return { success: false, message: `HTTP ${response.status}: ${response.statusText}`, data: [] };
        }

        const text = await response.text();
        return parseResponseText(text);
      } catch (fetchError) {
        console.warn('getFromGoogleSheets fetch failed, using JSONP fallback', fetchError);
      }
    }

    return new Promise((resolve) => {
      try {
        const globalObject = typeof globalThis !== 'undefined' ? globalThis : window;
        let isResolved = false;
        let retryCount = 0;

        const cleanup = (removeCallback = true) => {
          clearTimeout(timeout);
          if (removeCallback) {
            try { if (globalObject[callbackName]) delete globalObject[callbackName]; } catch (e) { }
          }
          try { if (script && script.parentNode) script.parentNode.removeChild(script); } catch (e) { }
        };

        const timeout = setTimeout(() => {
          if (!isResolved) {
            if (retryCount < (cfg.MAX_RETRIES || 3)) {
              retryCount++;
              const newCallback = `${callbackName}_retry${retryCount}`;
              globalObject[newCallback] = globalObject[callbackName];
              cleanup(false);
              setTimeout(() => {
                url = url.replace(/&callback=[^&]+/, `&callback=${newCallback}`);
                url = url.replace(/&t=\d+/, `&t=${Date.now()}`);
                script.src = url;
                document.head.appendChild(script);
              }, (cfg.RETRY_DELAY || 1000) * retryCount);
            } else {
              cleanup();
              resolve({ success: false, data: [], message: 'Timeout after retries', action });
            }
          }
        }, cfg.TIMEOUT || 30000);

        globalObject[callbackName] = function (response) {
          if (isResolved) return;
          isResolved = true; cleanup();
          let formatted = response || { success: false, data: [] };
          if (Array.isArray(formatted)) formatted = { success: true, data: formatted, count: formatted.length };
          else if (formatted.data && Array.isArray(formatted.data) && formatted.success === undefined) formatted.success = true;
          else if (formatted.success === undefined) formatted.success = !!formatted.data || !!formatted.id;
          resolve(formatted);
        };

        const script = document.createElement('script');
        script.src = url; script.async = true;
        script.onerror = function (error) {
          if (isResolved) return;
          if (retryCount < (cfg.MAX_RETRIES || 3)) {
            retryCount++;
            setTimeout(() => {
              try { url = url.replace(/&t=\d+/, `&t=${Date.now()}`); } catch (e) { }
              const newScript = document.createElement('script'); newScript.src = url; newScript.async = true; newScript.onerror = script.onerror;
              document.head.appendChild(newScript);
            }, (cfg.RETRY_DELAY || 1000) * retryCount);
          } else {
            cleanup();
            const fetchUrl = url.replace(/&callback=[^&]+/, '').replace(/&t=\d+/, `&t=${Date.now()}`);
            fetch(fetchUrl, { method: 'GET', credentials: 'omit', cache: 'no-store' })
              .then(resp => resp.text())
              .then(text => resolve(parseResponseText(text)))
              .catch(fetchError => {
                try { if (typeof NVC.UI !== 'undefined' && typeof NVC.UI.showToast === 'function') NVC.UI.showToast('❌ Google Sheets connect हुन सकेन। Apps Script Web App deployment (Anyone access) र URL जाँच गर्नुहोस्।', { bg: '#d32f2f' }); } catch (e) { }
                console.error('❌ Google Sheets Script Load Error: Possible CORS or Permissions issue. Ensure "Who has access" is set to "Anyone". URL:', url, fetchError);
                resolve({ success: false, data: [], message: 'Network error after retries', action });
              });
          }
        };

        document.head.appendChild(script);
      } catch (error) {
        resolve({ success: false, data: [], message: String(error), action });
      }
    });
  };

  // POST helper for large payloads to Google Sheets (avoids long-URL/JSONP truncation)
  NVC.Api.postLargeToGoogleSheets = async function (action, data = {}) {
    if (!cfg || !cfg.ENABLED) {
      return { success: true, message: 'Data saved locally (Google Sheets disabled)', id: data.id || null, local: true };
    }
    try {
      const bodyParams = new URLSearchParams();
      bodyParams.append('action', action);
      bodyParams.append('apiKey', cfg.API_KEY);
      if (action !== 'authenticateUser') {
        const sessionToken = getSessionToken();
        if (sessionToken) bodyParams.append('authToken', sessionToken);
      }
      Object.keys(data || {}).forEach(k => {
        const v = data[k];
        if (v !== undefined && v !== null) bodyParams.append(k, String(v));
      });

      const resp = await fetch(cfg.WEB_APP_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: bodyParams.toString(),
        credentials: 'omit',
        cache: 'no-store'
      });
      if (!resp || !resp.ok) return { success: false, message: `HTTP ${resp.status || 'error'}` };
      let json = null;
      try { json = await resp.json(); } catch (e) { json = null; }
      if (!json) return { success: false, message: 'Invalid JSON response' };
      return json;
    } catch (error) {
      console.error('postLargeToGoogleSheets failed', error);
      return { success: false, message: String(error) };
    }
  };

  // Full-featured JSONP POST (moved from script.js)
  NVC.Api.postToGoogleSheets = async function (action, data = {}) {
    if (!cfg || !cfg.ENABLED) {
      return { success: true, message: 'Data saved locally (Google Sheets disabled)', id: data.id || null, local: true };
    }

    // First, try a direct POST (preferred) — faster and avoids JSONP timing issues.
    try {
      if (typeof fetch === 'function') {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const signal = controller ? controller.signal : undefined;
        const postTimeout = (cfg.POST_TIMEOUT && Number(cfg.POST_TIMEOUT)) ? Number(cfg.POST_TIMEOUT) : 10000;
        const timeoutId = controller ? setTimeout(() => controller.abort(), postTimeout) : null;

        const bodyParams = new URLSearchParams();
        bodyParams.append('action', action);
        bodyParams.append('apiKey', cfg.API_KEY);
        if (action !== 'authenticateUser') {
          const sessionToken = getSessionToken();
          if (sessionToken) bodyParams.append('authToken', sessionToken);
        }
        Object.keys(data || {}).forEach(k => {
          const v = data[k]; if (v !== undefined && v !== null) bodyParams.append(k, String(v));
        });

        try {
          const resp = await fetch(cfg.WEB_APP_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: bodyParams.toString(),
            credentials: 'omit',
            cache: 'no-store',
            signal
          });
          if (timeoutId) clearTimeout(timeoutId);
          if (resp && resp.ok) {
            try { const json = await resp.json(); if (json) return json; } catch (e) { /* fallthrough to JSONP */ }
          }
        } catch (postError) {
          if (timeoutId) clearTimeout(timeoutId);
          console.warn('postToGoogleSheets POST attempt failed, falling back to JSONP', postError);
        }
      }
    } catch (e) {
      console.warn('postToGoogleSheets POST probe errored, will use JSONP fallback', e);
    }

    return new Promise((resolve) => {
      try {
        let url = cfg.WEB_APP_URL;
        url += `?action=${encodeURIComponent(action)}`;
        url += `&apiKey=${encodeURIComponent(cfg.API_KEY)}`;
        url += `&t=${Date.now()}`; // Add timestamp to prevent caching

        const enhanced = { ...data };
        if (action !== 'authenticateUser') {
          const sessionToken = getSessionToken();
          if (sessionToken) enhanced.authToken = sessionToken;
        }
        try { Object.keys(data || {}).forEach(k => { const v = data[k]; if (v === undefined || v === null) return; const keyStr = String(k); if (/date|मिति|दर्ता/i.test(keyStr)) enhanced[`${k}Iso`] = String(v); }); } catch (e) { }

        Object.keys(enhanced).forEach(key => { const value = enhanced[key]; if (value !== undefined && value !== null) { url += `&${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`; } });
        const callbackName = `post_${action}_${Date.now()}`;
        url += `&callback=${callbackName}`;

        let isResolved = false; let didTimeout = false; let lateHandled = false;
        const timeout = setTimeout(() => {
          if (!isResolved) { didTimeout = true; isResolved = true; resolve({ success: false, message: 'Request timed out. Saved locally for later sync.', id: data.id, local: true, timeout: true }); }
        }, cfg.TIMEOUT || 60000);

        window[callbackName] = function (response) {
          if (lateHandled) return;
          if (didTimeout) { lateHandled = true; try { const isSuccess = response && (response.success === true || response.success === 'true'); if (isSuccess) { try { if (typeof NVC.UI !== 'undefined' && typeof NVC.UI.showToast === 'function') NVC.UI.showToast('✅ उजुरी Google Sheet मा सेभ भयो (ढिलो प्रतिक्रिया)', { bg: '#2e7d32' }); } catch (e) { } } } catch (e) { } finally { try { delete window[callbackName]; } catch (e) { }; try { if (script && script.parentNode) script.parentNode.removeChild(script); } catch (e) { } } return; }
          if (isResolved) return; isResolved = true; clearTimeout(timeout); try { delete window[callbackName]; } catch (e) { };
          try { if (script && script.parentNode) script.parentNode.removeChild(script); } catch (e) { }
          let formatted = response || { success: false, message: 'No response from server', id: data.id, local: true };
          if (typeof formatted === 'string') { try { formatted = JSON.parse(formatted); } catch (e) { formatted = { success: false, message: formatted, id: data.id, local: true }; } }
          if (formatted.success === undefined) formatted.success = false;
          resolve(formatted);
        };

        const script = document.createElement('script'); script.src = url; script.async = true;
        script.onerror = function (error) {
          if (isResolved) return;
          (async () => {
            try {
              clearTimeout(timeout);
              const bodyParams = new URLSearchParams(); bodyParams.append('action', action); bodyParams.append('apiKey', cfg.API_KEY);
              if (action !== 'authenticateUser') {
                const sessionToken = getSessionToken();
                if (sessionToken) bodyParams.append('authToken', sessionToken);
              }
              Object.keys(enhanced || data).forEach(k => { const v = (enhanced && enhanced[k] !== undefined) ? enhanced[k] : data[k]; if (v !== undefined && v !== null) bodyParams.append(k, String(v)); });
              const resp = await fetch(cfg.WEB_APP_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: bodyParams.toString(), credentials: 'omit' });
              let json = null; try { json = await resp.json(); } catch (e) { json = null; }
              if (json && (json.success === true || json.success === 'true')) { isResolved = true; try { delete window[callbackName]; } catch (e) { } try { if (script && script.parentNode) script.parentNode.removeChild(script); } catch (e) { } resolve(json); return; }
            } catch (fetchError) {
              console.error('❌ Google Sheets Fallback Fetch Error:', fetchError);
            }
            if (isResolved) return; isResolved = true; clearTimeout(timeout); try { delete window[callbackName]; } catch (e) { } try { if (script && script.parentNode) script.parentNode.removeChild(script); } catch (e) { } resolve({ success: false, message: 'Network error - saved locally', id: data.id, local: true, error: String(error) });
          })();
        };

        document.head.appendChild(script);
      } catch (error) {
        resolve({ success: false, message: String(error), id: data.id, local: true });
      }
    });
  };

  // Analyze text using configured AI gateway (Gemini). Returns the parsed AI response or { success:false, error }
  NVC.Api.analyzeWithGemini = async function (text) {
    try {
      const aiUrl = (NVC.Config && NVC.Config.AI_GATEWAY_URL) ? NVC.Config.AI_GATEWAY_URL : '';
      if (!aiUrl) return { success: false, error: 'AI_GATEWAY_URL not configured' };

      let catalogHint = '';
      let localLawCandidates = [];
      try {
        if (window.NVC && NVC.Laws) {
          if (typeof NVC.Laws.formatActsForPrompt === 'function') {
            catalogHint = NVC.Laws.formatActsForPrompt(text, 15);
          }
          if (typeof NVC.Laws.suggestFromComplaint === 'function') {
            localLawCandidates = NVC.Laws.suggestFromComplaint(text, 8);
          }
        }
      } catch (e) { /* ignore */ }

      const promptContext = `तपाईं एक उजुरी विश्लेषण विशेषज्ञ हुनुहुन्छ। तल दिइएको उजुरीको विवरण पढेर नेपालको प्रचलित ऐन, नियम र कानूनहरूको आधारमा विश्लेषण गरी निम्न कुराहरू समावेश गरी JSON फर्म्याटमा मात्र उत्तर दिनुहोस् (अरू व्याख्या वा Markdown नलेख्नुहोस्):
1. priority: "उच्च", "मध्यम", वा "न्यून" (गम्भीरताको आधारमा)
2. classification: उजुरीको वर्ग (जस्तै: भ्रष्टाचार, सार्वजनिक खरिद, सेवा प्रवाह, कर्मचारी आचरण, पूर्वाधार निर्माण आदि)
3. summary: उजुरीको संक्षिप्त सारांश (नेपालीमा)
4. suggestedLaws: यस उजुरीसँग प्रत्यक्ष सम्बन्धित नेपालका विद्यमान ऐन, संहिता वा नियमावलीहरू र तिनका **विशिष्ट दफा (Section) वा नियम (Rule) नम्बरहरू** सहितको Array। प्रत्येक item मा 'name' (ऐनको पूरा नाम), 'section' (दफा वा नियम नम्बर र शीर्षक), र 'description' (उक्त दफाले व्यवस्था गरेको प्रावधानको संक्षिप्त सार) हुनुपर्छ। कम्तीमा २, बढीमा ६ वटा प्रावधान दिनुहोस्।
      5. committeeDecision: उजुरी व्यवस्थापन समितिको निर्णय प्रस्ताव। तलका सम्भावित निर्णय मध्ये उजुरीको प्रकृति अनुसार एउटा मात्र छानी तल लेखिएकै शब्द/वाक्य संरचनामा नजिक राखेर लेख्नुहोस् (अङ्क वा बिन्दु नम्बर नथप्नुहोस्):
       - उजुरीमा उल्लेखित विषयमा बुँदागत रुपमा राय प्रतिक्रिया माग गर्ने।
       - सम्बद्ध विवरण कागजात सहित राय/प्रतिक्रिया माग गर्ने।
       - आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी गराउन लेखी पठाउने।
       - आवश्यक छानविन गरी कारबाही कारबाही गर्न लेखी पठाउने।
       - उजुरीमा उल्लेखित विषयमा छानविन गरी राय सहितको प्रतिवेदन पठाउन लेखी पठाउने।
       - उजुरीमा उल्लेखित विषयमा छानविन गर्न टोली गठन गर्ने।
       - अख्तियार दुरुपयोग अनुसन्धान आयोगलाई सम्बोधन गरी केन्द्रलाई बोधार्थ दिइएकोमा सो आयोगबाट समेत छानविन भैरहेको हुनसक्ने भएकोले पछि थप आधार प्रमाण फेला परेमा वा थप उजुरी प्राप्त भएमा सोही बमोजिम हुने नै हुँदा हाल तामेलीमा राख्ने।
       - अन्य निकायलाई सम्बोधन गरी केन्द्रलाई बोधार्थ दिइएकोमा आवश्यक छानविन तथा कारबाही गरी केन्द्रलाई जानकारी गराउन सो निकायमा लेखी पठाउने।
       - उजुरीका सम्बन्धमा पछि थप आधार प्रमाण फेला परेमा सोही बमोजिम हुने नै हुँदा हाल उजुरीलाई तामेलीमा राख्ने।
       - उजुरीमा उल्लेखित व्यहोरा स्पष्ट नभएकोले पछि थप स्पष्ट व्यहोराको उजुरी प्राप्त हुन आएमा सोही बमोजिम हुने नै हुँदा हाल उजुरीलाई तामेलीमा राख्ने।
      6. investigationProcedure: committeeDecision ले तोकेको कार्यसँग पूर्ण मेल खाने गरी कानुनी तथा प्राविधिक छानविन प्रकृया लेख्नुहोस्। investigationProcedure मा committeeDecision मा नभएका नयाँ दिशा वा विपरीत कार्य नसमावेश गर्नुहोस्।
       उदाहरण: committeeDecision "सम्बद्ध विवरण कागजात सहित राय/प्रतिक्रिया माग गर्ने।" भएमा investigationProcedure अनिवार्य रूपमा सोही मागलाई छानबिनको पहिलो चरण मान्दै लेख्नुहोस्, जस्तै: "सम्बद्ध विवरण कागजात सहित राय/प्रतिक्रिया माग गरी छानविन अघि बढाउने।"
       अन्य निर्णय प्रस्तावहरूका लागि पनि सोही निर्णयमा उल्लेख भएका क्रियाहरू (बुँदागत माग, कागजात सहित माग, छानविन/कारबाही, केन्द्रलाई जानकारी, टोली गठन, तामेली, अन्य निकाय वा आयोगलाई सम्बोधन आदि) लाई छानविन प्रकृयाको चरणबद्ध वर्णनमा दोहोर्याउनुहोस्।

    नोट: नेपालको विद्यमान ऐन, नियमावली, संहिता तथा कानुनहरूको व्यापक सूची www.lawcommission.gov.np मा उपलब्ध छ। उजुरीसँग प्रत्यक्ष सम्बन्धित ऐन/कानूनका प्रावधानहरू मात्र समावेश गर्नुहोस्। तलको सन्दर्भ सूची उजुरी अनुसार सम्भावित ऐनहरू हो — यही मात्र सीमित होइन, तर यसभन्दा बाहिरका सम्बन्धित ऐन पनि समावेश गर्नुहोस्।
${catalogHint ? `\nउजुरी अनुसार सम्भावित सम्बन्धित ऐनहरू (सन्दर्भ): ${catalogHint}\n` : ''}
उजुरीको विवरण:
${text}`;

      const resp = await fetch(aiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: promptContext }),
        cache: 'no-store',
        credentials: 'omit'
      });

      if (!resp || (resp.status && resp.status >= 400)) {
        let txt = '';
        try { txt = await resp.text(); } catch (e) { }
        return { success: false, error: `AI gateway error: ${resp.status || 'unknown'}`, raw: txt };
      }

      const data = await resp.json();
      if (!data) return { success: false, error: 'Empty response from AI gateway' };

      // Normalize response into a consistent shape:
      // { success: true, priority, classification, summary, sentiment, raw }
      const provider = (data && data.data) ? data.data : data;

      // Helper to extract main textual output from various provider shapes
      const extractText = (obj) => {
        if (!obj) return null;
        if (typeof obj === 'string') return obj;
        if (typeof obj.outputText === 'string') return obj.outputText;
        if (typeof obj.text === 'string') return obj.text;
        if (Array.isArray(obj.candidates) && obj.candidates.length) {
          const c = obj.candidates[0];
          if (typeof c === 'string') return c;
          if (typeof c.output === 'string') return c.output;
          if (c.content) {
            if (typeof c.content === 'string') return c.content;
            if (Array.isArray(c.content)) return c.content.map(i => (typeof i === 'string' ? i : (i.text || ''))).join(' ');
          }
          if (typeof c.text === 'string') return c.text;
        }
        if (Array.isArray(obj.outputs) && obj.outputs.length) {
          const o = obj.outputs[0];
          if (typeof o === 'string') return o;
          if (o.content) {
            if (typeof o.content === 'string') return o.content;
            if (Array.isArray(o.content)) return o.content.map(i => (typeof i === 'string' ? i : (i.text || ''))).join(' ');
          }
          if (typeof o.text === 'string') return o.text;
        }
        if (Array.isArray(obj.choices) && obj.choices.length) {
          const ch = obj.choices[0];
          if (typeof ch === 'string') return ch;
          if (ch.text) return ch.text;
          if (ch.message && (ch.message.content || ch.message)) return (ch.message.content || ch.message);
        }
        // Try common nested fields
        if (obj.result && typeof obj.result === 'string') return obj.result;
        if (obj.generated_text && typeof obj.generated_text === 'string') return obj.generated_text;
        return null;
      };

      const textOut = extractText(provider) || extractText(data) || '';

      // Try parse JSON body from textual output (some prompts ask model to return JSON)
      let parsed = null;
      try { parsed = textOut && textOut.trim().startsWith('{') ? JSON.parse(textOut) : null; } catch (e) { parsed = null; }

      const result = { success: true, raw: data };

      if (parsed && typeof parsed === 'object') {
        result.priority = parsed.priority || parsed.severity || parsed.level || parsed.importance || null;
        result.classification = parsed.classification || parsed.category || parsed.type || null;
        result.summary = parsed.summary || parsed.excerpt || parsed.description || null;
        result.sentiment = parsed.sentiment || parsed.tone || null;
        const aiSuggestedLaws = parsed.suggestedLaws || [];
        result.suggestedLaws = (window.NVC && NVC.Laws && typeof NVC.Laws.mergeSuggestedLaws === 'function')
          ? NVC.Laws.mergeSuggestedLaws(aiSuggestedLaws, localLawCandidates, 6)
          : aiSuggestedLaws;
        result.committeeDecision = parsed.committeeDecision || parsed.decision || null;
        result.investigationProcedure = parsed.investigationProcedure || parsed.procedure || null;
        if (result.committeeDecision) {
          result.investigationProcedure = alignInvestigationProcedureToCommitteeDecision(
            result.committeeDecision,
            result.investigationProcedure
          );
        }
        result.parsed = parsed;
        return result;
      }

      // Heuristic extraction if no structured JSON returned
      const summary = textOut ? (String(textOut).trim().slice(0, 1000)) : '';

      // Determine priority by keyword heuristics
      const ptxt = (summary || '').toLowerCase();
      let priority = 'न्यून';
      if (/(उच्च|high|critical|urgent|गम्भीर|severe|immediate)/i.test(ptxt)) priority = 'उच्च';
      else if (/(मध्यम|medium|moderate|delay|problem)/i.test(ptxt)) priority = 'मध्यम';

      // Try to infer classification from keywords
      let classification = null;
      if (/(भ्रष्ट|corrupt|bribe|घुस)/i.test(ptxt)) classification = 'भ्रष्टाचार';
      else if (/(खरिद|ठेक्का|procure|tender|bidding|contract)/i.test(ptxt)) classification = 'सार्वजनिक खरिद/ठेक्का';
      else if (/(सडक|भवन|निर्माण|infrastructure|road|bridge)/i.test(ptxt)) classification = 'पूर्वाधार निर्माण';

      result.priority = priority;
      result.classification = classification || 'अन्य';
      result.summary = summary || null;
      result.sentiment = null;

      return result;
    } catch (e) {
      return { success: false, error: String(e) };
    }
  };

  // loadDataFromGoogleSheets: delegate to NVC.Api.getFromGoogleSheets multiple calls and format
  NVC.Api.loadDataFromGoogleSheets = function (forceReload = false) {
    if (window._loadDataPromise && !forceReload) return window._loadDataPromise;
    if (!cfg || !cfg.ENABLED) return Promise.resolve(false);
    const stateObj = window.state || (NVC.State && NVC.State.state) || {};
    if (!stateObj.currentUser) return Promise.resolve(false);
    window._isLoadingData = true;
    const loadPromise = (async function () {
      try {
        const actions = [
          'getComplaints',
          'getProjects',
          'getTechnicalInspectors',
          'getEmployeeMonitoring',
          'getCitizenCharter',
          'getInvestigations',
          'getTechnicalExaminers'
        ];
        const loadSheet = async action => {
          try {
            return await NVC.Api.getFromGoogleSheets(action);
          } catch (error) {
            console.warn(`${action} load failed`, error);
            return null;
          }
        };
        const requests = actions.map(loadSheet);
        const response = await requests[0];
        if (!response || response.success === false) {
          window._lastLoadResult = false;
          return false;
        }

        const complaintsData = Array.isArray(response.data) ? response.data : [];
        const formattedComplaints = complaintsData
          .map(item => {
            try {
              return typeof formatComplaintFromSheet === 'function' ? formatComplaintFromSheet(item) : item;
            } catch (error) {
              return null;
            }
          })
          .filter(Boolean);
        const hiddenComplaintIds = new Set(getBranchHiddenComplaintIds());
        NVC.State.set('complaints', formattedComplaints.filter(complaint =>
          !hiddenComplaintIds.has(String(complaint.id || '').trim())
        ));

        const [projRes, inspectorRes, empRes, ccRes, invRes, examRes] = await Promise.all(requests.slice(1));

        if (projRes && projRes.success !== false) {
          const projectsData = Array.isArray(projRes.data) ? projRes.data : [];
          const formattedProjects = projectsData.map(item => {
            try {
              return typeof formatProjectFromSheet === 'function' ? formatProjectFromSheet(item) : item;
            } catch (error) {
              return null;
            }
          }).filter(Boolean);
          NVC.State.set('projects', formattedProjects);
        }

        if (inspectorRes && inspectorRes.success !== false) {
          const inspectorData = Array.isArray(inspectorRes.data) ? inspectorRes.data : [];
          const formattedInspectors = inspectorData.map(item => {
            try {
              return typeof formatTechnicalInspectorFromSheet === 'function' ? formatTechnicalInspectorFromSheet(item) : item;
            } catch (error) {
              return null;
            }
          }).filter(Boolean);
          NVC.State.set('technicalInspectors', formattedInspectors);
        }

        if (empRes && empRes.success !== false) {
          const empData = Array.isArray(empRes.data) ? empRes.data : [];
          const formatted = empData.map(item => {
            try {
              return typeof formatEmployeeMonitoringFromSheet === 'function' ? formatEmployeeMonitoringFromSheet(item) : item;
            } catch (error) {
              return null;
            }
          }).filter(Boolean);
          if (NVC.State && typeof NVC.State.set === 'function') NVC.State.set('employeeMonitoring', formatted);
        }

        if (ccRes && ccRes.success !== false) {
          const ccData = Array.isArray(ccRes.data) ? ccRes.data : [];
          const formatted = ccData.map(item => {
            try {
              return typeof formatCitizenCharterFromSheet === 'function' ? formatCitizenCharterFromSheet(item) : item;
            } catch (error) {
              return null;
            }
          }).filter(Boolean);
          if (NVC.State && typeof NVC.State.set === 'function') NVC.State.set('citizenCharters', formatted);
        }

        if (invRes && invRes.success !== false) {
          const invData = Array.isArray(invRes.data) ? invRes.data : [];
          const formatted = invData.map(item => {
            try {
              return typeof formatInvestigationFromSheet === 'function' ? formatInvestigationFromSheet(item) : item;
            } catch (error) {
              return null;
            }
          }).filter(Boolean);
          if (NVC.State && typeof NVC.State.set === 'function') NVC.State.set('investigations', formatted);
        }

        if (examRes && examRes.success !== false) {
          const examData = Array.isArray(examRes.data) ? examRes.data : [];
          const formatted = examData.map(item => {
            try {
              return typeof formatTechnicalExaminerFromSheet === 'function' ? formatTechnicalExaminerFromSheet(item) : item;
            } catch (error) {
              return null;
            }
          }).filter(Boolean);
          if (NVC.State && typeof NVC.State.set === 'function') NVC.State.set('technicalExaminers', formatted);
        }

        window._lastLoadResult = true;
        return true;
      } catch (e) { console.error('Sheets load failed', e); window._lastLoadResult = false; return false; }
    })();
    let trackedPromise;
    trackedPromise = loadPromise.finally(function () {
      if (window._loadDataPromise === trackedPromise) {
        window._isLoadingData = false;
        window._loadDataPromise = null;
      }
    });
    window._loadDataPromise = trackedPromise;
    return trackedPromise;
  };

  // Save a complaint (migrated from script.js)
  NVC.Api.saveComplaintToGoogleSheets = async function (complaintData) {
    const stateObj = window.state || (NVC.State && NVC.State.state) || {};
    if (!cfg || !cfg.ENABLED || stateObj.useLocalData || complaintData?.useLocal) {
      const newComplaint = {
        id: complaintData.id || (typeof generateComplaintId === 'function' ? generateComplaintId() : `local_${Date.now()}`),
        date: complaintData.date || (typeof getCurrentNepaliDate === 'function' ? getCurrentNepaliDate() : ''),
        complainant: complaintData.complainant || '',
        accused: complaintData.accused || '',
        description: complaintData.description || '',
        shakha: complaintData.shakha || stateObj.currentUser?.shakha || '',
        mahashakha: complaintData.mahashakha || '',
        status: complaintData.status || 'pending',
        proposedDecision: complaintData.proposedDecision || '',
        decision: complaintData.decision || '',
        finalDecision: (typeof normalizeFinalDecisionType === 'function') ? normalizeFinalDecisionType(complaintData.finalDecision || '') : (complaintData.finalDecision || ''),
        remarks: complaintData.remarks || '',
        source: complaintData.source || 'internal',
        createdBy: stateObj.currentUser?.name || '',
        createdAt: new Date().toISOString()
      };
      try {
        if (NVC.State && typeof NVC.State.push === 'function') NVC.State.push('complaints', newComplaint);
        else {
          stateObj.complaints = stateObj.complaints || [];
          stateObj.complaints.unshift(newComplaint);
        }
      } catch (e) { }
      return { success: true, message: 'Complaint saved locally', id: newComplaint.id };
    }

    try {
      const payload = {
        id: complaintData.id, date: complaintData.date,
        complainant: complaintData.complainant, accused: complaintData.accused,
        description: complaintData.description,
        shakha: complaintData.shakha || stateObj.currentUser?.shakha,
        mahashakha: complaintData.mahashakha,
        status: complaintData.status || 'pending',
        proposedDecision: complaintData.proposedDecision,
        finalDecision: (typeof normalizeFinalDecisionType === 'function') ? normalizeFinalDecisionType(complaintData.finalDecision || '') : (complaintData.finalDecision || ''),
        remarks: complaintData.remarks,
        source: complaintData.source || 'internal',
        createdBy: stateObj.currentUser?.name
      };
      const result = await NVC.Api.postToGoogleSheets('saveComplaint', payload);

      if (result && result.success) {
        const newComplaint = {
          id: result.id || complaintData.id, date: complaintData.date,
          complainant: complaintData.complainant, accused: complaintData.accused,
          description: complaintData.description,
          shakha: complaintData.shakha || stateObj.currentUser?.shakha,
          mahashakha: complaintData.mahashakha,
          status: complaintData.status || 'pending',
          proposedDecision: complaintData.proposedDecision,
          decision: complaintData.decision,
          finalDecision: (typeof normalizeFinalDecisionType === 'function') ? normalizeFinalDecisionType(complaintData.finalDecision || '') : (complaintData.finalDecision || ''),
          remarks: complaintData.remarks,
          source: complaintData.source || 'internal'
        };
        try {
          if (NVC.State && typeof NVC.State.push === 'function') NVC.State.push('complaints', newComplaint);
          else {
            stateObj.complaints = stateObj.complaints || [];
            stateObj.complaints.unshift(newComplaint);
          }
        } catch (e) { }
        return result;
      }

      if (!result || result.success !== true) {
        console.warn('Google Sheets complaint save failed, falling back to local storage', result);
        return NVC.Api.saveComplaintToGoogleSheets({ ...complaintData, useLocal: true });
      }

      return result;
    } catch (error) {
      console.error('Error saving complaint:', error);
      return NVC.Api.saveComplaintToGoogleSheets({ ...complaintData, useLocal: true });
    }
  };

  NVC.Api.updateComplaintInGoogleSheets = async function (complaintId, updateData) {
    const stateObj = window.state || (NVC.State && NVC.State.state) || {};
    if (!cfg || !cfg.ENABLED || stateObj.useLocalData) {
      const index = (stateObj.complaints || []).findIndex(c => c.id === complaintId);
      if (index !== -1) {
        try {
          if (NVC.State && typeof NVC.State.set === 'function') {
            const arr = stateObj.complaints.slice(); arr[index] = { ...arr[index], ...updateData }; NVC.State.set('complaints', arr);
          } else {
            stateObj.complaints[index] = { ...stateObj.complaints[index], ...updateData };
          }
        } catch (e) { }
        return { success: true, message: 'Complaint updated locally' };
      }
      return { success: false, message: 'Complaint not found' };
    }

    try {
      const payload = {
        id: complaintId, status: updateData.status,
        finalDecision: (typeof normalizeFinalDecisionType === 'function') ? normalizeFinalDecisionType(updateData.finalDecision || '') : (updateData.finalDecision || ''),
        remarks: updateData.remarks,
        updatedBy: stateObj.currentUser?.name
      };
      const result = await NVC.Api.postToGoogleSheets('updateComplaint', payload);
      if (result && result.success) {
        const index = (stateObj.complaints || []).findIndex(c => c.id === complaintId);
        if (index !== -1) {
          try {
            if (NVC.State && typeof NVC.State.set === 'function') {
              const arr = stateObj.complaints.slice(); arr[index] = { ...arr[index], ...updateData }; NVC.State.set('complaints', arr);
            } else {
              stateObj.complaints[index] = { ...stateObj.complaints[index], ...updateData };
            }
          } catch (e) { }
        }
      }
      return result;
    } catch (error) {
      console.error('updateComplaintInGoogleSheets failed', error);
      return { success: false, message: String(error) };
    }
  };

  // Notice Management Functions
  NVC.Api.saveNoticeToGoogleSheets = async function (noticeData) {
    const stateObj = window.state || (NVC.State && NVC.State.state) || {};
    if (!cfg || !cfg.ENABLED || stateObj.useLocalData || noticeData?.useLocal) {
      const newNotice = {
        id: noticeData.id || `notice_${Date.now()}`,
        title: noticeData.title || '',
        description: noticeData.description || '',
        status: noticeData.status || 'active',
        publishDate: noticeData.publishDate || new Date().toISOString().split('T')[0],
        uploadedBy: stateObj.currentUser?.name || 'admin_planning',
        createdAt: new Date().toISOString()
      };

      try {
        if (NVC.State && typeof NVC.State.push === 'function') {
          NVC.State.push('notices', newNotice);
        } else {
          stateObj.notices = stateObj.notices || [];
          stateObj.notices.unshift(newNotice);
        }
      } catch (e) { }
      return { success: true, message: 'Notice saved locally', id: newNotice.id };
    }

    try {
      const payload = {
        id: noticeData.id,
        title: noticeData.title,
        description: noticeData.description,
        status: noticeData.status || 'active',
        publishDate: noticeData.publishDate,
        uploadedBy: stateObj.currentUser?.name
      };

      const result = await NVC.Api.postToGoogleSheets('saveNotice', payload);

      if (result && result.success) {
        const newNotice = {
          id: result.id || noticeData.id,
          title: noticeData.title,
          description: noticeData.description,
          status: noticeData.status || 'active',
          publishDate: noticeData.publishDate,
          uploadedBy: stateObj.currentUser?.name
        };

        try {
          if (NVC.State && typeof NVC.State.push === 'function') {
            NVC.State.push('notices', newNotice);
          } else {
            stateObj.notices = stateObj.notices || [];
            stateObj.notices.unshift(newNotice);
          }
        } catch (e) { }
        return result;
      }

      if (!result || result.success !== true) {
        console.error('Google Sheets notice save failed:', result);
        return result || { success: false, message: 'Google Sheets notice save failed' };
      }

      return result;
    } catch (error) {
      console.error('Error saving notice:', error);
      return { success: false, message: String(error) };
    }
  };

  NVC.Api.getNoticesFromGoogleSheets = async function () {
    if (!cfg || !cfg.ENABLED) {
      const stateObj = window.state || (NVC.State && NVC.State.state) || {};
      return { success: true, data: stateObj.notices || [] };
    }

    try {
      const response = await NVC.Api.getFromGoogleSheets('getNotices');
      if (response && response.success && response.data) {
        const stateObj = window.state || (NVC.State && NVC.State.state) || {};
        stateObj.notices = response.data;
        return response;
      }
      return { success: false, data: [], message: 'No notices found' };
    } catch (error) {
      console.error('Error loading notices:', error);
      return { success: false, data: [], message: String(error) };
    }
  };

  NVC.Api.getActiveNoticesFromGoogleSheets = async function () {
    if (!cfg || !cfg.ENABLED) {
      const stateObj = window.state || (NVC.State && NVC.State.state) || {};
      const activeNotices = (stateObj.notices || []).filter(n => n.status === 'active');
      return { success: true, data: activeNotices };
    }

    try {
      const response = await NVC.Api.getFromGoogleSheets('getActiveNotices');
      if (response && response.success && response.data) {
        return response;
      }
      return { success: false, data: [], message: 'No active notices found' };
    } catch (error) {
      console.error('Error loading active notices:', error);
      return { success: false, data: [], message: String(error) };
    }
  };

  NVC.Api.updateNoticeInGoogleSheets = async function (noticeId, updateData) {
    const stateObj = window.state || (NVC.State && NVC.State.state) || {};
    if (!cfg || !cfg.ENABLED || stateObj.useLocalData) {
      const index = (stateObj.notices || []).findIndex(n => n.id === noticeId);
      if (index !== -1) {
        try {
          if (NVC.State && typeof NVC.State.set === 'function') {
            const arr = stateObj.notices.slice(); arr[index] = { ...arr[index], ...updateData }; NVC.State.set('notices', arr);
          } else {
            stateObj.notices[index] = { ...stateObj.notices[index], ...updateData };
          }
        } catch (e) { }
        return { success: true, message: 'Notice updated locally' };
      }
      return { success: false, message: 'Notice not found' };
    }

    try {
      const payload = {
        id: noticeId,
        title: updateData.title,
        description: updateData.description,
        status: updateData.status,
        publishDate: updateData.publishDate,
        uploadedBy: updateData.uploadedBy || stateObj.currentUser?.name
      };

      const result = await NVC.Api.postToGoogleSheets('updateNotice', payload);
      if (result && result.success) {
        const index = (stateObj.notices || []).findIndex(n => n.id === noticeId);
        if (index !== -1) {
          try {
            if (NVC.State && typeof NVC.State.set === 'function') {
              const arr = stateObj.notices.slice(); arr[index] = { ...arr[index], ...updateData }; NVC.State.set('notices', arr);
            } else {
              stateObj.notices[index] = { ...stateObj.notices[index], ...updateData };
            }
          } catch (e) { }
        }
      }
      return result;
    } catch (error) {
      console.error('updateNoticeInGoogleSheets failed', error);
      return { success: false, message: String(error) };
    }
  };

  NVC.Api.deleteNoticeFromGoogleSheets = async function (noticeId) {
    const stateObj = window.state || (NVC.State && NVC.State.state) || {};
    if (!cfg || !cfg.ENABLED || stateObj.useLocalData) {
      const index = (stateObj.notices || []).findIndex(n => n.id === noticeId);
      if (index !== -1) {
        try {
          if (NVC.State && typeof NVC.State.set === 'function') {
            const arr = stateObj.notices.slice(); arr.splice(index, 1); NVC.State.set('notices', arr);
          } else {
            stateObj.notices.splice(index, 1);
          }
        } catch (e) { }
        return { success: true, message: 'Notice deleted locally' };
      }
      return { success: false, message: 'Notice not found' };
    }

    try {
      const payload = {
        id: noticeId,
        deletedBy: stateObj.currentUser?.name
      };

      const result = await NVC.Api.postToGoogleSheets('deleteNotice', payload);
      if (result && result.success) {
        const index = (stateObj.notices || []).findIndex(n => n.id === noticeId);
        if (index !== -1) {
          try {
            if (NVC.State && typeof NVC.State.set === 'function') {
              const arr = stateObj.notices.slice(); arr.splice(index, 1); NVC.State.set('notices', arr);
            } else {
              stateObj.notices.splice(index, 1);
            }
          } catch (e) { }
        }
      }
      return result;
    } catch (error) {
      console.error('deleteNoticeFromGoogleSheets failed', error);
      return { success: false, message: String(error) };
    }
  };

  // ==================== LABORATORY TESTING API FUNCTIONS ====================

  // Save laboratory test data
  NVC.Api.saveLaboratoryTestToGoogleSheets = async function (testData) {
    const stateObj = window.state || (NVC.State && NVC.State.state) || {};
    if (!cfg || !cfg.ENABLED || stateObj.useLocalData || testData?.useLocal) {
      const newTest = {
        id: testData.id || `LAB_${Date.now()}`,
        sampleNumber: testData.sampleNumber || '',
        sampleReceivedDate: testData.sampleReceivedDate || '',
        testRequester: testData.testRequester || '',
        organizationName: testData.organizationName || '',
        ministry: testData.ministry || '',
        testMaterial: testData.testMaterial || '',
        testDate: testData.testDate || '',
        testMethod: testData.testMethod || '',
        testEquipment: testData.testEquipment || '',
        testResult: testData.testResult || '',
        remarks: testData.remarks || '',
        createdBy: stateObj.currentUser?.name || '',
        createdAt: new Date().toISOString()
      };

      try {
        if (NVC.State && typeof NVC.State.push === 'function') {
          NVC.State.push('laboratoryTests', newTest);
        } else {
          stateObj.laboratoryTests = stateObj.laboratoryTests || [];
          stateObj.laboratoryTests.unshift(newTest);
        }
      } catch (e) { }
      return { success: true, message: 'Laboratory test saved locally', id: newTest.id };
    }

    try {
      const payload = {
        id: testData.id,
        sampleNumber: testData.sampleNumber,
        sampleReceivedDate: testData.sampleReceivedDate,
        testRequester: testData.testRequester,
        organizationName: testData.organizationName,
        ministry: testData.ministry,
        testMaterial: testData.testMaterial,
        testDate: testData.testDate,
        testMethod: testData.testMethod,
        testEquipment: testData.testEquipment,
        testResult: testData.testResult,
        remarks: testData.remarks,
        createdBy: stateObj.currentUser?.name
      };

      const result = await NVC.Api.postToGoogleSheets('saveLaboratoryTest', payload);

      if (result && result.success) {
        const newTest = {
          id: result.id || testData.id,
          sampleNumber: testData.sampleNumber,
          sampleReceivedDate: testData.sampleReceivedDate,
          testRequester: testData.testRequester,
          organizationName: testData.organizationName,
          ministry: testData.ministry,
          testMaterial: testData.testMaterial,
          testDate: testData.testDate,
          testMethod: testData.testMethod,
          testEquipment: testData.testEquipment,
          testResult: testData.testResult,
          remarks: testData.remarks
        };

        try {
          if (NVC.State && typeof NVC.State.push === 'function') {
            NVC.State.push('laboratoryTests', newTest);
          } else {
            stateObj.laboratoryTests = stateObj.laboratoryTests || [];
            stateObj.laboratoryTests.unshift(newTest);
          }
        } catch (e) { }
        return result;
      }

      if (!result || result.success !== true) {
        console.warn('Google Sheets laboratory test save failed, falling back to local storage', result);
        return NVC.Api.saveLaboratoryTestToGoogleSheets({ ...testData, useLocal: true });
      }

      return result;
    } catch (error) {
      console.error('Error saving laboratory test:', error);
      return NVC.Api.saveLaboratoryTestToGoogleSheets({ ...testData, useLocal: true });
    }
  };

  // Get laboratory tests from Google Sheets
  NVC.Api.getLaboratoryTestsFromGoogleSheets = async function () {
    if (!cfg || !cfg.ENABLED) {
      const stateObj = window.state || (NVC.State && NVC.State.state) || {};
      return { success: true, data: stateObj.laboratoryTests || [] };
    }

    try {
      const response = await NVC.Api.getFromGoogleSheets('getLaboratoryTests');
      if (response && response.success && response.data) {
        const stateObj = window.state || (NVC.State && NVC.State.state) || {};
        stateObj.laboratoryTests = response.data;
        return response;
      }
      return { success: false, data: [], message: 'No laboratory tests found' };
    } catch (error) {
      console.error('Error loading laboratory tests:', error);
      return { success: false, data: [], message: String(error) };
    }
  };

  // Update laboratory test in Google Sheets
  NVC.Api.updateLaboratoryTestInGoogleSheets = async function (testId, updateData) {
    const stateObj = window.state || (NVC.State && NVC.State.state) || {};
    if (!cfg || !cfg.ENABLED || stateObj.useLocalData) {
      const index = (stateObj.laboratoryTests || []).findIndex(t => t.id === testId);
      if (index !== -1) {
        try {
          if (NVC.State && typeof NVC.State.set === 'function') {
            const arr = stateObj.laboratoryTests.slice();
            arr[index] = { ...arr[index], ...updateData };
            NVC.State.set('laboratoryTests', arr);
          } else {
            stateObj.laboratoryTests[index] = { ...stateObj.laboratoryTests[index], ...updateData };
          }
        } catch (e) { }
        return { success: true, message: 'Laboratory test updated locally' };
      }
      return { success: false, message: 'Laboratory test not found' };
    }

    try {
      const payload = {
        id: testId,
        sampleNumber: updateData.sampleNumber,
        sampleReceivedDate: updateData.sampleReceivedDate,
        testRequester: updateData.testRequester,
        organizationName: updateData.organizationName,
        ministry: updateData.ministry,
        testMaterial: updateData.testMaterial,
        testDate: updateData.testDate,
        testMethod: updateData.testMethod,
        testEquipment: updateData.testEquipment,
        testResult: updateData.testResult,
        remarks: updateData.remarks,
        updatedBy: stateObj.currentUser?.name
      };

      const result = await NVC.Api.postToGoogleSheets('updateLaboratoryTest', payload);
      if (result && result.success) {
        const index = (stateObj.laboratoryTests || []).findIndex(t => t.id === testId);
        if (index !== -1) {
          try {
            if (NVC.State && typeof NVC.State.set === 'function') {
              const arr = stateObj.laboratoryTests.slice();
              arr[index] = { ...arr[index], ...updateData };
              NVC.State.set('laboratoryTests', arr);
            } else {
              stateObj.laboratoryTests[index] = { ...stateObj.laboratoryTests[index], ...updateData };
            }
          } catch (e) { }
        }
      }
      return result;
    } catch (error) {
      console.error('updateLaboratoryTestInGoogleSheets failed', error);
      return { success: false, message: String(error) };
    }
  };

  // Delete laboratory test from Google Sheets
  NVC.Api.deleteLaboratoryTestFromGoogleSheets = async function (testId) {
    const stateObj = window.state || (NVC.State && NVC.State.state) || {};
    if (!cfg || !cfg.ENABLED || stateObj.useLocalData) {
      const index = (stateObj.laboratoryTests || []).findIndex(t => t.id === testId);
      if (index !== -1) {
        try {
          if (NVC.State && typeof NVC.State.set === 'function') {
            const arr = stateObj.laboratoryTests.slice();
            arr.splice(index, 1);
            NVC.State.set('laboratoryTests', arr);
          } else {
            stateObj.laboratoryTests.splice(index, 1);
          }
        } catch (e) { }
        return { success: true, message: 'Laboratory test deleted locally' };
      }
      return { success: false, message: 'Laboratory test not found' };
    }

    try {
      const payload = {
        id: testId,
        deletedBy: stateObj.currentUser?.name
      };

      const result = await NVC.Api.postToGoogleSheets('deleteLaboratoryTest', payload);
      if (result && result.success) {
        const index = (stateObj.laboratoryTests || []).findIndex(t => t.id === testId);
        if (index !== -1) {
          try {
            if (NVC.State && typeof NVC.State.set === 'function') {
              const arr = stateObj.laboratoryTests.slice();
              arr.splice(index, 1);
              NVC.State.set('laboratoryTests', arr);
            } else {
              stateObj.laboratoryTests.splice(index, 1);
            }
          } catch (e) { }
        }
      }
      return result;
    } catch (error) {
      console.error('deleteLaboratoryTestFromGoogleSheets failed', error);
      return { success: false, message: String(error) };
    }
  };

})();
