-- The SCP data names tales and group pieces as their web pages do, "Alma Mater - SCP Foundation".
-- They are read without it now; this puts right the ones that are here already. What they are known
-- by (their key, and the name their paper is cut from) stays.
update public.cr_catalogue
   set title = regexp_replace(title, '\s+[-–—]\s+SCP Foundation\s*$', '')
 where kind in ('scp', 'tale', 'group') and title ~ '\S\s+[-–—]\s+SCP Foundation\s*$';
update public.cr_items
   set title = regexp_replace(title, '\s+[-–—]\s+SCP Foundation\s*$', '')
 where kind in ('scp', 'tale', 'group') and title ~ '\S\s+[-–—]\s+SCP Foundation\s*$';
