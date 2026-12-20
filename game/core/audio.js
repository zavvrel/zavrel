import { saved } from './storage.js';
let _audio = null, _muted = saved.get('muted', false);
function _unlockSound() {
  try { _audio ??= new AudioContext(); _audio.resume(); } catch {}
}
function sound(freq = 440, seconds = 0.1, type = 'square', slideTo = freq, volume = 0.15) {
  if (_muted || _audio?.state !== 'running') return;
  const t = _audio.currentTime, osc = _audio.createOscillator(), gain = _audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + seconds);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  osc.connect(gain).connect(_audio.destination);
  osc.start(t);
  osc.stop(t + seconds);
}
// Noise for knocks, thuds, explosions and mechanical clicks: lower `tone` sounds duller.
function noise(seconds = 0.15, volume = 0.2, tone = 2000) {
  if (_muted || _audio?.state !== 'running') return;
  const t = _audio.currentTime, buffer = _audio.createBuffer(1, Math.ceil(_audio.sampleRate * seconds), _audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = _audio.createBufferSource(), filter = _audio.createBiquadFilter(), gain = _audio.createGain();
  source.buffer = buffer;
  filter.type = 'lowpass';
  filter.frequency.value = tone;
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  source.connect(filter).connect(gain).connect(_audio.destination);
  source.start(t);
}


function toggleMute() { _muted = !_muted; saved.set('muted', _muted); }

export { sound, noise, _unlockSound, toggleMute };
