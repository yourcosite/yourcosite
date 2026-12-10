-- ============================================================
-- UTÖKAD STATISTIK
-- Två nya fält på varje sidvisning, båda utan något besökar-id:
--   device   = "desktop", "mobile" eller "tablet" (härleds ur webbläsarens
--              typ, själva user-agent-texten sparas inte)
--   campaign = utm_source (och ev. utm_campaign) från länken, t.ex. en
--              Facebook- eller nyhetsbrevslänk
-- Koden fungerar även innan den här körs (fälten hoppas då över).
-- Kör i Supabase SQL Editor.
-- ============================================================
alter table site_pageviews add column if not exists device text;
alter table site_pageviews add column if not exists campaign text;
