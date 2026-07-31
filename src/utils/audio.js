/* ──────────────────────────────────────────────────────
 *  Audio & Haptics Manager
 *  Synthesizes UI sounds & handles device vibration
 * ────────────────────────────────────────────────────── */

import { getState } from '../store/state.js';

let audioCtx = null;

/**
 * Initialize AudioContext on first user interaction
 */
function initAudio() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume();
  }
}

/**
 * Play a synthesized sound based on event type
 * @param {'add'|'start'|'finish'|'cancel'|'alert'} type
 */
export function playSound(type) {
  const state = getState();
  // Play sound only if enabled in settings
  if (state && state.soundEnabled === false) return;

  initAudio();
  if (!audioCtx) return;

  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  
  const now = audioCtx.currentTime;

  switch (type) {
    case 'add':
      // Two rising tones (plop-plop)
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.1);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.5, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
      osc.start(now);
      osc.stop(now + 0.2);
      vibrate(50);
      break;

    case 'start':
      // Smooth single warm tone
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(350, now);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.3, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
      osc.start(now);
      osc.stop(now + 0.3);
      vibrate(30);
      break;

    case 'finish':
      // Happy chord-like arpeggio
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now); // C5
      osc.frequency.setValueAtTime(659.25, now + 0.1); // E5
      osc.frequency.setValueAtTime(783.99, now + 0.2); // G5
      
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.4, now + 0.05);
      gain.gain.setValueAtTime(0.4, now + 0.2);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
      osc.start(now);
      osc.stop(now + 0.4);
      vibrate([30, 50, 30]);
      break;

    case 'cancel':
      // Short declining tone
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(100, now + 0.15);
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
      osc.start(now);
      osc.stop(now + 0.15);
      vibrate([50, 50, 50]);
      break;

    case 'alert':
      // Sharp double beep
      osc.type = 'square';
      osc.frequency.setValueAtTime(600, now);
      
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
      
      gain.gain.setValueAtTime(0, now + 0.15);
      gain.gain.linearRampToValueAtTime(0.2, now + 0.17);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
      
      osc.start(now);
      osc.stop(now + 0.25);
      vibrate(100);
      break;
  }
}

/**
 * Vibrate the device if supported
 * @param {number|number[]} pattern - duration in ms or array of [vibrate, pause, vibrate]
 */
function vibrate(pattern) {
  const state = getState();
  // Use same toggle for sound and vibration
  if (state && state.soundEnabled === false) return;
  
  if (navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch(e) {
      // Ignore vibration errors
    }
  }
}
