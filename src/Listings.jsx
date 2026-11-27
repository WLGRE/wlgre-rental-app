import React, { useEffect, useState } from 'react'
import AppHeader from './components/AppHeader.jsx'
import AppFooter from './components/AppFooter.jsx'
import { loadUnits, photoUrl, formatRent, availabilityLabel } from './units.js'

// Public page at apply.wlgre.com/?available: the units marked available on the settings page, each
// linking to its own page (?available=<unit id>) with photos, details and an Apply button that
// opens the application with that unit already chosen (/?unit=<unit id>).
export default function Listings() {
  const [units, setUnits] = useState(null) // null while loading
  const [loadError, setLoadError] = useState(false)
  const unitId = new URLSearchParams(window.location.search).get('available')

  useEffect(() => {
    loadUnits({ availableOnly: true }).then(setUnits, () => setLoadError(true))
  }, [])

  const unit = unitId ? units?.find((u) => u.id === unitId) : null
  useEffect(() => {
    document.title = unit ? `${unit.address} — WLGRE` : 'Available Properties — WLGRE'
  }, [unit])

  let body
  if (loadError) body = <p className="listing-empty">Couldn’t load the properties. Please refresh.</p>
  else if (units === null) body = <p className="listing-empty">Loading…</p>
  else if (unitId) body = unit ? <UnitDetail unit={unit} /> : <NotAvailable />
  else if (units.length === 0) body = <NoneAvailable />
  else body = <UnitGrid units={units} />

  return (
    <div className="app-shell">
      <AppHeader title="Available Properties" steps={[]} step={0} done={[]} />
      <main className="listings">{body}</main>
      <AppFooter />
    </div>
  )
}

const specs = (u) => [
  `${u.beds} bed`,
  `${u.baths} bath`,
  u.sqft && `${u.sqft.toLocaleString('en-US')} sq ft`,
].filter(Boolean).join(' · ')

function UnitGrid({ units }) {
  return (
    <>
      <div className="listings-intro">
        <h1 className="listings-title">Available Properties</h1>
        <p className="step-subtitle">
          {units.length === 1 ? '1 home' : `${units.length} homes`} ready for new residents
        </p>
      </div>
      <div className="listing-grid">
        {units.map((u) => (
          <a key={u.id} className="listing-card" href={`?available=${encodeURIComponent(u.id)}`}>
            <div className="listing-cover">
              {u.photos.length > 0
                ? <img src={photoUrl(u.photos[0])} alt="" loading="lazy" />
                : <span className="listing-cover-empty">Photos coming soon</span>}
              {u.photos.length > 1 && <span className="listing-photo-count">{u.photos.length} photos</span>}
            </div>
            <div className="listing-card-body">
              {u.rent && <div className="listing-rent">{formatRent(u.rent)}</div>}
              <div className="listing-address">{u.address}</div>
              <div className="listing-specs">{specs(u)}</div>
              <div className="listing-available">{availabilityLabel(u.available_date)}</div>
              <span className="listing-link">View photos &amp; details →</span>
            </div>
          </a>
        ))}
      </div>
    </>
  )
}

function UnitDetail({ unit }) {
  const [shown, setShown] = useState(0)          // index of the large photo
  const [zoomed, setZoomed] = useState(false)    // full-screen viewer open
  const photos = unit.photos
  const step = (by) => setShown((i) => (i + by + photos.length) % photos.length)

  // Arrow keys move through the photos, Escape closes the full-screen viewer
  useEffect(() => {
    if (photos.length === 0) return
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') step(-1)
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'Escape') setZoomed(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [photos.length])

  return (
    <>
      <a className="listing-back" href="?available">← All available properties</a>

      <article className="listing-detail">
        {photos.length > 0 ? (
          <div className="gallery">
            <div className="gallery-main">
              <button type="button" className="gallery-main-btn" onClick={() => setZoomed(true)} aria-label="View photo full screen">
                <img src={photoUrl(photos[shown])} alt={`${unit.address}, photo ${shown + 1} of ${photos.length}`} />
              </button>
              {photos.length > 1 && (
                <>
                  <button type="button" className="gallery-arrow prev" onClick={() => step(-1)} aria-label="Previous photo">‹</button>
                  <button type="button" className="gallery-arrow next" onClick={() => step(1)} aria-label="Next photo">›</button>
                  <span className="gallery-counter">{shown + 1} / {photos.length}</span>
                </>
              )}
            </div>
            {photos.length > 1 && (
              <div className="gallery-thumbs">
                {photos.map((p, i) => (
                  <button
                    key={p}
                    type="button"
                    className={`gallery-thumb ${i === shown ? 'active' : ''}`}
                    onClick={() => setShown(i)}
                    aria-label={`Show photo ${i + 1}`}
                  >
                    <img src={photoUrl(p)} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="listing-cover gallery-empty"><span className="listing-cover-empty">Photos coming soon</span></div>
        )}

        <div className="listing-detail-body">
          <div className="listing-detail-head">
            <div>
              <h1 className="listings-title">{unit.address}</h1>
              <div className="listing-specs">{specs(unit)}</div>
            </div>
            {unit.rent && <div className="listing-rent large">{formatRent(unit.rent)}</div>}
          </div>

          <dl className="listing-facts">
            <div><dt>Bedrooms</dt><dd>{unit.beds}</dd></div>
            <div><dt>Bathrooms</dt><dd>{unit.baths}</dd></div>
            {unit.sqft && <div><dt>Square feet</dt><dd>{unit.sqft.toLocaleString('en-US')}</dd></div>}
            <div><dt>Level</dt><dd>{unit.level === 'upper' ? 'Upper floor' : 'Ground floor'}</dd></div>
            <div><dt>Move-in</dt><dd>{unit.available_date && availabilityLabel(unit.available_date) !== 'Available now' ? availabilityLabel(unit.available_date).replace('Available ', '') : 'Now'}</dd></div>
          </dl>

          {unit.description && <p className="listing-description">{unit.description}</p>}

          <div className="listing-terms">
            <span>Income: 3× monthly rent</span>
            <span>Deposit: 1× monthly rent</span>
            <span>Background check: $40</span>
          </div>

          <a className="btn-primary btn-submit listing-apply" href={`/?unit=${encodeURIComponent(unit.id)}`}>
            Apply for this unit
          </a>
        </div>
      </article>

      {zoomed && photos.length > 0 && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label="Photo viewer" onClick={() => setZoomed(false)}>
          <img src={photoUrl(photos[shown])} alt={`${unit.address}, photo ${shown + 1} of ${photos.length}`} onClick={(e) => e.stopPropagation()} />
          <button type="button" className="lightbox-close" onClick={() => setZoomed(false)} aria-label="Close">×</button>
          {photos.length > 1 && (
            <>
              <button type="button" className="gallery-arrow prev" onClick={(e) => { e.stopPropagation(); step(-1) }} aria-label="Previous photo">‹</button>
              <button type="button" className="gallery-arrow next" onClick={(e) => { e.stopPropagation(); step(1) }} aria-label="Next photo">›</button>
              <span className="gallery-counter">{shown + 1} / {photos.length}</span>
            </>
          )}
        </div>
      )}
    </>
  )
}

function NotAvailable() {
  return (
    <div className="form-card listing-message">
      <h1 className="step-title">This unit isn’t available</h1>
      <p className="step-subtitle">It may have just been rented.</p>
      <a className="btn-primary listing-apply" href="?available">See available properties</a>
    </div>
  )
}

function NoneAvailable() {
  return (
    <div className="form-card listing-message">
      <h1 className="step-title">No units available right now</h1>
      <p className="step-subtitle">
        Please check back soon, or email <a href="mailto:wlgre@wlgre.com">wlgre@wlgre.com</a> to hear when one opens up.
      </p>
    </div>
  )
}
