-- Creator Corrupt, onderdeel 18: in Beheer > Bestanden ook afbeeldingen (PNG en JPG) uploaden.
-- Voer dit één keer uit in Supabase > SQL Editor, na onderdeel 15.

update storage.buckets set allowed_mime_types = array[
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/pdf',
  'text/csv',
  'text/plain',
  'application/octet-stream',
  'image/png',
  'image/jpeg'
]
where id = 'bestanden';
