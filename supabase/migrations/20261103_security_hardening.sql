-- ============================================================================
-- RADAR DO ROLÊ - MIGRATION DE BLINDAGEM DE SEGURANÇA (OWASP TOP 10 / ASVS 5.0)
-- Data: 2026-11-03
-- Branch: security/radar-hardening
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. HELPER FUNCTIONS DE AUTORIZAÇÃO (ANTI-RECURSÃO RLS & ALTA PERFORMANCE)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT role = 'admin' FROM public.profiles WHERE id = auth.uid()::text OR user_id = auth.uid()),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_partner()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    (SELECT role IN ('admin', 'partner') FROM public.profiles WHERE id = auth.uid()::text OR user_id = auth.uid()),
    false
  );
$$;

-- ----------------------------------------------------------------------------
-- 1. HARDENING DE POLÍTICAS RLS NA TABELA PROFILES (PROTEÇÃO DE DADOS & PRIVILEGIOS)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Public can view profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public profiles read" ON public.profiles;
DROP POLICY IF EXISTS "Public can insert profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow insert profiles" ON public.profiles;
DROP POLICY IF EXISTS "Anyone can insert profiles" ON public.profiles;
DROP POLICY IF EXISTS "Public can update profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow update profiles" ON public.profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
DROP POLICY IF EXISTS "Public can delete profiles" ON public.profiles;
DROP POLICY IF EXISTS "Allow delete profiles" ON public.profiles;
DROP POLICY IF EXISTS "Admin le todos perfis" ON public.profiles;
DROP POLICY IF EXISTS "Usuario le proprio perfil" ON public.profiles;
DROP POLICY IF EXISTS "Usuario atualiza proprio perfil" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select_own_or_admin" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert_own_non_admin" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update_own_prevent_escalation" ON public.profiles;
DROP POLICY IF EXISTS "profiles_delete_admin_only" ON public.profiles;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- SELECT: Usuário autenticado lê apenas seu próprio perfil; Admin lê todos. Anônimo não lê nada.
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT
  USING (
    (auth.uid() IS NOT NULL AND (auth.uid()::text = id OR auth.uid() = user_id))
    OR
    public.is_admin()
  );

-- INSERT: Usuário autenticado insere seu próprio perfil; proíbe inserção com role = 'admin'
CREATE POLICY "profiles_insert_own_non_admin" ON public.profiles
  FOR INSERT
  WITH CHECK (
    (auth.uid() IS NOT NULL AND (auth.uid()::text = id OR auth.uid() = user_id) AND (role IS NULL OR role IN ('user', 'partner')))
    OR
    public.is_admin()
  );

-- UPDATE: Usuário edita apenas seu perfil e NÃO pode alterar seu role para 'admin'
CREATE POLICY "profiles_update_own_prevent_escalation" ON public.profiles
  FOR UPDATE
  USING (
    (auth.uid() IS NOT NULL AND (auth.uid()::text = id OR auth.uid() = user_id))
    OR
    public.is_admin()
  )
  WITH CHECK (
    (
      (auth.uid() IS NOT NULL AND (auth.uid()::text = id OR auth.uid() = user_id))
      AND
      (role IN ('user', 'partner'))
    )
    OR
    public.is_admin()
  );

-- DELETE: Apenas administradores podem excluir usuários
CREATE POLICY "profiles_delete_admin_only" ON public.profiles
  FOR DELETE
  USING (
    public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 2. HARDENING NA TABELA VIP_LIST_LEADS (PROTEÇÃO LGPD DE VISITANTES)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Public can view leads" ON public.vip_list_leads;
DROP POLICY IF EXISTS "Public can view VIP leads" ON public.vip_list_leads;
DROP POLICY IF EXISTS "Public can insert leads" ON public.vip_list_leads;
DROP POLICY IF EXISTS "Visitors can submit VIP list" ON public.vip_list_leads;
DROP POLICY IF EXISTS "Publico entra em lista vip" ON public.vip_list_leads;
DROP POLICY IF EXISTS "Apenas admin e parceiros leem lista vip" ON public.vip_list_leads;
DROP POLICY IF EXISTS "vip_leads_select_authorized" ON public.vip_list_leads;
DROP POLICY IF EXISTS "vip_leads_insert_validated" ON public.vip_list_leads;
DROP POLICY IF EXISTS "vip_leads_modify_admin_only" ON public.vip_list_leads;
DROP POLICY IF EXISTS "vip_leads_delete_admin_only" ON public.vip_list_leads;

ALTER TABLE public.vip_list_leads ENABLE ROW LEVEL SECURITY;

-- SELECT: Apenas Admin ou Parceiro credenciado
CREATE POLICY "vip_leads_select_authorized" ON public.vip_list_leads
  FOR SELECT
  USING (
    public.is_admin_or_partner()
  );

-- INSERT: Visitantes podem entrar na lista VIP, com validação obrigatória dos campos
CREATE POLICY "vip_leads_insert_validated" ON public.vip_list_leads
  FOR INSERT
  WITH CHECK (
    venue_id IS NOT NULL 
    AND user_name IS NOT NULL 
    AND length(trim(user_name)) >= 2
    AND user_whatsapp IS NOT NULL
    AND length(trim(user_whatsapp)) >= 8
  );

-- UPDATE/DELETE: Apenas Administrador
CREATE POLICY "vip_leads_modify_admin_only" ON public.vip_list_leads
  FOR UPDATE
  USING (
    public.is_admin()
  );

CREATE POLICY "vip_leads_delete_admin_only" ON public.vip_list_leads
  FOR DELETE
  USING (
    public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 3. HARDENING NA TABELA RESERVATIONS (BLINDAGEM DE RESERVAS)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Public can view reservations" ON public.reservations;
DROP POLICY IF EXISTS "Visitors can submit reservations" ON public.reservations;
DROP POLICY IF EXISTS "Publico cria reservas" ON public.reservations;
DROP POLICY IF EXISTS "Apenas admin e parceiros leem reservas" ON public.reservations;
DROP POLICY IF EXISTS "reservations_select_authorized" ON public.reservations;
DROP POLICY IF EXISTS "reservations_insert_validated" ON public.reservations;

ALTER TABLE public.reservations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "reservations_select_authorized" ON public.reservations
  FOR SELECT
  USING (
    public.is_admin_or_partner()
  );

CREATE POLICY "reservations_insert_validated" ON public.reservations
  FOR INSERT
  WITH CHECK (
    venue_id IS NOT NULL 
    AND user_name IS NOT NULL 
    AND length(trim(user_name)) >= 2
    AND user_whatsapp IS NOT NULL
    AND length(trim(user_whatsapp)) >= 8
  );

-- ----------------------------------------------------------------------------
-- 4. HARDENING NA TABELA VENUES (BLOQUEIO CONTRA DESFIGURAÇÃO / ADULTERAÇÃO)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Public can insert venues" ON public.venues;
DROP POLICY IF EXISTS "Public can update venues" ON public.venues;
DROP POLICY IF EXISTS "Public can view venues" ON public.venues;
DROP POLICY IF EXISTS "venues_select_public" ON public.venues;
DROP POLICY IF EXISTS "venues_insert_authorized" ON public.venues;
DROP POLICY IF EXISTS "venues_update_authorized" ON public.venues;
DROP POLICY IF EXISTS "venues_delete_admin_only" ON public.venues;

ALTER TABLE public.venues ENABLE ROW LEVEL SECURITY;

-- Leitura pública mantida para catálogo da plataforma
CREATE POLICY "venues_select_public" ON public.venues
  FOR SELECT
  USING (true);

-- Inserção restrita a Administrador ou Parceiro cadastrado
CREATE POLICY "venues_insert_authorized" ON public.venues
  FOR INSERT
  WITH CHECK (
    public.is_admin_or_partner()
  );

-- Atualização restrita a Administrador ou Parceiro credenciado
CREATE POLICY "venues_update_authorized" ON public.venues
  FOR UPDATE
  USING (
    public.is_admin_or_partner()
  );

-- Exclusão restrita estritamente ao Super Admin
CREATE POLICY "venues_delete_admin_only" ON public.venues
  FOR DELETE
  USING (
    public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 5. HARDENING NA TABELA EVENTS (BLOQUEIO CONTRA INJEÇÃO DE EVENTOS FALSOS)
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS "Public can insert events" ON public.events;
DROP POLICY IF EXISTS "Public can view events" ON public.events;
DROP POLICY IF EXISTS "events_select_public" ON public.events;
DROP POLICY IF EXISTS "events_insert_authorized" ON public.events;
DROP POLICY IF EXISTS "events_update_authorized" ON public.events;
DROP POLICY IF EXISTS "events_delete_admin_only" ON public.events;

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "events_select_public" ON public.events
  FOR SELECT
  USING (true);

CREATE POLICY "events_insert_authorized" ON public.events
  FOR INSERT
  WITH CHECK (
    public.is_admin_or_partner()
  );

CREATE POLICY "events_update_authorized" ON public.events
  FOR UPDATE
  USING (
    public.is_admin_or_partner()
  );

CREATE POLICY "events_delete_admin_only" ON public.events
  FOR DELETE
  USING (
    public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- 6. HARDENING DE ROTINAS RPC (SECURITY DEFINER + SEARCH_PATH + CHECAGEM DE ROLE)
-- ----------------------------------------------------------------------------

-- A. get_admin_users
CREATE OR REPLACE FUNCTION public.get_admin_users()
RETURNS TABLE(
  id text,
  name text,
  email text,
  whatsapp text,
  cpf text,
  role text,
  phone_verified boolean,
  business_name text,
  venue_category text,
  neighborhood text,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: Requer autenticação.';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acesso negado: Requer privilégios de administrador.';
  END IF;

  RETURN QUERY
  SELECT 
    p.id::text,
    p.name,
    p.email,
    p.whatsapp,
    p.cpf,
    p.role,
    COALESCE(p.phone_verified, false),
    p.business_name,
    p.venue_category,
    p.neighborhood,
    p.created_at
  FROM public.profiles p
  ORDER BY p.created_at DESC;
END;
$$;

-- B. delete_admin_user
CREATE OR REPLACE FUNCTION public.delete_admin_user(target_user_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted_count INT := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Acesso negado: Requer autenticação.');
  END IF;

  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('success', false, 'error', 'Acesso negado: Requer privilégios de administrador.');
  END IF;

  -- Proteção imutável do Super Admin
  IF target_user_id IN (
    SELECT p.id::text FROM public.profiles p WHERE p.email IN ('thiagooriginal2002@gmail.com', 'thiago@radardorole.com.br')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'O Super Admin não pode ser excluído.');
  END IF;

  DELETE FROM public.profiles 
  WHERE id::text = target_user_id OR email = target_user_id;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;

  DELETE FROM public.event_confirmations WHERE user_id = target_user_id;

  RETURN jsonb_build_object('success', true, 'deleted_count', deleted_count);
END;
$$;

-- C. cleanup_test_users
CREATE OR REPLACE FUNCTION public.cleanup_test_users()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_count INT := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: Requer autenticação.';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acesso negado: Requer privilégios de administrador.';
  END IF;

  WITH deleted AS (
    DELETE FROM public.profiles
    WHERE email NOT IN ('thiagooriginal2002@gmail.com', 'thiago@radardorole.com.br', 'raphaelafafinha18@gmail.com')
      AND (
        email LIKE '%@teste.com'
        OR email LIKE 'teste_%'
        OR email LIKE '%test%'
        OR email LIKE 'auditoria_%'
        OR email = 'vip@radardorole.com.br'
        OR email LIKE 'usuario.real.%'
      )
    RETURNING id, email
  )
  SELECT COUNT(*) INTO v_count FROM deleted;

  RETURN v_count;
END;
$$;

-- D. get_admin_leads
CREATE OR REPLACE FUNCTION public.get_admin_leads()
RETURNS SETOF public.vip_list_leads
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: Requer autenticação.';
  END IF;

  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Acesso negado: Requer privilégios de administrador.';
  END IF;

  RETURN QUERY SELECT * FROM public.vip_list_leads ORDER BY created_at DESC LIMIT 100;
END;
$$;

-- E. handle_new_user (Prevenção de escalonamento no Auth Trigger)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  requested_role TEXT;
  final_role TEXT;
BEGIN
  requested_role := LOWER(COALESCE(NEW.raw_user_meta_data->>'role', 'user'));
  -- Força usuário comum ou parceiro; 'admin' é TERMINANTEMENTE PROIBIDO via cadastro externo
  IF requested_role = 'partner' THEN
    final_role := 'partner';
  ELSE
    final_role := 'user';
  END IF;

  -- Preserva o papel admin caso já existente previamente no banco
  IF EXISTS (SELECT 1 FROM public.profiles WHERE email = NEW.email AND role = 'admin') THEN
    final_role := 'admin';
  END IF;

  INSERT INTO public.profiles (
    id,
    user_id,
    email,
    name,
    whatsapp,
    cpf,
    phone_verified,
    role,
    business_name,
    venue_category,
    neighborhood,
    created_at,
    updated_at
  ) VALUES (
    NEW.id,
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.raw_user_meta_data->>'whatsapp', ''),
    NEW.raw_user_meta_data->>'cpf',
    COALESCE((NEW.raw_user_meta_data->>'phone_verified')::boolean, true),
    final_role,
    NEW.raw_user_meta_data->>'business_name',
    NEW.raw_user_meta_data->>'venue_category',
    NEW.raw_user_meta_data->>'neighborhood',
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    email = EXCLUDED.email,
    whatsapp = EXCLUDED.whatsapp,
    cpf = EXCLUDED.cpf,
    phone_verified = EXCLUDED.phone_verified,
    role = CASE WHEN profiles.role = 'admin' THEN 'admin' ELSE final_role END,
    updated_at = NOW();

  RETURN NEW;
END;
$$;

-- F. authenticate_user (Sanitizado com search_path seguro)
CREATE OR REPLACE FUNCTION public.authenticate_user(p_email text, p_password_hash text)
RETURNS SETOF public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_email IS NULL OR p_password_hash IS NULL OR length(trim(p_password_hash)) < 8 THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT * FROM public.profiles 
  WHERE LOWER(email) = LOWER(trim(p_email)) 
    AND password_hash = p_password_hash
    AND password_hash IS NOT NULL
  LIMIT 1;
END;
$$;
