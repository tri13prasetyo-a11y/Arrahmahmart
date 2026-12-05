import { createClient } from 'npm:@supabase/supabase-js@2.95.0'

type StaffRole = 'owner' | 'manager' | 'staff'
type Action = 'list' | 'invite' | 'update' | 'deactivate'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const APP_BASE_URL = Deno.env.get('APP_BASE_URL') ?? 'https://arrahmahmart.vercel.app'
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? APP_BASE_URL)
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean)

function corsHeaders(origin: string) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
  }
}

function jsonResponse(body: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...headers, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })
}

function normalizeEmail(value: unknown) {
  return String(value ?? '').trim().toLowerCase()
}

function isValidEmail(value: string) {
  return value.length <= 180 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin') ?? ''
  const allowedOrigin = ALLOWED_ORIGINS.includes(origin)
    || /^https:\/\/arrahmahmart-[a-z0-9-]+-tri-c499\.vercel\.app$/.test(origin)

  if (req.method === 'OPTIONS') {
    if (!allowedOrigin) return new Response('Origin not allowed', { status: 403 })
    return new Response('ok', { headers: corsHeaders(origin) })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, corsHeaders(allowedOrigin ? origin : APP_BASE_URL))
  }
  if (!allowedOrigin) {
    return jsonResponse({ error: 'Origin not allowed' }, 403, corsHeaders(APP_BASE_URL))
  }
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse({ error: 'Server staff-management configuration is incomplete' }, 500, corsHeaders(origin))
  }

  const headers = corsHeaders(origin)
  const authorization = req.headers.get('authorization') ?? ''
  const token = authorization.replace(/^Bearer\s+/i, '')
  if (!token) return jsonResponse({ error: 'Authentication required' }, 401, headers)

  try {
    // Verify the caller with their user JWT. Never trust a user_id from the body.
    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: authorization } },
    })
    const { data: authData, error: authError } = await userClient.auth.getUser(token)
    if (authError || !authData.user) {
      return jsonResponse({ error: 'Invalid or expired session' }, 401, headers)
    }

    // getUser(token) validates this exact JWT with Supabase Auth. Read the
    // verified AAL claim from that same token; the Edge Function has no browser
    // session storage, so getAuthenticatorAssuranceLevel() would not be reliable.
    const jwtParts = token.split('.')
    if (jwtParts.length !== 3) {
      return jsonResponse({ error: 'Invalid session token' }, 401, headers)
    }
    let verifiedClaims: Record<string, unknown>
    try {
      const encoded = jwtParts[1].replace(/-/g, '+').replace(/_/g, '/')
      const decoded = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '='))
      verifiedClaims = JSON.parse(decoded)
    } catch {
      return jsonResponse({ error: 'Invalid session token claims' }, 401, headers)
    }
    if (verifiedClaims.aal !== 'aal2') {
      return jsonResponse({ error: 'Owner must complete MFA verification before managing staff' }, 403, headers)
    }

    // Service-role client is used only inside this server function.
    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const actorId = authData.user.id
    const { data: actor, error: actorError } = await admin
      .from('admin_users')
      .select('role,is_active')
      .eq('user_id', actorId)
      .maybeSingle()

    if (actorError || actor?.role !== 'owner' || actor?.is_active !== true) {
      return jsonResponse({ error: 'Only an active owner can manage staff accounts' }, 403, headers)
    }

    const body = await req.json().catch(() => ({}))
    const action = String(body?.action ?? '') as Action

    if (action === 'list') {
      const { data: members, error } = await admin
        .from('admin_users')
        .select('user_id,role,display_name,is_active,created_at,updated_at')
        .order('created_at', { ascending: true })

      if (error) throw error

      const enriched = await Promise.all((members ?? []).map(async (member) => {
        const { data: userResult } = await admin.auth.admin.getUserById(member.user_id)
        return {
          ...member,
          email: userResult?.user?.email ?? '',
        }
      }))

      return jsonResponse({ members: enriched }, 200, headers)
    }

    if (action === 'invite') {
      const email = normalizeEmail(body?.email)
      const displayName = String(body?.display_name ?? '').trim()
      const role = String(body?.role ?? 'staff') as StaffRole

      if (!isValidEmail(email)) return jsonResponse({ error: 'A valid staff email is required' }, 400, headers)
      if (!displayName || displayName.length > 80) return jsonResponse({ error: 'Display name must be 1-80 characters' }, 400, headers)
      if (!['staff', 'manager'].includes(role)) return jsonResponse({ error: 'Only staff or manager invitations are allowed' }, 400, headers)

      const { data: invitation, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo: `${APP_BASE_URL.replace(/\/$/, '')}/?invite=1`,
        data: { display_name: displayName },
      })
      if (inviteError || !invitation.user) {
        return jsonResponse({ error: inviteError?.message ?? 'Invitation did not create a user' }, 400, headers)
      }

      const { error: insertError } = await admin.from('admin_users').insert({
        user_id: invitation.user.id,
        role,
        display_name: displayName,
        is_active: true,
        created_by: actorId,
      })

      if (insertError) {
        await admin.auth.admin.deleteUser(invitation.user.id)
        return jsonResponse({ error: 'Could not register staff role: ' + insertError.message }, 500, headers)
      }

      await admin.from('admin_audit_logs').insert({
        actor_id: actorId,
        action: 'STAFF_INVITED',
        table_name: 'admin_users',
        record_id: invitation.user.id,
        changed_fields: ['role', 'display_name', 'is_active'],
      })

      return jsonResponse({ ok: true, user_id: invitation.user.id }, 200, headers)
    }

    if (action === 'update' || action === 'deactivate') {
      const targetId = String(body?.user_id ?? '')
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetId)) {
        return jsonResponse({ error: 'Invalid staff user id' }, 400, headers)
      }
      if (targetId === actorId) {
        return jsonResponse({ error: 'Owner cannot change or deactivate their own account here' }, 400, headers)
      }

      const { data: target, error: targetError } = await admin
        .from('admin_users')
        .select('user_id,role,is_active')
        .eq('user_id', targetId)
        .maybeSingle()
      if (targetError || !target) return jsonResponse({ error: 'Staff account not found' }, 404, headers)

      if (target.role === 'owner' && (action === 'deactivate' || body?.role !== 'owner')) {
        const { count, error: countError } = await admin
          .from('admin_users')
          .select('user_id', { count: 'exact', head: true })
          .eq('role', 'owner')
          .eq('is_active', true)
        if (countError) throw countError
        if ((count ?? 0) <= 1) {
          return jsonResponse({ error: 'The last active owner cannot be demoted or deactivated' }, 409, headers)
        }
      }

      const update: Record<string, unknown> = { updated_at: new Date().toISOString() }
      if (action === 'deactivate') {
        update.is_active = false
      } else {
        const role = String(body?.role ?? '') as StaffRole
        // The routine staff UI may assign only staff/manager. Owner promotion
        // is a separate recovery/governance operation, never a normal edit.
        if (!['manager', 'staff'].includes(role)) {
          return jsonResponse({ error: 'Only staff or manager roles can be assigned here' }, 400, headers)
        }
        update.role = role
      }

      const { error: updateError } = await admin
        .from('admin_users')
        .update(update)
        .eq('user_id', targetId)
      if (updateError) throw updateError

      await admin.from('admin_audit_logs').insert({
        actor_id: actorId,
        action: action === 'deactivate' ? 'STAFF_DEACTIVATED' : 'STAFF_ROLE_UPDATED',
        table_name: 'admin_users',
        record_id: targetId,
        changed_fields: Object.keys(update),
      })

      return jsonResponse({ ok: true }, 200, headers)
    }

    return jsonResponse({ error: 'Unsupported action' }, 400, headers)
  } catch (error) {
    console.error('manage-staff error:', error)
    return jsonResponse({ error: error instanceof Error ? error.message : 'Unexpected server error' }, 500, headers)
  }
})
