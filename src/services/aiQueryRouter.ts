export type AiQueryIntent =
  | 'LEGAL_QUERY'
  | 'COMPLAINT_QUERY'
  | 'COMPLAINT_LEGAL_ANALYSIS'
  | 'OFFICE_MONITORING_QUERY'
  | 'SURVEY_QUERY'
  | 'TIME_DRESS_QUERY'
  | 'GENERAL_QUERY';

export interface AiQueryRoute {
  intent: AiQueryIntent;
  useLegalSources: boolean;
  useComplaintContext: boolean;
  useHistory: boolean;
}

export function classifyAiQueryIntent(message: string): AiQueryIntent {
  const query = message.trim().toLowerCase();
  if (!query) return 'GENERAL_QUERY';

  const legalMarkers =
    /ऐन|नियमावली|निर्देशिका|कार्यविधि|दफा|नियम|उपदफा|उपनियम|कानूनी|कानुन|अधिकार|जिम्मेवारी|कानूनी व्यवस्था/.test(
      query
    );
  const complaintMarkers =
    /उजुरी|फर्छ्यौट|काम बाँकी|काम बाकी|चालु|अधिकृत कार्यभार|शाखागत|जिल्लागत|उजुरीको संख्या|उजुरी तथ्याङ्क/.test(
      query
    );

  if (legalMarkers && complaintMarkers && /उजुरी.*(विश्लेषण|व्याख्या|कानूनी|दफा|नियम)|विश्लेषण.*उजुरी/.test(query)) {
    return 'COMPLAINT_LEGAL_ANALYSIS';
  }
  if (legalMarkers) return 'LEGAL_QUERY';
  if (/सेवाग्राही सर्वेक्षण|सर्वेक्षण|सन्तुष्टि|असन्तुष्टि/.test(query)) {
    return 'SURVEY_QUERY';
  }
  if (/समय.?पोशाक|पोशाक अनुगमन|समय अनुगमन/.test(query)) {
    return 'TIME_DRESS_QUERY';
  }
  if (/कार्यालय अनुगमन|नागरिक बडापत्र|अनुगमनका सूचक|अनुगमन रिपोर्ट/.test(query)) {
    return 'OFFICE_MONITORING_QUERY';
  }
  if (complaintMarkers) return 'COMPLAINT_QUERY';
  return 'GENERAL_QUERY';
}

export function routeAiQuery(message: string): AiQueryRoute {
  const intent = classifyAiQueryIntent(message);
  if (intent === 'LEGAL_QUERY') {
    return {
      intent,
      useLegalSources: true,
      useComplaintContext: false,
      useHistory: false,
    };
  }
  if (intent === 'COMPLAINT_LEGAL_ANALYSIS') {
    return {
      intent,
      useLegalSources: true,
      useComplaintContext: false,
      useHistory: false,
    };
  }
  if (intent === 'COMPLAINT_QUERY') {
    return {
      intent,
      useLegalSources: false,
      useComplaintContext: true,
      useHistory: true,
    };
  }
  return {
    intent,
    useLegalSources: false,
    useComplaintContext: false,
    useHistory: false,
  };
}
