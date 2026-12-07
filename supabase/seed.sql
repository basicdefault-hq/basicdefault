-- Starting requests so the board isn't empty on day one.
-- PLACEHOLDERS: swap these for what you actually plan to build before going live.
insert into public.requests (title, details, status) values
  ('Apple Watch app', 'Start a stick from your wrist and feel a tap when it burns out.', 'considering'),
  ('Sync saved timers over iCloud', 'Set up a routine on one device and have it on the others.', 'considering'),
  ('More sounds for when a timer ends', 'Something besides the singing bowl.', 'considering'),
  ('iPad layout', 'Use the bigger screen for the burn and the saved timers side by side.', 'planned'),
  ('Pull to set the time', 'Drag the stick out to set how long it burns.', 'shipped');

update public.requests set shipped_in = '2.0' where status = 'shipped';

-- Ideas board: what to make next. PLACEHOLDERS too: swap in your own.
insert into public.requests (title, details, status, board) values
  ('A plant-watering reminder that isn’t a nag', 'Knows which plants are thirsty, and leaves the rest alone.', 'considering', 'ideas'),
  ('A packing list that learns your trips', 'Weekend, work trip, beach. It remembers what you always forget.', 'considering', 'ideas'),
  ('A tiny journal for one line a day', 'Open, write a sentence, close. A year later it reads like a book.', 'considering', 'ideas');
