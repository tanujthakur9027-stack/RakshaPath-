/**
 * Hindi (hi-IN) & English (en-IN) Voice Alert Helper using Web Speech API.
 * Supports event templates, deduplication, repeat instruction, and text fallback.
 */

export const SAMPLE_CLOSURE_ALERTS = {
  hi: 'Aage underpass band hai. Doosra raasta dekhein.',
  en: 'The underpass ahead is closed. Review the alternate route.',
};

export const VOICE_ALERT_TEMPLATES = {
  upcoming_waterlogging: {
    hi: 'Aage sadak par paani bhara hai. Savdhani se chalein.',
    en: 'Waterlogging reported ahead. Drive carefully or take an alternate route.',
  },
  road_closure_ahead: {
    hi: 'Aage sadak band hai. Doosra surakshit raasta chunein.',
    en: 'Road closure ahead. Please switch to an alternate safe route.',
  },
  alternative_route_available: {
    hi: 'Ek surakshit vaikalpik raasta uplabdh hai.',
    en: 'A safer alternative route is available.',
  },
  approaching_hazard: {
    hi: 'Savdhan, aage khatra darj kiya gaya hai.',
    en: 'Caution, you are approaching a reported road hazard.',
  },
  route_changed: {
    hi: 'Aapka raasta suraksha ke liye badal diya gaya hai.',
    en: 'Your route has been updated for safety.',
  },
  destination_reached: {
    hi: 'Aap apni manzil par surakshit pahunch gaye hain.',
    en: 'You have reached your destination safely.',
  },
  gps_signal_lost: {
    hi: 'GPS signal kamzor hai. Sadak ke chinho par dhyan dein.',
    en: 'GPS signal lost. Please follow road signs until signal returns.',
  },
};

let lastSpokenKey = '';
let lastSpokenAt = 0;
let lastSpokenText = '';
let lastSpokenLang = 'en';

export function checkVoiceAvailability(lang = 'en') {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { available: false, reason: 'Speech synthesis is not supported on this browser.' };
  }
  const voices = window.speechSynthesis.getVoices() || [];
  const targetPrefix = lang === 'hi' ? 'hi' : 'en';
  const matched = voices.find((v) => v.lang?.toLowerCase().startsWith(targetPrefix));
  if (voices.length > 0 && !matched) {
    return {
      available: false,
      reason: `No ${lang === 'hi' ? 'hi-IN' : 'en-IN'} voice installed on this device. Using on-screen text alerts.`,
    };
  }
  return { available: true, voice: matched || null, reason: '' };
}

export function speakVoiceAlert(text, lang = 'en', muted = false, { force = false } = {}) {
  if (muted || !text) return { spoken: false, reason: muted ? 'Voice alerts muted.' : 'Empty alert.', text };
  const dedupeKey = `${lang}:${text}`;
  const now = Date.now();
  if (!force && dedupeKey === lastSpokenKey && now - lastSpokenAt < 15000) {
    return { spoken: false, reason: 'Deduplicated recent alert.', text };
  }
  lastSpokenKey = dedupeKey;
  lastSpokenAt = now;
  lastSpokenText = text;
  lastSpokenLang = lang;

  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { spoken: false, reason: 'Speech synthesis unavailable; showing text alert.', text };
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    const avail = checkVoiceAvailability(lang);
    if (avail.voice) utter.voice = avail.voice;
    utter.rate = 0.98;
    window.speechSynthesis.speak(utter);
    return { spoken: true, reason: avail.reason, text };
  } catch {
    return { spoken: false, reason: 'Unable to play voice alert on this device.', text };
  }
}

export function speakVoiceEvent(eventType, lang = 'en', muted = false) {
  const tpl = VOICE_ALERT_TEMPLATES[eventType];
  if (!tpl) return { spoken: false, reason: 'Unknown alert template.' };
  const text = lang === 'hi' ? tpl.hi : tpl.en;
  return speakVoiceAlert(text, lang, muted);
}

export function repeatLastVoiceAlert(muted = false) {
  if (!lastSpokenText) return { spoken: false, reason: 'No previous voice instruction.' };
  return speakVoiceAlert(lastSpokenText, lastSpokenLang, muted, { force: true });
}

export function stopVoiceAlert() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
