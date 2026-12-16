-- Utkast och publicera. Kör i Supabase SQL Editor.
-- sites.content är kundens arbetskopia (det redigeraren ändrar). I läget
-- "draft" visas i stället sites.live_content för besökarna, och kunden
-- publicerar ändringarna när de är klara. I läget "direct" (standard, som
-- innan) visas content direkt och live_content används inte.
alter table sites add column if not exists live_content jsonb;
alter table sites add column if not exists publish_mode text not null default 'direct';
alter table sites drop constraint if exists sites_publish_mode_check;
alter table sites add constraint sites_publish_mode_check check (publish_mode in ('direct', 'draft'));
