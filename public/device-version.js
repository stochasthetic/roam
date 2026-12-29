// Load with defer and build-time data-app and data-version attributes.
;(() => {
  const { app, version } = document.currentScript.dataset
  if (!/^[a-z0-9-]+$/.test(app) || !/^\d+(\.\d+){0,3}$/.test(version)) return
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone
  if (standalone) {
    try {
      document.cookie = 'origin_v_' + app + '_' + (location.port || '443') + '=' + version +
        '; Path=/; Max-Age=31536000; Secure; SameSite=Strict'
    } catch { /* Reporting is optional. */ }
  }
  const url = new URL(location.href)
  const target = url.searchParams.get('origin-update')
  if (!target || !('serviceWorker' in navigator)) return
  url.searchParams.delete('origin-update')
  history.replaceState(history.state, '', url)
  const note = document.createElement('div')
  note.setAttribute('role', 'status')
  note.style.cssText = 'position:fixed;bottom:6%;left:5%;right:5%;margin:auto;max-width:380px;padding:14px;background:#172535;color:white;border-radius:14px;text-align:center;z-index:2147483647;font:15px system-ui'
  document.body.append(note)
  function show(text) {
    note.textContent = text
    setTimeout(() => note.remove(), 6500)
  }
  if (target === version) {
    show('Version ' + version + ' loaded.' + (standalone ? '' : ' Reopen from the home screen to confirm.'))
    return
  }
  note.textContent = 'Checking for updates…'
  async function apply() {
    const reg = await navigator.serviceWorker.getRegistration()
    if (!reg) throw Error()
    await reg.update()
    const worker = reg.installing || reg.waiting
    if (worker) {
      worker.postMessage({ type: 'SKIP_WAITING' })
      for (let i = 0; i < 150 && worker.state !== 'activated'; i++)
        await new Promise(resolve => setTimeout(resolve, 200))
      if (worker.state !== 'activated') throw Error()
    }
    location.reload()
  }
  apply().catch(() => show('Update unavailable. Check your connection and try again.'))
})()
