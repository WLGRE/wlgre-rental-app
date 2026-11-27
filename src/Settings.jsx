import React, { useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import AppHeader from './components/AppHeader.jsx'
import { Field, Input, Select } from './components/FormElements.jsx'
import { loadUnits, newUnitId, photoUrl, BED_COUNTS, BATH_COUNTS, LEVELS } from './units.js'
import { shrinkPhoto } from './inspection/photos.jsx'

// Staff page at apply.wlgre.com/?settings: add, edit and remove units, choose which show in the
// application's dropdown and on the Available Properties page (?available), and fill in their
// listing details and photos. Everything is saved at once through the update-units function, which
// checks the ADMIN_PASSWORD secret. Photos upload as soon as they're picked (through signed links
// from the same function) but only appear on the listing once the page is saved.
const MAX_PHOTOS = 30
const blankUnit = () => ({
  id: null, address: '', beds: 2, baths: 2, level: 'ground', available: true,
  rent: null, sqft: null, available_date: null, description: '', photos: [],
})
// Number inputs: blank means "don't show"
const wholeNumber = (value) => (value === '' ? null : Math.round(Number(value)))

export default function Settings() {
  document.title = 'Settings — WLGRE'
  const [units, setUnits] = useState(null)   // null while loading; new units have id: null until saved
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState(null) // { ok, message }
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [uploading, setUploading] = useState(null) // index of the unit whose photos are uploading

  useEffect(() => {
    loadUnits().then(setUnits, () => setStatus({ ok: false, message: 'Couldn’t load the units. Please refresh.' }))
  }, [])

  const change = (fn) => {
    setUnits(fn)
    setDirty(true)
    setStatus(null)
  }
  const setField = (i, key, value) => change((list) => list.map((u, j) => (j === i ? { ...u, [key]: value } : u)))
  const addUnit = () => change((list) => [...list, blankUnit()])
  const setPhotos = (i, fn) => setField(i, 'photos', fn(units[i].photos))

  const addPhotos = async (i, fileList) => {
    const files = [...fileList]
    if (files.length === 0) return
    if (!password) return setStatus({ ok: false, message: 'Enter the password (at the bottom) before adding photos.' })
    const room = MAX_PHOTOS - units[i].photos.length
    if (files.length > room) return setStatus({ ok: false, message: `A unit can have up to ${MAX_PHOTOS} photos.` })

    setUploading(i)
    setStatus(null)
    try {
      const blobs = await Promise.all(files.map(shrinkPhoto))
      const { data, error } = await supabase.functions.invoke('update-units', {
        body: { password, action: 'photo-uploads', count: blobs.length },
      })
      if (error) {
        const body = await error.context?.json?.().catch(() => null)
        throw new Error(body?.error || 'Could not upload the photos. Please try again.')
      }
      await Promise.all(data.uploads.map(({ path, token }, n) =>
        supabase.storage.from('unit-photos').uploadToSignedUrl(path, token, blobs[n], { contentType: 'image/jpeg' })
          .then(({ error: uploadErr }) => { if (uploadErr) throw uploadErr })
      ))
      // The unit list may have changed while uploading, so add by position against the latest state
      change((list) => list.map((u, j) => (j === i ? { ...u, photos: [...u.photos, ...data.uploads.map((x) => x.path)] } : u)))
      setStatus({ ok: true, message: 'Photos added. Save to show them on the listing.' })
    } catch (err) {
      setStatus({ ok: false, message: err.message || 'Could not upload the photos. Please try again.' })
    }
    setUploading(null)
  }

  const removeUnit = (i) => {
    if (uploading !== null) return // photos land by position, so keep the list steady until they finish
    const u = units[i]
    if (u.id && !window.confirm(`Remove ${u.address}? It will disappear from the application and the inspection invite page.`)) return
    change((list) => list.filter((_, j) => j !== i))
  }

  const save = async () => {
    const addresses = units.map((u) => u.address.trim().toLowerCase())
    if (addresses.some((a) => !a)) return setStatus({ ok: false, message: 'Every unit needs an address.' })
    if (new Set(addresses).size !== addresses.length) return setStatus({ ok: false, message: 'Two units have the same address.' })
    if (units.length === 0) return setStatus({ ok: false, message: 'Keep at least one unit.' })
    const badNumber = units.find((u) => [u.rent, u.sqft].some((n) => n !== null && !(n >= 1 && n <= 100000)))
    if (badNumber) return setStatus({ ok: false, message: `Check the rent and square feet for ${badNumber.address}.` })

    // New units get a readable id from their address, used in inspection links
    const taken = units.filter((u) => u.id).map((u) => u.id)
    const withIds = units.map((u) => {
      if (u.id) return u
      const id = newUnitId(u.address, taken)
      taken.push(id)
      return { ...u, id }
    })

    setSaving(true)
    setStatus(null)
    const { error } = await supabase.functions.invoke('update-units', { body: { password, units: withIds } })
    if (error) {
      const body = await error.context?.json?.().catch(() => null)
      setStatus({ ok: false, message: body?.error || 'Could not save. Please try again.' })
    } else {
      setUnits(withIds)
      setDirty(false)
      setStatus({ ok: true, message: 'Saved. The application, Available Properties and inspection pages now use this list.' })
    }
    setSaving(false)
  }

  return (
    <div className="app-shell">
      <AppHeader title="Settings" steps={[]} step={0} done={[]} />
      <main className="form-card" style={{ marginTop: 24 }}>
        <div className="step-header">
          <h2 className="step-title">Units</h2>
          <p className="step-subtitle">
            Available units show in the application’s dropdown and on the{' '}
            <a href="?available" target="_blank" rel="noreferrer">Available Properties</a> page
          </p>
        </div>

        <div className="step-fields">
          {units === null ? (
            !status && <p className="step-subtitle">Loading…</p>
          ) : (
            <>
              {units.map((u, i) => (
                <div key={u.id ?? `new-${i}`} className="member-card">
                  <div className="member-card-header">
                    <span>{u.address.trim() || 'New unit'}</span>
                    <button type="button" className="remove-btn" onClick={() => removeUnit(i)}>Remove</button>
                  </div>
                  <Field label="Address" required>
                    <Input value={u.address} onChange={(e) => setField(i, 'address', e.target.value)} placeholder="839 Willow Pointe Dr" />
                  </Field>
                  <div className="field-row">
                    <Field label="Bedrooms">
                      <Select value={u.beds} onChange={(e) => setField(i, 'beds', Number(e.target.value))}>
                        {BED_COUNTS.map((n) => <option key={n} value={n}>{n}</option>)}
                      </Select>
                    </Field>
                    <Field label="Bathrooms">
                      <Select value={u.baths} onChange={(e) => setField(i, 'baths', Number(e.target.value))}>
                        {BATH_COUNTS.map((n) => <option key={n} value={n}>{n}</option>)}
                      </Select>
                    </Field>
                  </div>
                  <Field label="Level">
                    <Select value={u.level} onChange={(e) => setField(i, 'level', e.target.value)}>
                      {LEVELS.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
                    </Select>
                  </Field>
                  <label className="checkbox-row">
                    <input type="checkbox" checked={u.available} onChange={(e) => setField(i, 'available', e.target.checked)} />
                    Available: show in the application’s dropdown and on the Available Properties page
                  </label>

                  <div className="field-row">
                    <Field label="Monthly rent ($)">
                      <Input type="number" inputMode="numeric" min="1" step="1" value={u.rent ?? ''} onChange={(e) => setField(i, 'rent', wholeNumber(e.target.value))} placeholder="Leave blank to hide" />
                    </Field>
                    <Field label="Square feet">
                      <Input type="number" inputMode="numeric" min="1" step="1" value={u.sqft ?? ''} onChange={(e) => setField(i, 'sqft', wholeNumber(e.target.value))} placeholder="Leave blank to hide" />
                    </Field>
                  </div>
                  <Field label="Available from">
                    <Input type="date" value={u.available_date ?? ''} onChange={(e) => setField(i, 'available_date', e.target.value || null)} />
                  </Field>
                  <p className="field-hint">Leave blank (or a past date) to show “Available now”.</p>
                  <Field label="Description">
                    <textarea className="form-input form-textarea" rows={5} maxLength={5000} value={u.description} onChange={(e) => setField(i, 'description', e.target.value)} placeholder="Updated kitchen, washer/dryer hookups, covered parking…" />
                  </Field>

                  <Field label={`Photos (${u.photos.length})`}>
                    {u.photos.length > 0 && (
                      <div className="settings-photos">
                        {u.photos.map((p, n) => (
                          <div key={p} className="settings-photo">
                            <img src={photoUrl(p)} alt="" loading="lazy" />
                            {n === 0
                              ? <span className="settings-photo-cover">Cover</span>
                              : <button type="button" className="settings-photo-cover make" onClick={() => setPhotos(i, (ps) => [p, ...ps.filter((x) => x !== p)])}>Make cover</button>}
                            <button type="button" className="photo-remove" onClick={() => setPhotos(i, (ps) => ps.filter((x) => x !== p))} aria-label="Remove photo">×</button>
                          </div>
                        ))}
                      </div>
                    )}
                    <label className={`add-btn settings-photo-add ${uploading !== null ? 'disabled' : ''}`}>
                      {uploading === i ? 'Uploading…' : '+ Add photos'}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        hidden
                        disabled={uploading !== null}
                        onChange={(e) => { addPhotos(i, e.target.files); e.target.value = '' }}
                      />
                    </label>
                  </Field>
                </div>
              ))}
              <button type="button" className="add-btn" onClick={addUnit}>+ Add unit</button>
            </>
          )}

          <div className="section-divider"><span>Save changes</span></div>
          <Field label="Password" required>
            <Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </Field>

          {status && <div className={status.ok ? 'step-note' : 'error-msg'}>{status.message}</div>}

          <div className="form-actions" style={{ marginTop: 8 }}>
            <button className="btn-primary" onClick={save} disabled={saving || uploading !== null || units === null || !password || !dirty}>
              {saving ? 'Saving…' : dirty ? 'Save' : 'No changes'}
            </button>
          </div>
        </div>
      </main>
    </div>
  )
}
