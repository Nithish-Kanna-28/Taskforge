-- Create a project using the authenticated user's ID inside PostgreSQL.
-- The existing projects_add_creator_as_admin trigger remains responsible for
-- adding the creator to project_members.

CREATE OR REPLACE FUNCTION public.create_project(
  p_name text,
  p_description text DEFAULT '',
  p_deadline date DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_name text := btrim(p_name);
  v_description text := coalesce(p_description, '');
  v_project_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to create a project.'
      USING ERRCODE = '42501';
  END IF;

  IF v_name IS NULL OR char_length(v_name) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Project name must be between 1 and 120 characters.'
      USING ERRCODE = '22023';
  END IF;

  IF char_length(v_description) > 2000 THEN
    RAISE EXCEPTION 'Project description must be 2,000 characters or fewer.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.projects (name, description, deadline, created_by)
  VALUES (v_name, v_description, p_deadline, v_user_id)
  RETURNING id INTO v_project_id;

  RETURN v_project_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_project(text, text, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_project(text, text, date)
  TO authenticated;

-- Fail safely if the deployed RLS or creator-membership trigger cannot
-- support this SECURITY DEFINER operation. Nothing here changes RLS settings.
DO $check$
DECLARE
  v_function_owner oid;
  v_function_bypasses_rls boolean;
  v_projects_owner oid;
  v_projects_rls boolean;
  v_projects_force_rls boolean;
  v_members_owner oid;
  v_members_rls boolean;
  v_members_force_rls boolean;
  v_members_trigger_owner oid;
  v_members_trigger_security_definer boolean;
  v_members_trigger_enabled "char";
  v_members_executor oid;
  v_members_executor_bypasses_rls boolean;
BEGIN
  SELECT p.proowner, r.rolbypassrls
  INTO v_function_owner, v_function_bypasses_rls
  FROM pg_proc AS p
  JOIN pg_roles AS r ON r.oid = p.proowner
  WHERE p.oid = 'public.create_project(text,text,date)'::regprocedure;

  SELECT c.relowner, c.relrowsecurity, c.relforcerowsecurity
  INTO v_projects_owner, v_projects_rls, v_projects_force_rls
  FROM pg_class AS c
  WHERE c.oid = 'public.projects'::regclass;

  IF NOT v_projects_rls THEN
    RAISE EXCEPTION 'Project creation migration stopped: RLS is not enabled on public.projects.';
  END IF;

  IF NOT has_table_privilege(v_function_owner, 'public.projects'::regclass, 'INSERT') THEN
    RAISE EXCEPTION 'Project creation migration stopped: create_project owner cannot INSERT into public.projects.';
  END IF;

  IF NOT v_function_bypasses_rls
     AND (
       v_function_owner IS DISTINCT FROM v_projects_owner
       OR v_projects_force_rls
     ) THEN
    RAISE EXCEPTION 'Project creation migration stopped: create_project owner cannot bypass the enabled project RLS policy. Use a trusted table-owner or BYPASSRLS migration role; RLS remains enabled.';
  END IF;

  SELECT c.relowner, c.relrowsecurity, c.relforcerowsecurity
  INTO v_members_owner, v_members_rls, v_members_force_rls
  FROM pg_class AS c
  WHERE c.oid = 'public.project_members'::regclass;

  IF NOT v_members_rls THEN
    RAISE EXCEPTION 'Project creation migration stopped: RLS is not enabled on public.project_members.';
  END IF;

  SELECT p.proowner, p.prosecdef, t.tgenabled
  INTO v_members_trigger_owner,
       v_members_trigger_security_definer,
       v_members_trigger_enabled
  FROM pg_trigger AS t
  JOIN pg_proc AS p ON p.oid = t.tgfoid
  WHERE t.tgrelid = 'public.projects'::regclass
    AND t.tgfoid = to_regprocedure('public.add_project_creator_as_admin()')
    AND NOT t.tgisinternal;

  IF NOT FOUND OR v_members_trigger_enabled NOT IN ('O', 'A') THEN
    RAISE EXCEPTION 'Project creation migration stopped: the existing creator Admin trigger is missing or disabled.';
  END IF;

  v_members_executor := CASE
    WHEN v_members_trigger_security_definer THEN v_members_trigger_owner
    ELSE v_function_owner
  END;

  SELECT r.rolbypassrls
  INTO v_members_executor_bypasses_rls
  FROM pg_roles AS r
  WHERE r.oid = v_members_executor;

  IF NOT has_table_privilege(
    v_members_executor,
    'public.project_members'::regclass,
    'INSERT'
  ) THEN
    RAISE EXCEPTION 'Project creation migration stopped: the creator Admin trigger execution role cannot INSERT into public.project_members.';
  END IF;

  IF NOT v_members_executor_bypasses_rls
     AND (
       v_members_executor IS DISTINCT FROM v_members_owner
       OR v_members_force_rls
     ) THEN
    RAISE EXCEPTION 'Project creation migration stopped: the creator Admin trigger execution role cannot satisfy project_members RLS. RLS remains enabled.';
  END IF;
END;
$check$;
