/**
 * Hindi (hi-IN) & English (en-IN) Voice Alert Helper using Web Speech API.
 * Checks device voice availability and falls back gracefully with an on-screen warning.
 */

export const SAMPLE_CLOSURE_ALERTS = {
  hi: 'Aage underpass band hai. Doosra raasta dekhein.',
  en: 'The underpass ahead is closed. Review the alternate route.',
};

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

export function speakVoiceAlert(text, lang = 'en', muted = false) {
  if (muted || !text) return { spoken: false, reason: muted ? 'Voice alerts muted.' : 'Empty alert.' };
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { spoken: false, reason: 'Speech synthesis unavailable; showing text alert.' };
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'hi' ? 'hi-IN' : 'en-IN';
    const avail = checkVoiceAvailability(lang);
    if (avail.voice) utter.voice = avail.voice;
    utter.rate = 0.98;
    window.speechSynthesis.speak(utter);
    return { spoken: true, reason: avail.reason };
  } catch {
    return { spoken: false, reason: 'Unable to play voice alert on this device.' };
  }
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
