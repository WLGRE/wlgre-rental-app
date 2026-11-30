// Lets Tenant Notices (on the landlord's own computer or Raspberry Pi) keep its own copy of every
// inspection tenants submit. Read-only. It is called with the secret in INSPECTION_BACKUP_TOKEN and
// returns the inspections submitted after `since`, oldest first, with short-lived links to their
// photos and signatures so the caller can download them.
//   npx supabase secrets set INSPECTION_BACKUP_TOKEN=<a long random string>
import { createClient } from 'npm:@supabase/supabase-js@2'
import { timingSafeEqual } from 'node:crypto'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SERVICE_ROLE_KEY')!)
const TOKEN = Deno.env.get('INSPECTION_BACKUP_TOKEN') || ''
const PAGE = 25
const LINK_SECONDS = 60 * 60

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function sameSecret(given: string) {
  const a = new TextEncoder().encode(given)
  const b = new TextEncoder().encode(TOKEN)
  return a.length === b.length && timingSafeEqual(a, b)
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405)
  // Refuse everything until a long secret is set, so a missing secret never means "open"
  if (TOKEN.length < 32 || !sameSecret(req.headers.get('x-backup-token') || '')) {
    return json({ error: 'Not allowed.' }, 401)
  }

  try {
    const body = await req.json().catch(() => ({}))
    const since = typeof body?.since === 'string' && !isNaN(Date.parse(body.since)) ? body.since : null

    let query = db
      .from('inspections')
      .select('id, kind, move_in_id, access_token, tenant_name, tenant_email, tenant_phone, property_address, unit, inspection_date, forwarding_address, rooms, general_notes, signature_name, signature_path, submitted_at')
      .order('submitted_at')
      .limit(PAGE)
    if (since) query = query.gt('submitted_at', since)
    const { data: rows, error } = await query
    if (error) throw error

    const paths = rows.flatMap((r: any) => [
      r.signature_path,
      ...r.rooms.flatMap((room: any) => room.items.flatMap((item: any) => item.photos || [])),
    ]).filter(Boolean)
    const files: Record<string, string> = {}
    for (let i = 0; i < paths.length; i += 200) {
      const { data: signed, error: signErr } = await db.storage
        .from('inspection-photos')
        .createSignedUrls(paths.slice(i, i + 200), LINK_SECONDS)
      if (signErr) throw signErr
      signed.forEach((s) => { if (s.path && s.signedUrl) files[s.path] = s.signedUrl })
    }

    return json({ inspections: rows, files, more: rows.length === PAGE })
  } catch (err) {
    console.error(err)
    return json({ error: 'Could not read the inspections. Try again in a minute.' }, 500)
  }
})
