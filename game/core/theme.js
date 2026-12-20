const PALETTE = themed({
  mode: 'dark',
  background: '#1a1b26', foreground: '#a9b1d6', accent: '#7aa2f7', muted: '#414868',
  red: '#f7768e', green: '#9ece6a', yellow: '#e0af68', blue: '#7aa2f7', magenta: '#ad8ee6', cyan: '#449dab', orange: '#eb927b',
});
function launchParam(name) {
  return new URLSearchParams(location.hash.slice(1)).get(name);
}

function themed(fallback) {
  let current = {};
  try { current = JSON.parse(launchParam('palette') ?? '{}'); } catch {}
  const palette = { ...fallback };
  for (const key of Object.keys(fallback)) {
    const value = current[key];
    if (key === 'mode' ? value === 'light' || value === 'dark' : /^#[0-9a-f]{6}$/i.test(value ?? '')) palette[key] = value;
  }
  return palette;
}

for (const [key, value] of Object.entries(PALETTE)) document.documentElement.style.setProperty(`--${key}`, value);

export { PALETTE, launchParam };
