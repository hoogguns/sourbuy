-- "Fresh offers" on the home page (app/api/recent-quotes). A quote can be kept out of it with hide_from_feed:
-- Brandon's own quotes are hidden automatically (admin or helper key, see app/api/quote), and any quote can be
-- hidden or shown again from its admin page.
--
-- Every quote that exists when this first runs was made while the site was being built and tested, so all of
-- them start hidden. Safe to run more than once: the hiding only happens the first time, when the column is added.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'app' and table_name = 'quotes' and column_name = 'hide_from_feed') then
    alter table app.quotes add column hide_from_feed boolean not null default false;
    update app.quotes set hide_from_feed = true;
  end if;
end $$;

create index if not exists quotes_feed_idx on app.quotes (created_at desc) where not hide_from_feed and standard_offer_cents is not null;
