# Requests and ideas: backend

Two boards share one sign-in and one script (`/board.js`):

- `/senko-timer/requests/`: features for Senko Timer (`board = 'senko'`)
- `/ideas/`: ideas for new apps, with replies (`board = 'ideas'`)

This folder is their database: two migrations, starting posts, and the
sign-in email.

Until `board.js` has a real project address and key, both boards run on
email: the form opens a filled-in email to hello@basicdefault.com, and the
list on each page comes from its `<script id="planned">` block, which you
keep up to date by hand. Add `?mode=email` to try that locally.

When you switch to the database, also put the voting wording back on the
pages: the Ideas lede and step 2, the Senko requests lede, and the home
page's "What should I build next?" panel (see the commit that added email
mode for the old text).

## Go live

1. **Create a Supabase project** (free tier) called `basicdefault`, in us-east-1.
2. **Load the schema:**
   ```
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
3. **Add the starting posts.** Edit `seed.sql` first (all eight in it are
   placeholders, on both boards), then paste it into the dashboard's SQL editor.
4. **Auth settings** (Authentication in the dashboard):
   - URL configuration: Site URL `https://basicdefault.com/ideas/`, and
     under Redirect URLs both `https://basicdefault.com/ideas/` and
     `https://basicdefault.com/senko-timer/requests/`.
   - Emails › Magic link: subject `Your basicDEFAULT sign-in code: {{ .Token }}`,
     body from `templates/magic_link.html`.
   - Emails › SMTP: connect a sender such as Resend with
     `hello@basicdefault.com`. Supabase's built-in sender only allows a
     couple of emails an hour, which won't hold up once people use the page.
5. **Point the page at it:** in `board.js`, replace
   `YOUR-PROJECT-REF` and `YOUR-PUBLISHABLE-KEY` (Project settings › API keys).
   The publishable key is meant to be public.

## Running it

- **New requests** arrive with status `review` and only their author sees
  them. In Table editor › requests, set `status` to `considering` or
  `planned` to put one on the board, or `declined` to hide it.
- **When something ships**, set `status` to `shipped` and `shipped_in` to the
  version, e.g. `2.1`. Then email the people who asked for it:
  ```sql
  select u.email
  from votes v
  join auth.users u on u.id = v.user_id
  where v.request_id = <id>;
  ```
- **Replies** show up straight away. To hide one, set `comments.hidden` to
  true. So your own replies are labelled "Jeff", sign in once on the page,
  then run:
  ```sql
  insert into owners select id from auth.users where email = '<your email>';
  ```
- **Merging duplicates:** move the votes over, then decline the copy.
  ```sql
  insert into votes (request_id, user_id)
    select <keep>, user_id from votes where request_id = <dupe>
    on conflict do nothing;
  update requests set status = 'declined' where id = <dupe>;
  ```

## Locally

`npx supabase start` runs it in Docker (ports 553xx, so it doesn't clash
with passport). Serve the site on `http://127.0.0.1:8787`, and the page
switches to the local database by itself. Sign-in emails land in Mailpit at
http://127.0.0.1:55324.
