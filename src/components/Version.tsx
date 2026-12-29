import { useState } from 'react'
import { BUILT, installed, look, useReady } from '../update'

export function Version() {
  const [say, setSay] = useState('')
  const when = BUILT.toLocaleString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  const check = async () => {
    setSay('Checking…')
    const r = await look()
    setSay(r === 'latest' ? 'You have the latest version.' : r === 'now' ? 'A new version is downloading. The app says when it is ready.' : 'Could not check. Are you online?')
  }
  return (
    <div className="version">
      <p>Version from {when}.{say && <span aria-live="polite"> {say}</span>}</p>
      {installed && <button className="btn quiet" onClick={check}>Check for updates</button>}
    </div>
  )
}

/** Shown when a new version arrived while the app was in use. */
export function UpdateBar() {
  return useReady() ? <div className="update" role="status"><p>A new version is ready.</p><button className="btn" onClick={() => location.reload()}>Update</button></div> : null
}
