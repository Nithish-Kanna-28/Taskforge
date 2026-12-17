-- Taskforge database setup
-- Run this once in the Supabase SQL Editor. It does not require a service-role
-- key in the browser. The storage bucket is private and limited to 50 MB/file.

CREATE TYPE public.project_role AS ENUM ('admin', 'manager', 'member');
CREATE TYPE public.task_status AS ENUM ('todo', 'in_progress', 'completed');
CREATE TYPE public.task_priority AS ENUM ('low', 'medium', 'high');

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '' CHECK (char_length(full_name) <= 80),
  job_title text NOT NULL DEFAULT '' CHECK (char_length(job_title) <= 100),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 2000),
  deadline date,
  created_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.project_members (
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  role public.project_role NOT NULL DEFAULT 'member',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 4000),
  assigned_to uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  created_by uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  priority public.task_priority NOT NULL DEFAULT 'medium',
  status public.task_status NOT NULL DEFAULT 'todo',
  due_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.project_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 5000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.project_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(btrim(file_name)) BETWEEN 1 AND 255),
  content_type text NOT NULL DEFAULT '' CHECK (char_length(content_type) <= 127),
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 0 AND 52428800),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (storage_path <> '')
);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects (id) ON DELETE CASCADE,
  task_id uuid REFERENCES public.tasks (id) ON DELETE SET NULL,
  message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 500),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tasks_project_status_idx
  ON public.tasks (project_id, status);
CREATE INDEX tasks_assigned_to_idx
  ON public.tasks (assigned_to);
CREATE INDEX project_messages_project_created_idx
  ON public.project_messages (project_id, created_at);
CREATE INDEX project_files_project_created_idx
  ON public.project_files (project_id, created_at);
CREATE INDEX notifications_user_created_idx
  ON public.notifications (user_id, created_at DESC);

-- This helper checks the current authenticated user's role without causing
-- recursive project_members RLS checks.
CREATE OR REPLACE FUNCTION public.has_project_role(
  p_project_id uuid,
  p_roles public.project_role[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.project_members AS pm
      WHERE pm.project_id = p_project_id
        AND pm.user_id = auth.uid()
        AND pm.role = ANY (p_roles)
    );
$$;

REVOKE ALL ON FUNCTION public.has_project_role(uuid, public.project_role[])
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_project_role(uuid, public.project_role[])
  TO authenticated;

-- Profiles contain no email address. A user can see their own profile and
-- the names/job titles of people who share one of their projects.
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own and project-member profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.project_members AS other_member
      WHERE other_member.user_id = profiles.id
        AND public.has_project_role(
          other_member.project_id,
          ARRAY['admin', 'manager', 'member']::public.project_role[]
        )
    )
  );

CREATE POLICY "Users can update own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

CREATE POLICY "Project members can view projects"
  ON public.projects
  FOR SELECT
  TO authenticated
  USING (
    public.has_project_role(
      id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

CREATE POLICY "Authenticated users can create projects"
  ON public.projects
  FOR INSERT
  TO authenticated
  WITH CHECK (created_by = auth.uid());

CREATE POLICY "Admins and managers can update projects"
  ON public.projects
  FOR UPDATE
  TO authenticated
  USING (
    public.has_project_role(id, ARRAY['admin', 'manager']::public.project_role[])
  )
  WITH CHECK (
    public.has_project_role(id, ARRAY['admin', 'manager']::public.project_role[])
  );

CREATE POLICY "Admins can delete projects"
  ON public.projects
  FOR DELETE
  TO authenticated
  USING (public.has_project_role(id, ARRAY['admin']::public.project_role[]));

CREATE POLICY "Project members can view project membership"
  ON public.project_members
  FOR SELECT
  TO authenticated
  USING (
    public.has_project_role(
      project_id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

CREATE POLICY "Admins and managers can change permitted member roles"
  ON public.project_members
  FOR UPDATE
  TO authenticated
  USING (
    public.has_project_role(project_id, ARRAY['admin']::public.project_role[])
    OR (
      role <> 'admin'
      AND public.has_project_role(project_id, ARRAY['manager']::public.project_role[])
    )
  )
  WITH CHECK (
    public.has_project_role(project_id, ARRAY['admin']::public.project_role[])
    OR (
      role <> 'admin'
      AND public.has_project_role(project_id, ARRAY['manager']::public.project_role[])
    )
  );

CREATE POLICY "Admins and managers can remove permitted members"
  ON public.project_members
  FOR DELETE
  TO authenticated
  USING (
    public.has_project_role(project_id, ARRAY['admin']::public.project_role[])
    OR (
      role <> 'admin'
      AND public.has_project_role(project_id, ARRAY['manager']::public.project_role[])
    )
  );

CREATE POLICY "Project members can view tasks"
  ON public.tasks
  FOR SELECT
  TO authenticated
  USING (
    public.has_project_role(
      project_id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

CREATE POLICY "Admins and managers can create tasks"
  ON public.tasks
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.has_project_role(
      project_id,
      ARRAY['admin', 'manager']::public.project_role[]
    )
    AND (
      assigned_to IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.project_members AS assignee
        WHERE assignee.project_id = tasks.project_id
          AND assignee.user_id = tasks.assigned_to
      )
    )
  );

CREATE POLICY "Admins and managers or assigned members can update tasks"
  ON public.tasks
  FOR UPDATE
  TO authenticated
  USING (
    public.has_project_role(project_id, ARRAY['admin', 'manager']::public.project_role[])
    OR (
      assigned_to = auth.uid()
      AND public.has_project_role(project_id, ARRAY['member']::public.project_role[])
    )
  )
  WITH CHECK (
    (
      public.has_project_role(project_id, ARRAY['admin', 'manager']::public.project_role[])
      OR (
        assigned_to = auth.uid()
        AND public.has_project_role(project_id, ARRAY['member']::public.project_role[])
      )
    )
    AND (
      assigned_to IS NULL
      OR EXISTS (
        SELECT 1
        FROM public.project_members AS assignee
        WHERE assignee.project_id = tasks.project_id
          AND assignee.user_id = tasks.assigned_to
      )
    )
  );

CREATE POLICY "Admins and managers can delete tasks"
  ON public.tasks
  FOR DELETE
  TO authenticated
  USING (
    public.has_project_role(project_id, ARRAY['admin', 'manager']::public.project_role[])
  );

CREATE POLICY "Project members can read messages"
  ON public.project_messages
  FOR SELECT
  TO authenticated
  USING (
    public.has_project_role(
      project_id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

CREATE POLICY "Project members can send messages as themselves"
  ON public.project_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.has_project_role(
      project_id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

CREATE POLICY "Authors and project managers can delete messages"
  ON public.project_messages
  FOR DELETE
  TO authenticated
  USING (
    author_id = auth.uid()
    OR public.has_project_role(project_id, ARRAY['admin', 'manager']::public.project_role[])
  );

CREATE POLICY "Project members can view shared-file metadata"
  ON public.project_files
  FOR SELECT
  TO authenticated
  USING (
    public.has_project_role(
      project_id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

CREATE POLICY "Members can add metadata for their own project uploads"
  ON public.project_files
  FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND public.has_project_role(
      project_id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
    AND storage_path LIKE project_id::text || '/' || auth.uid()::text || '/%'
  );

CREATE POLICY "Uploaders and project managers can remove file metadata"
  ON public.project_files
  FOR DELETE
  TO authenticated
  USING (
    (
      uploaded_by = auth.uid()
      OR public.has_project_role(project_id, ARRAY['admin', 'manager']::public.project_role[])
    )
    AND public.has_project_role(
      project_id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

CREATE POLICY "Users can read their project notifications"
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.has_project_role(
      project_id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

CREATE POLICY "Users can mark their project notifications as read"
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.has_project_role(
      project_id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    AND public.has_project_role(
      project_id,
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

-- Use explicit grants as well as RLS. Membership creation and notifications
-- are handled by trusted database functions/triggers, not direct client inserts.
REVOKE ALL ON TABLE
  public.profiles,
  public.projects,
  public.project_members,
  public.tasks,
  public.project_messages,
  public.project_files,
  public.notifications
FROM PUBLIC, anon, authenticated;

GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.projects TO authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.project_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.tasks TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.project_messages TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.project_files TO authenticated;
GRANT SELECT ON TABLE public.notifications TO authenticated;
GRANT UPDATE (is_read) ON TABLE public.notifications TO authenticated;
GRANT USAGE ON TYPE
  public.project_role,
  public.task_status,
  public.task_priority
TO authenticated;

-- Keep profile rows in sync with the metadata used by the React auth pages.
CREATE OR REPLACE FUNCTION public.sync_profile_from_auth()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_full_name text;
BEGIN
  v_full_name := left(
    btrim(coalesce(NEW.raw_user_meta_data ->> 'full_name', '')),
    80
  );

  INSERT INTO public.profiles (id, full_name)
  VALUES (NEW.id, v_full_name)
  ON CONFLICT (id) DO UPDATE
    SET full_name = EXCLUDED.full_name,
        updated_at = now();

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_profile_from_auth()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER taskforge_profile_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_from_auth();

CREATE TRIGGER taskforge_profile_metadata_updated
  AFTER UPDATE OF raw_user_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_profile_from_auth();

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.set_updated_at()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER projects_set_updated_at
  BEFORE UPDATE ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER tasks_set_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- RLS controls which task rows can be updated. This trigger adds the
-- column-level rule that shared authenticated table grants cannot express.
CREATE OR REPLACE FUNCTION public.enforce_member_task_status_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF public.has_project_role(
    OLD.project_id,
    ARRAY['admin', 'manager']::public.project_role[]
  ) THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL
     OR OLD.assigned_to IS DISTINCT FROM auth.uid()
     OR NOT public.has_project_role(
       OLD.project_id,
       ARRAY['member']::public.project_role[]
     ) THEN
    RAISE EXCEPTION 'Only an assigned project Member can update this task.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status IS NOT DISTINCT FROM OLD.status
     OR ROW(
       NEW.id,
       NEW.project_id,
       NEW.title,
       NEW.description,
       NEW.assigned_to,
       NEW.created_by,
       NEW.priority,
       NEW.due_date,
       NEW.created_at
     ) IS DISTINCT FROM ROW(
       OLD.id,
       OLD.project_id,
       OLD.title,
       OLD.description,
       OLD.assigned_to,
       OLD.created_by,
       OLD.priority,
       OLD.due_date,
       OLD.created_at
     ) THEN
    RAISE EXCEPTION 'Project Members can only change the status of their assigned tasks.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_member_task_status_only()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER tasks_member_status_only
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_member_task_status_only();

-- Every new project starts with its creator as Admin.
CREATE OR REPLACE FUNCTION public.add_project_creator_as_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.project_members (project_id, user_id, role)
  VALUES (NEW.id, NEW.created_by, 'admin');
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.add_project_creator_as_admin()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER projects_add_creator_as_admin
  AFTER INSERT ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.add_project_creator_as_admin();

-- Project creation derives ownership from the authenticated session. The
-- existing trigger above adds the creator as Admin; this function does not
-- insert a second membership row.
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

-- Membership keys cannot be reassigned, and a project cannot lose its last Admin.
CREATE OR REPLACE FUNCTION public.protect_project_membership()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin_count integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.project_id IS DISTINCT FROM OLD.project_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'A project membership cannot be moved to another project or user.'
        USING ERRCODE = '23514';
    END IF;

    IF OLD.user_id = auth.uid() AND NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'You cannot change your own project role.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF OLD.role = 'admin'
     AND (TG_OP = 'DELETE' OR NEW.role IS DISTINCT FROM 'admin') THEN
    SELECT count(*)
    INTO v_admin_count
    FROM public.project_members AS pm
    WHERE pm.project_id = OLD.project_id
      AND pm.role = 'admin';

    IF v_admin_count <= 1 THEN
      RAISE EXCEPTION 'A project must keep at least one Admin.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_project_membership()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER project_members_protect_membership
  BEFORE UPDATE OR DELETE ON public.project_members
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_project_membership();

-- Adds a registered, email-confirmed user without returning their email or
-- account details. Admins may assign any role; Managers may add Managers/Members.
CREATE OR REPLACE FUNCTION public.add_project_member_by_email(
  p_project_id uuid,
  p_email text,
  p_role public.project_role DEFAULT 'member'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor_is_admin boolean;
  v_target_user_id uuid;
  v_rows_inserted integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.'
      USING ERRCODE = '42501';
  END IF;

  v_actor_is_admin := public.has_project_role(
    p_project_id,
    ARRAY['admin']::public.project_role[]
  );

  IF NOT v_actor_is_admin
     AND NOT public.has_project_role(
       p_project_id,
       ARRAY['manager']::public.project_role[]
     ) THEN
    RAISE EXCEPTION 'You do not have permission to add members to this project.'
      USING ERRCODE = '42501';
  END IF;

  IF p_role IS NULL THEN
    RAISE EXCEPTION 'Choose a valid project role.'
      USING ERRCODE = '22023';
  END IF;

  IF p_role = 'admin' AND NOT v_actor_is_admin THEN
    RAISE EXCEPTION 'Only an Admin can assign the Admin role.'
      USING ERRCODE = '42501';
  END IF;

  IF p_email IS NULL
     OR char_length(btrim(p_email)) > 254
     OR position('@' IN btrim(p_email)) <= 1 THEN
    RAISE EXCEPTION 'Enter a valid email address.'
      USING ERRCODE = '22023';
  END IF;

  SELECT u.id
  INTO v_target_user_id
  FROM auth.users AS u
  WHERE lower(u.email) = lower(btrim(p_email))
    AND u.email_confirmed_at IS NOT NULL
  LIMIT 1;

  IF v_target_user_id IS NULL OR v_target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Could not add that member. Check the email and try again.'
      USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.project_members (project_id, user_id, role)
  VALUES (p_project_id, v_target_user_id, p_role)
  ON CONFLICT (project_id, user_id) DO NOTHING;

  GET DIAGNOSTICS v_rows_inserted = ROW_COUNT;
  IF v_rows_inserted = 0 THEN
    RAISE EXCEPTION 'Could not add that member. Check the email and try again.'
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.add_project_member_by_email(
  uuid,
  text,
  public.project_role
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_project_member_by_email(
  uuid,
  text,
  public.project_role
) TO authenticated;

-- Task assignments and status changes create in-app notifications.
CREATE OR REPLACE FUNCTION public.notify_task_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.assigned_to IS NOT NULL THEN
      INSERT INTO public.notifications (user_id, project_id, task_id, message)
      VALUES (
        NEW.assigned_to,
        NEW.project_id,
        NEW.id,
        'You were assigned: ' || left(NEW.title, 450)
      );
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
     AND NEW.assigned_to IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, project_id, task_id, message)
    VALUES (
      NEW.assigned_to,
      NEW.project_id,
      NEW.id,
      'You were assigned: ' || left(NEW.title, 450)
    );
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.notifications (user_id, project_id, task_id, message)
    SELECT
      pm.user_id,
      NEW.project_id,
      NEW.id,
      'Task status updated: ' || left(NEW.title, 450)
    FROM public.project_members AS pm
    WHERE pm.project_id = NEW.project_id
      AND pm.user_id IS DISTINCT FROM auth.uid();
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_task_changes()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER tasks_create_notifications
  AFTER INSERT OR UPDATE OF assigned_to, status ON public.tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_task_changes();

CREATE OR REPLACE FUNCTION public.notify_project_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name
     OR NEW.description IS DISTINCT FROM OLD.description
     OR NEW.deadline IS DISTINCT FROM OLD.deadline THEN
    INSERT INTO public.notifications (user_id, project_id, message)
    SELECT
      pm.user_id,
      NEW.id,
      'Project updated: ' || left(NEW.name, 450)
    FROM public.project_members AS pm
    WHERE pm.project_id = NEW.id
      AND pm.user_id IS DISTINCT FROM auth.uid();
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_project_changes()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER projects_create_notifications
  AFTER UPDATE OF name, description, deadline ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_project_changes();

-- Storage object names must use: <project UUID>/<uploader UUID>/<unique filename>.
CREATE OR REPLACE FUNCTION public.project_id_from_storage_path(p_name text)
RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  v_project_folder text;
BEGIN
  v_project_folder := (storage.foldername(p_name))[1];

  IF v_project_folder IS NULL
     OR v_project_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN NULL;
  END IF;

  RETURN v_project_folder::uuid;
END;
$$;

REVOKE ALL ON FUNCTION public.project_id_from_storage_path(text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_id_from_storage_path(text)
  TO authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('taskforge-files', 'taskforge-files', false, 52428800)
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = 52428800;

CREATE POLICY "Project members can download shared files"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'taskforge-files'
    AND public.has_project_role(
      public.project_id_from_storage_path(name),
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

CREATE POLICY "Members can upload to their project folder"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'taskforge-files'
    AND public.has_project_role(
      public.project_id_from_storage_path(name),
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
    AND (storage.foldername(name))[2] = auth.uid()::text
  );

CREATE POLICY "Uploaders and project managers can delete shared files"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'taskforge-files'
    AND (
      (storage.foldername(name))[2] = auth.uid()::text
      OR public.has_project_role(
        public.project_id_from_storage_path(name),
        ARRAY['admin', 'manager']::public.project_role[]
      )
    )
    AND public.has_project_role(
      public.project_id_from_storage_path(name),
      ARRAY['admin', 'manager', 'member']::public.project_role[]
    )
  );

-- Realtime is limited to project data and collaboration tables. RLS above
-- continues to determine which authenticated users can receive each row.
DO $$
DECLARE
  v_table_name text;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication
    WHERE pubname = 'supabase_realtime'
  ) THEN
    RAISE EXCEPTION 'The supabase_realtime publication is missing.';
  END IF;

  FOREACH v_table_name IN ARRAY ARRAY[
    'projects',
    'project_members',
    'tasks',
    'project_messages',
    'project_files',
    'notifications'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table_name
    ) THEN
      EXECUTE format(
        'ALTER PUBLICATION %I ADD TABLE public.%I',
        'supabase_realtime',
        v_table_name
      );
    END IF;
  END LOOP;
END;
$$;
