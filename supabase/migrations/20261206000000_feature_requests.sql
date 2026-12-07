-- Senko Timer feature requests: people confirm their email to post and vote.
--
-- The page never touches the tables directly. Everything goes through four
-- functions, so the public key can only do what they allow:
--   list_requests()            anyone: the board, with vote counts
--   submit_request(title, ..)  signed in: a new request, waiting for review
--   toggle_vote(id)            signed in: vote or take a vote back
--   forget_me()                signed in: delete my email and my votes
-- Emails live in auth.users and are never returned by any of them.

create type public.request_status as enum (
  'review',       -- new, only its author sees it
  'considering',
  'planned',
  'shipped',
  'declined'      -- hidden from the board
);

create table public.requests (
  id          bigint generated always as identity primary key,
  title       text not null check (char_length(title) between 4 and 90),
  details     text not null default '' check (char_length(details) <= 1000),
  status      public.request_status not null default 'review',
  shipped_in  text check (char_length(shipped_in) <= 20),  -- e.g. '2.1'
  author      uuid references auth.users on delete set null,
  created_at  timestamptz not null default now()
);

create table public.votes (
  request_id  bigint not null references public.requests on delete cascade,
  user_id     uuid not null references auth.users on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (request_id, user_id)
);

create index votes_user_idx on public.votes (user_id);
create index requests_author_idx on public.requests (author);

-- Deny everything to the public roles; the functions below run as the owner.
alter table public.requests enable row level security;
alter table public.votes enable row level security;
revoke all on public.requests, public.votes from anon, authenticated;


create function public.list_requests()
returns table (
  id bigint,
  title text,
  details text,
  status public.request_status,
  shipped_in text,
  votes bigint,
  voted boolean,
  mine boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id, r.title, r.details, r.status, r.shipped_in,
    (select count(*) from public.votes v where v.request_id = r.id),
    exists (select 1 from public.votes v where v.request_id = r.id and v.user_id = auth.uid()),
    r.author is not null and r.author = auth.uid(),
    r.created_at
  from public.requests r
  where r.status in ('considering', 'planned', 'shipped')
     or (r.status = 'review' and r.author = auth.uid())
  order by r.created_at;
$$;


create function public.submit_request(p_title text, p_details text default '')
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  t text := btrim(regexp_replace(coalesce(p_title, ''), '\s+', ' ', 'g'));
  d text := btrim(coalesce(p_details, ''));
  new_id bigint;
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if char_length(t) < 4 then
    raise exception 'Give it a slightly longer title' using errcode = '22023';
  end if;
  if char_length(t) > 90 or char_length(d) > 1000 then
    raise exception 'That is a bit long' using errcode = '22023';
  end if;
  if (select count(*) from public.requests
      where author = uid and status = 'review') >= 3 then
    raise exception 'You have 3 requests waiting for review already' using errcode = '53400';
  end if;
  if (select count(*) from public.requests
      where author = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'That is plenty for today. Try again tomorrow' using errcode = '53400';
  end if;

  insert into public.requests (title, details, author)
  values (t, d, uid)
  returning id into new_id;

  -- Your own request starts with your vote.
  insert into public.votes (request_id, user_id) values (new_id, uid);
  return new_id;
end;
$$;


create function public.toggle_vote(p_request bigint)
returns table (votes bigint, voted boolean)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if not exists (select 1 from public.requests r
                 where r.id = p_request and r.status in ('considering', 'planned')) then
    raise exception 'Voting is closed on this one' using errcode = '22023';
  end if;

  delete from public.votes v where v.request_id = p_request and v.user_id = uid;
  if not found then
    insert into public.votes (request_id, user_id) values (p_request, uid);
  end if;

  return query
    select (select count(*) from public.votes v where v.request_id = p_request),
           exists (select 1 from public.votes v where v.request_id = p_request and v.user_id = uid);
end;
$$;


-- Deletes the person's sign-in (their email) and their votes. Requests they
-- wrote stay on the board without an author.
create function public.forget_me()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;


revoke all on function public.list_requests() from public;
revoke all on function public.submit_request(text, text) from public;
revoke all on function public.toggle_vote(bigint) from public;
revoke all on function public.forget_me() from public;

grant execute on function public.list_requests() to anon, authenticated;
grant execute on function public.submit_request(text, text) to authenticated;
grant execute on function public.toggle_vote(bigint) to authenticated;
grant execute on function public.forget_me() to authenticated;
