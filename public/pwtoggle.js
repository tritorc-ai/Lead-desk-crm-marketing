/* Adds a show / hide eye button to the password boxes on the sign-in and change-password screens. */
(function () {
  const EYE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.9 10.9 0 0 1 12 19c-7 0-11-7-11-7a19.8 19.8 0 0 1 5.06-5.94M9.9 4.24A10.9 10.9 0 0 1 12 5c7 0 11 7 11 7a19.9 19.9 0 0 1-3.17 4.19M14.12 14.12a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/></svg>';
  document.querySelectorAll('#lpw, #pwOld, #pwNew, #pwNew2').forEach(inp => {
    const wrap = document.createElement('span'); wrap.style.cssText = 'position:relative;display:block';
    inp.parentNode.insertBefore(wrap, inp); wrap.appendChild(inp); inp.style.paddingRight = '44px'; inp.style.boxSizing = 'border-box'; inp.style.width = '100%';
    const b = document.createElement('button'); b.type = 'button'; b.tabIndex = -1; b.title = 'Show password'; b.setAttribute('aria-label', 'Show password'); b.innerHTML = EYE;
    b.style.cssText = 'position:absolute;right:6px;top:50%;transform:translateY(-50%);background:none;border:0;padding:6px;margin:0;min-height:0;width:auto;color:#6b7280;cursor:pointer;display:flex;box-shadow:none';
    b.onclick = () => { const show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; b.innerHTML = show ? EYE_OFF : EYE; b.title = b.ariaLabel = show ? 'Hide password' : 'Show password'; inp.focus(); };
    wrap.appendChild(b);
  });
})();
