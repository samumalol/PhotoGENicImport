const contrastToggle = document.getElementById('contrast-toggle');
contrastToggle.onclick = () => {
  const enabled = document.body.classList.toggle('protected');
  contrastToggle.setAttribute('aria-pressed', String(enabled));
  contrastToggle.textContent = `Contrast protection: ${enabled ? 'On' : 'Off'}`;
};
// The same mock photograph is available in Last shot; no network or analysis call.
document.getElementById('photo').src = 'mock-portrait.png';
document.getElementById('photo').hidden = false;
document.getElementById('empty').hidden = true;
