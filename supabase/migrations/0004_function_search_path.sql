-- Pin search_path on app functions (Supabase security advisor 0011). Already applied to production.
alter function app.freeze_published_rules() set search_path = pg_catalog, app;
alter function app.quotes_immutable() set search_path = pg_catalog, app;
alter function app.sku_consistency() set search_path = pg_catalog, app;
alter function app.inventory_consistency() set search_path = pg_catalog, app;
alter function app.round_to_x9(int) set search_path = pg_catalog, app;
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = 'is_verification' loop
    execute format('alter function %s set search_path = pg_catalog, app', f);
  end loop;
end $$;
