export const COMPLAINT_CATEGORIES = [
  'भ्रष्टाचार',
  'सार्वजनिक खरिद',
  'पूर्वाधार निर्माण',
  'सेवा प्रवाह',
  'कर्मचारी आचरण',
  'अन्य',
] as const;

export function classifyComplaintCategory(description: string): string {
  const lower = (description || '').toLowerCase();
  if (/(भ्रष्टाचार|घुस|रिसवत|हानी नोक्सानी|अनियमित|bribe|corrupt)/.test(lower)) {
    return 'भ्रष्टाचार';
  }
  if (/(खरिद|ठेक्का|बोलपत्र|टेण्डर|tender|procure|contract)/.test(lower)) {
    return 'सार्वजनिक खरिद';
  }
  if (/(सडक|पुल|भवन|निर्माण|आयोजना|road|bridge|building)/.test(lower)) {
    return 'पूर्वाधार निर्माण';
  }
  if (/(सेवा|अस्पताल|विद्यालय|बडापत्र|ढिलासुस्ती|स्वास्थ्य|शिक्षा)/.test(lower)) {
    return 'सेवा प्रवाह';
  }
  if (/(कर्मचारी|पोशाक|समय|आचरण|गैरहाजिर|अनुपस्थित)/.test(lower)) {
    return 'कर्मचारी आचरण';
  }
  return 'अन्य';
}
