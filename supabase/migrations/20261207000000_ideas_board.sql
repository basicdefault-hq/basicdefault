-- A second board for ideas for new apps, and replies so people can build on
-- each other's ideas. Same sign-in, same rules: the page only calls functions.
--
--   list_requests(board)          anyone: a board ('senko' or 'ideas')
--   submit_request(title, .., board)
--   list_comments(request)        anyone: replies on a request
--   add_comment(request, body)    signed in: shows straight away, you can hide it
--   delete_comment(id)            signed in: take back your own reply
--
-- Replies are posted without review so a conversation can happen. To hide one,
-- set comments.hidden = true. Your own replies show as "Jeff" once your user
-- id is in public.owners.

alter table public.requests
  add column board text not null default 'senko' check (board in ('senko', 'ideas'));
create index requests_board_idx on public.requests (board, status);

create table public.owners (
  user_id uuid primary key references auth.users on delete cascade
);

create table public.comments (
  id          bigint generated always as identity primary key,
  request_id  bigint not null references public.requests on delete cascade,
  author      uuid references auth.users on delete cascade,  -- forget_me removes their replies
  body        text not null check (char_length(body) between 2 and 600),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now()
);
create index comments_request_idx on public.comments (request_id, created_at);
create index comments_author_idx on public.comments (author);

alter table public.owners enable row level security;
alter table public.comments enable row level security;
revoke all on public.owners, public.comments from anon, authenticated;


-- Is this request on show to the current visitor?
create function public.request_visible(p_request bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.requests r
    where r.id = p_request
      and (r.status in ('considering', 'planned', 'shipped')
           or (r.status = 'review' and r.author = auth.uid()))
  );
$$;
revoke all on function public.request_visible(bigint) from public;


drop function public.list_requests();
create function public.list_requests(p_board text default 'senko')
returns table (
  id bigint,
  title text,
  details text,
  status public.request_status,
  shipped_in text,
  votes bigint,
  voted boolean,
  mine boolean,
  comments bigint,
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
    (select count(*) from public.comments c where c.request_id = r.id and not c.hidden),
    r.created_at
  from public.requests r
  where r.board = p_board
    and (r.status in ('considering', 'planned', 'shipped')
         or (r.status = 'review' and r.author = auth.uid()))
  order by r.created_at;
$$;


drop function public.submit_request(text, text);
create function public.submit_request(p_title text, p_details text default '', p_board text default 'senko')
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
  if p_board not in ('senko', 'ideas') then
    raise exception 'Unknown board' using errcode = '22023';
  end if;
  if char_length(t) < 4 then
    raise exception 'Give it a slightly longer title' using errcode = '22023';
  end if;
  if char_length(t) > 90 or char_length(d) > 1000 then
    raise exception 'That is a bit long' using errcode = '22023';
  end if;
  if (select count(*) from public.requests
      where author = uid and status = 'review') >= 3 then
    raise exception 'You have 3 waiting for review already' using errcode = '53400';
  end if;
  if (select count(*) from public.requests
      where author = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'That is plenty for today. Try again tomorrow' using errcode = '53400';
  end if;

  insert into public.requests (title, details, author, board)
  values (t, d, uid, p_board)
  returning id into new_id;

  insert into public.votes (request_id, user_id) values (new_id, uid);
  return new_id;
end;
$$;


create function public.list_comments(p_request bigint)
returns table (
  id bigint,
  body text,
  mine boolean,
  by_owner boolean,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id, c.body,
    c.author is not null and c.author = auth.uid(),
    exists (select 1 from public.owners o where o.user_id = c.author),
    c.created_at
  from public.comments c
  where c.request_id = p_request
    and not c.hidden
    and public.request_visible(p_request)
  order by c.created_at;
$$;


create function public.add_comment(p_request bigint, p_body text)
returns bigint
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  b text := btrim(coalesce(p_body, ''));
  new_id bigint;
begin
  if uid is null then
    raise exception 'Sign in first' using errcode = '28000';
  end if;
  if not public.request_visible(p_request) then
    raise exception 'That one isn''t open for replies' using errcode = '22023';
  end if;
  if char_length(b) < 2 then
    raise exception 'Write a little more first' using errcode = '22023';
  end if;
  if char_length(b) > 600 then
    raise exception 'That is a bit long' using errcode = '22023';
  end if;
  if (select count(*) from public.comments
      where author = uid and created_at > now() - interval '1 day') >= 20 then
    raise exception 'That is plenty for today. Try again tomorrow' using errcode = '53400';
  end if;

  insert into public.comments (request_id, author, body)
  values (p_request, uid, b)
  returning id into new_id;
  return new_id;
end;
$$;


create function public.delete_comment(p_id bigint)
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
  delete from public.comments where id = p_id and author = auth.uid();
end;
$$;


revoke all on function public.list_requests(text) from public;
revoke all on function public.submit_request(text, text, text) from public;
revoke all on function public.list_comments(bigint) from public;
revoke all on function public.add_comment(bigint, text) from public;
revoke all on function public.delete_comment(bigint) from public;

grant execute on function public.list_requests(text) to anon, authenticated;
grant execute on function public.list_comments(bigint) to anon, authenticated;
grant execute on function public.submit_request(text, text, text) to authenticated;
grant execute on function public.add_comment(bigint, text) to authenticated;
grant execute on function public.delete_comment(bigint) to authenticated;
