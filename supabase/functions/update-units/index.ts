// Saves the unit list from the staff settings page (apply.wlgre.com/?settings): adds, edits and
// removes units, sets which show in the application's dropdown and on the Available Properties page,
// and their listing details and photos. Protected by the ADMIN_PASSWORD secret:
//   npx supabase secrets set ADMIN_PASSWORD=...
//
// Two requests:
//   { password, action: 'photo-uploads', count }  → { uploads: [{ path, token }] }, signed upload URLs
//                                                    for new photos in the public unit-photos bucket
//   { password, units }                           → saves the whole list, then deletes photos no unit uses
import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SERVICE_ROLE_KEY')!)
const ADMIN_PASSWORD = Deno.env.get('ADMIN_PASSWORD')
const PHOTO_BUCKET = 'unit-photos'
const MAX_PHOTOS = 30
const PHOTO_PATH = /^[0-9a-f-]{36}\.jpg$/

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })

// Compares hashes so the check takes the same time however much of the password is right
async function samePassword(given: unknown) {
  if (typeof given !== 'string' || !ADMIN_PASSWORD) return false
  const hash = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [a, b] = await Promise.all([hash(given), hash(ADMIN_PASSWORD)])
  return a.every((byte, i) => byte === b[i])
}

type Unit = {
  id: string, address: string, beds: number, baths: number, level: string, available: boolean,
  rent: number | null, sqft: number | null, available_date: string | null, description: string, photos: string[],
}

const optionalCount = (n: unknown) => n === null || (Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 100000)

const validUnit = (u: any): u is Unit =>
  typeof u?.id === 'string' && /^[a-z0-9-]{1,80}$/.test(u.id) &&
  typeof u.address === 'string' && u.address.trim().length > 0 && u.address.length <= 200 &&
  Number.isInteger(u.beds) && u.beds >= 1 && u.beds <= 10 &&
  typeof u.baths === 'number' && u.baths >= 1 && u.baths <= 10 && Number.isInteger(u.baths * 2) &&
  (u.level === 'ground' || u.level === 'upper') &&
  typeof u.available === 'boolean' &&
  optionalCount(u.rent) && optionalCount(u.sqft) &&
  (u.available_date === null || (typeof u.available_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(u.available_date))) &&
  typeof u.description === 'string' && u.description.length <= 5000 &&
  Array.isArray(u.photos) && u.photos.length <= MAX_PHOTOS && u.photos.every((p: unknown) => typeof p === 'string' && PHOTO_PATH.test(p))

// Removes photos that no unit lists any more (removed on the page, or uploaded and never saved)
async function deleteUnusedPhotos(units: Unit[]) {
  const used = new Set(units.flatMap((u) => u.photos))
  const { data: files, error } = await db.storage.from(PHOTO_BUCKET).list('', { limit: 1000 })
  if (error) throw error
  // Spare the last day's uploads: they may belong to a page that hasn't saved yet
  const cutoff = Date.now() - 24 * 60 * 60 * 1000
  const unused = files
    .filter((f) => f.id && !used.has(f.name) && new Date(f.created_at).getTime() < cutoff)
    .map((f) => f.name)
  if (unused.length) {
    const { error: removeErr } = await db.storage.from(PHOTO_BUCKET).remove(unused)
    if (removeErr) throw removeErr
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const { password, action, count, units } = await req.json()

    if (!(await samePassword(password))) {
      await new Promise((r) => setTimeout(r, 1000)) // slows down guessing
      return json({ error: 'Wrong password.' }, 401)
    }

    if (action === 'photo-uploads') {
      if (!Number.isInteger(count) || count < 1 || count > MAX_PHOTOS) {
        return json({ error: `Add up to ${MAX_PHOTOS} photos at a time.` }, 400)
      }
      const uploads = []
      for (let i = 0; i < count; i++) {
        const path = `${crypto.randomUUID()}.jpg`
        const { data, error } = await db.storage.from(PHOTO_BUCKET).createSignedUploadUrl(path)
        if (error) throw error
        uploads.push({ path, token: data.token })
      }
      return json({ uploads })
    }

    // An empty list would delete every unit, which is never what the page means to do
    if (!Array.isArray(units) || units.length === 0 || !units.every(validUnit)) {
      return json({ error: 'Every unit needs an address, bedrooms, bathrooms and a level.' }, 400)
    }
    if (new Set(units.map((u) => u.id)).size !== units.length) {
      return json({ error: 'Two units have the same address.' }, 400)
    }

    const now = new Date().toISOString()
    const { error: upsertErr } = await db.from('units').upsert(units.map((u) => ({
      id: u.id,
      address: u.address.trim(),
      beds: u.beds,
      baths: u.baths,
      level: u.level,
      available: u.available,
      rent: u.rent,
      sqft: u.sqft,
      available_date: u.available_date,
      description: u.description.trim(),
      photos: u.photos,
      updated_at: now,
    })))
    if (upsertErr) throw upsertErr

    // Units removed on the page
    const { error: deleteErr } = await db.from('units').delete().not('id', 'in', `(${units.map((u) => u.id).join(',')})`)
    if (deleteErr) throw deleteErr

    // The save already succeeded; leftover photos just wait for the next save
    await deleteUnusedPhotos(units).catch((err) => console.error('Photo cleanup failed', err))

    return json({ saved: true })
  } catch (err) {
    console.error(err)
    return json({ error: 'Could not save. Please try again.' }, 500)
  }
})
