import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-dispositivo-id',
  'Content-Type': 'application/json',
}

const ROL_ADMIN = 'administrador'
// Ban largo: Auth rechaza el inicio de sesión y el refresh de tokens mientras dure.
const BAN_INDEFINIDO = '876000h'

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders })
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const authHeader = req.headers.get('Authorization')
    const token = authHeader?.replace(/^Bearer\s+/i, '')
    if (!token) {
      return json({ error: 'No autorizado' }, 401)
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    )

    const { data: callerData, error: callerError } = await supabase.auth.getUser(token)
    if (callerError || !callerData?.user) {
      return json({ error: 'No autorizado' }, 401)
    }

    const { data: callerPerfil } = await supabase
      .from('perfiles')
      .select('rol, deleted_at, activo')
      .eq('id', callerData.user.id)
      .maybeSingle()

    if (!callerPerfil || callerPerfil.deleted_at || !callerPerfil.activo || callerPerfil.rol !== ROL_ADMIN) {
      return json({ error: 'Solo un administrador activo puede cambiar el estado de usuarios' }, 403)
    }

    const { id, activo, borrar } = await req.json()
    if (!id || (borrar !== true && typeof activo !== 'boolean')) {
      return json({ error: 'Faltan campos requeridos' }, 400)
    }
    if (id === callerData.user.id) {
      return json({ error: 'No puedes deshabilitar ni eliminar tu propio usuario' }, 400)
    }

    // Borrado lógico: oculta el perfil y banea la cuenta para que no pueda iniciar sesión.
    if (borrar === true) {
      const { error: borrarError } = await supabase
        .from('perfiles')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', id)
      if (borrarError) {
        return json({ error: borrarError.message }, 500)
      }

      const { error: banError } = await supabase.auth.admin.updateUserById(id, {
        ban_duration: BAN_INDEFINIDO,
      })
      if (banError) {
        // Revierte el borrado para no dejar el perfil oculto con la cuenta todavía activa.
        await supabase.from('perfiles').update({ deleted_at: null }).eq('id', id)
        return json({ error: banError.message }, 500)
      }

      return json({ ok: true, borrado: true }, 200)
    }

    const { error: perfilError } = await supabase
      .from('perfiles')
      .update({ activo })
      .eq('id', id)
    if (perfilError) {
      return json({ error: perfilError.message }, 500)
    }

    const { error: authError } = await supabase.auth.admin.updateUserById(id, {
      ban_duration: activo ? 'none' : BAN_INDEFINIDO,
    })
    if (authError) {
      // Revierte la columna para no dejar la UI y Auth en estados distintos.
      await supabase.from('perfiles').update({ activo: !activo }).eq('id', id)
      return json({ error: authError.message }, 500)
    }

    return json({ ok: true, activo }, 200)
  } catch (e) {
    return json({ error: 'Error interno' }, 500)
  }
})
