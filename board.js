// Request boards (Senko Timer features, and ideas for new apps), backed by Supabase.
// Sign-in is an emailed link or 6-digit code (no password). The page only
// calls four database functions; see supabase/migrations for what they allow.
(function () {
  "use strict";

  var local = location.hostname === "127.0.0.1" || location.hostname === "localhost";
  // The publishable key is meant to be public: it can only call the four functions.
  var CONFIG = local
    ? { url: "http://127.0.0.1:55321", key: "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH" }
    : { url: "https://YOUR-PROJECT-REF.supabase.co", key: "YOUR-PUBLISHABLE-KEY" };
  var READY = CONFIG.url.indexOf("YOUR-") === -1;
  // Until the database is connected, the boards run on email: the form opens a
  // filled-in email, and the list comes from the page's #planned block.
  // Add ?mode=email to try this locally.
  var EMAIL = !READY || /[?&]mode=email\b/.test(location.search);
  var INBOX = "hello@basicdefault.com";
  var STORE = "senko-requests-session";  // one sign-in for both boards
  var BOARD = document.getElementById("board").dataset.board || "senko";
  var TEXT = {
    senko: {
      labels: { review: "Waiting for review", considering: "Considering", planned: "Planned", shipped: "Shipped" },
      shippedIn: "Shipped in ",
      empty: "Nothing asked for yet. Be the first.",
      vote: "Vote for ",
      unvote: "Remove your vote for ",
      posted: "Thanks. It’s at the top of the list for you now, and everyone sees it once I’ve read it.",
      subject: "Senko Timer feature request: ",
      signInToVote: "Sign in to vote. It takes a minute."
    },
    ideas: {
      labels: { review: "Waiting for review", considering: "Thinking about it", planned: "Making it", shipped: "Made it" },
      shippedIn: "Made it: ",
      empty: "No ideas yet. Pitch the first one.",
      vote: "I’d use this: ",
      unvote: "Take back I’d use this: ",
      posted: "Thanks for the pitch. You can see it now, and everyone else will once I’ve read it.",
      subject: "App idea: ",
      signInToVote: "Sign in to back an idea. It takes a minute."
    }
  }[BOARD];
  var RETURN_TO = location.origin + location.pathname;

  var $ = function (id) { return document.getElementById(id); };
  var els = {
    status: $("board-status"), open: $("open-list"), shipped: $("shipped-list"), shippedTitle: $("shipped-title"),
    signin: $("signin"), code: $("code"), ask: $("ask"), account: $("account"),
    email: $("email"), otp: $("otp"), sentTo: $("sent-to"), accountEmail: $("account-email"),
    title: $("title"), details: $("details"), similar: $("similar")
  };
  var requests = [];
  var sort = "votes";
  var pendingEmail = "";
  var order = [];  // ids in display order, so voting doesn't move rows under the pointer

  // ---------- session ----------

  function readSession() {
    try { return JSON.parse(localStorage.getItem(STORE)); } catch (e) { return null; }
  }
  function saveSession(data) {
    var s = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: data.expires_at ? Number(data.expires_at) : Math.floor(Date.now() / 1000) + Number(data.expires_in || 3600),
      email: (data.user && data.user.email) || claim(data.access_token, "email") || ""
    };
    localStorage.setItem(STORE, JSON.stringify(s));
    return s;
  }
  function clearSession() { localStorage.removeItem(STORE); }
  function claim(token, name) {
    try {
      var part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(decodeURIComponent(escape(atob(part))))[name];
    } catch (e) { return null; }
  }

  // Returns a fresh access token, or null when signed out.
  function token() {
    var s = readSession();
    if (!s) return Promise.resolve(null);
    if (s.expires_at - 60 > Date.now() / 1000) return Promise.resolve(s.access_token);
    return auth("token?grant_type=refresh_token", { refresh_token: s.refresh_token })
      .then(function (data) { return saveSession(data).access_token; })
      .catch(function () { clearSession(); return null; });
  }

  // ---------- network ----------

  function call(path, body, bearer) {
    var headers = { apikey: CONFIG.key, "Content-Type": "application/json" };
    if (bearer) headers.Authorization = "Bearer " + bearer;
    return fetch(CONFIG.url + path, { method: "POST", headers: headers, body: JSON.stringify(body || {}) })
      .then(function (res) {
        return res.text().then(function (text) {
          var data = text ? JSON.parse(text) : null;
          if (!res.ok) {
            var msg = (data && (data.message || data.msg || data.error_description)) || "Something went wrong. Try again.";
            var err = new Error(msg);
            err.status = res.status;
            throw err;
          }
          return data;
        });
      });
  }
  function auth(path, body, bearer) { return call("/auth/v1/" + path, body, bearer); }
  function rpc(name, args) {
    return token().then(function (t) { return call("/rest/v1/rpc/" + name, args, t); });
  }

  // ---------- board ----------

  function load() {
    return rpc("list_requests", { p_board: BOARD }).then(function (rows) {
      requests = rows || [];
      render(true);
    }).catch(function () {
      els.status.textContent = "Couldn’t load requests. Refresh to try again.";
    });
  }

  function render(resort) {
    var open = requests.filter(function (r) { return r.status !== "shipped"; });
    var shipped = requests.filter(function (r) { return r.status === "shipped"; });
    if (!resort && order.length) {
      open.sort(function (a, b) { return rank(a) - rank(b); });
      fill(els.open, open);
      fill(els.shipped, shipped);
      return;
    }
    open.sort(function (a, b) {
      if (a.status === "review" && b.status !== "review") return -1;
      if (b.status === "review" && a.status !== "review") return 1;
      if (sort === "votes" && b.votes !== a.votes) return b.votes - a.votes;
      return new Date(b.created_at) - new Date(a.created_at);
    });
    shipped.sort(function (a, b) { return new Date(b.created_at) - new Date(a.created_at); });
    order = open.map(function (r) { return r.id; });

    fill(els.open, open);
    fill(els.shipped, shipped);
    els.shippedTitle.hidden = !shipped.length;
    els.status.textContent = open.length ? "" : TEXT.empty;
    els.status.hidden = !!open.length;
  }

  // Re-render without moving rows, and keep focus on the button that was pressed.
  function redraw(id) {
    var had = document.activeElement && document.activeElement.dataset && document.activeElement.dataset.id == id;
    render(false);
    if (had) {
      var b = document.querySelector('.vote[data-id="' + id + '"]');
      if (b) b.focus({ preventScroll: true });
    }
  }

  function rank(r) {
    var i = order.indexOf(r.id);
    return i === -1 ? -1 : i;  // new ones go first
  }

  var LABELS = TEXT.labels;
  var openThreads = {};  // request id -> true while its replies are showing

  function fill(list, rows) {
    list.textContent = "";
    rows.forEach(function (r) {
      var li = document.createElement("li");
      li.className = "req" + (r.status === "review" ? " req--review" : "");

      var vote = document.createElement("button");
      vote.type = "button";
      vote.className = "vote";
      vote.dataset.id = r.id;
      vote.setAttribute("aria-pressed", r.voted ? "true" : "false");
      vote.disabled = r.status === "shipped" || r.status === "review";
      vote.setAttribute("aria-label", (r.voted ? TEXT.unvote : TEXT.vote) + r.title + ", " + r.votes + (r.votes === 1 ? " vote" : " votes"));
      vote.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3 14 11H2Z"/></svg>';
      var count = document.createElement("span");
      count.textContent = r.votes;
      vote.appendChild(count);
      vote.addEventListener("click", function () { toggle(r, vote); });

      var body = document.createElement("div");
      body.className = "req-body";
      var h = document.createElement("h3");
      h.textContent = r.title;
      body.appendChild(h);
      if (r.details) {
        var p = document.createElement("p");
        p.textContent = r.details;
        body.appendChild(p);
      }
      var meta = document.createElement("p");
      meta.className = "req-meta";
      var tag = document.createElement("span");
      tag.className = "tag tag--" + r.status;
      tag.textContent = r.status === "shipped" && r.shipped_in ? TEXT.shippedIn + r.shipped_in : LABELS[r.status];
      meta.appendChild(tag);
      if (r.mine) {
        var mine = document.createElement("span");
        mine.textContent = "You asked for this";
        meta.appendChild(mine);
      }
      if (r.status !== "review") {
        var talk = document.createElement("button");
        talk.type = "button";
        talk.className = "text-button talk";
        talk.setAttribute("aria-expanded", openThreads[r.id] ? "true" : "false");
        talk.textContent = r.comments ? r.comments + (r.comments === 1 ? " reply" : " replies") : "Reply";
        talk.addEventListener("click", function () { toggleThread(r, li, talk); });
        meta.appendChild(talk);
      }
      body.appendChild(meta);
      if (openThreads[r.id]) showThread(r, body);

      li.appendChild(vote);
      li.appendChild(body);
      list.appendChild(li);
    });
  }

  function toggle(r, button) {
    if (!readSession()) {
      els.signin.scrollIntoView({ behavior: "smooth", block: "center" });
      els.email.focus({ preventScroll: true });
      $("signin-message").textContent = TEXT.signInToVote;
      return;
    }
    // Show it straight away, then settle on what the server says.
    r.voted = !r.voted;
    r.votes += r.voted ? 1 : -1;
    redraw(r.id);
    rpc("toggle_vote", { p_request: r.id }).then(function (rows) {
      var res = rows && rows[0];
      if (res) { r.votes = res.votes; r.voted = res.voted; redraw(r.id); }
    }).catch(function (err) {
      r.voted = !r.voted;
      r.votes += r.voted ? 1 : -1;
      redraw(r.id);
      if (err.status === 401) { clearSession(); showAccount(); }
      els.status.hidden = false;
      els.status.textContent = err.message;
    });
  }

  // ---------- account ----------

  function showAccount() {
    var s = readSession();
    els.signin.hidden = !!s || !!pendingEmail;
    els.code.hidden = !!s || !pendingEmail;
    els.ask.hidden = !s;
    els.account.hidden = !s;
    if (s) els.accountEmail.textContent = s.email;
    if (pendingEmail) els.sentTo.textContent = pendingEmail;
  }

  els.signin.addEventListener("submit", function (e) {
    e.preventDefault();
    var email = els.email.value.trim();
    var msg = $("signin-message");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = "That email doesn’t look right."; return; }
    busy(els.signin, true);
    msg.textContent = "";
    auth("otp?redirect_to=" + encodeURIComponent(RETURN_TO), { email: email, create_user: true })
      .then(function () {
        pendingEmail = email;
        sessionStorage.setItem(STORE + "-pending", email);
        showAccount();
        els.otp.focus();
      })
      .catch(function (err) {
        msg.textContent = err.status === 429
          ? "Too many emails just now. Wait a minute and try again."
          : err.message;
      })
      .then(function () { busy(els.signin, false); });
  });

  els.code.addEventListener("submit", function (e) {
    e.preventDefault();
    var code = els.otp.value.replace(/\D/g, "");
    var msg = $("code-message");
    if (code.length < 6) { msg.textContent = "Type the 6-digit code from the email."; return; }
    busy(els.code, true);
    auth("verify", { type: "email", email: pendingEmail, token: code })
      .then(signedIn)
      .catch(function () { msg.textContent = "That code didn’t work. Check it, or send a new one."; })
      .then(function () { busy(els.code, false); });
  });

  $("other-email").addEventListener("click", function () {
    pendingEmail = "";
    sessionStorage.removeItem(STORE + "-pending");
    els.otp.value = "";
    $("code-message").textContent = "";
    showAccount();
    els.email.focus();
  });

  function signedIn(data) {
    saveSession(data);
    pendingEmail = "";
    sessionStorage.removeItem(STORE + "-pending");
    els.otp.value = "";
    showAccount();
    load();
  }

  $("sign-out").addEventListener("click", function () {
    token().then(function (t) { if (t) auth("logout", {}, t).catch(function () {}); });
    clearSession();
    showAccount();
    load();
  });

  $("forget").addEventListener("click", function () {
    if (!confirm("Delete your email, votes and replies? What you posted stays up, without your name on it.")) return;
    rpc("forget_me").then(function () {
      clearSession();
      showAccount();
      load();
      $("signin-message").textContent = "Done. Your email, votes and replies are gone.";
    }).catch(function (err) { alert(err.message); });
  });

  // ---------- asking ----------

  els.ask.addEventListener("submit", function (e) {
    e.preventDefault();
    var msg = $("ask-message");
    var title = els.title.value.trim();
    if (title.length < 4) { msg.textContent = "Give it a short title first."; return; }
    if (EMAIL) {
      var body = els.details.value.trim();
      window.location.href = "mailto:" + INBOX +
        "?subject=" + encodeURIComponent(TEXT.subject + title) +
        (body ? "&body=" + encodeURIComponent(body) : "");
      msg.textContent = "Your email app should open with this filled in. If it doesn’t, write to " + INBOX + ".";
      return;
    }
    busy(els.ask, true);
    rpc("submit_request", { p_title: title, p_details: els.details.value.trim(), p_board: BOARD })
      .then(function () {
        els.ask.reset();
        els.similar.hidden = true;
        msg.textContent = TEXT.posted;
        return load();
      })
      .catch(function (err) {
        if (err.status === 401) { clearSession(); showAccount(); }
        msg.textContent = err.message;
      })
      .then(function () { busy(els.ask, false); });
  });

  // Point at a request that already exists before someone posts it twice.
  var STOP = ["with", "that", "this", "when", "then", "than", "from", "have", "would", "could", "should", "there", "their", "about", "into", "onto", "your", "what", "which", "also", "just", "some", "timer", "timers", "senko", "make", "more", "want", "like", "able", "option", "please", "feature", "something", "besides", "thing", "things", "using", "every"];
  function words(s) {
    return (s.toLowerCase().match(/[a-z0-9]{4,}/g) || []).filter(function (w) { return STOP.indexOf(w) === -1; });
  }
  els.title.addEventListener("input", function () {
    var mine = words(els.title.value);
    if (mine.length === 0) { els.similar.hidden = true; return; }
    var best = null, bestScore = 0;
    requests.forEach(function (r) {
      var theirs = words(r.title);
      var score = mine.filter(function (w) {
        return theirs.some(function (t) { return t === w || (w.length > 4 && t.indexOf(w.slice(0, 5)) === 0); });
      }).length;
      if (score > bestScore) { best = r; bestScore = score; }
    });
    if (best && bestScore >= Math.min(2, words(best.title).length)) {
      els.similar.textContent = "Already asked: “" + best.title + "”. If it’s the same thing, vote for it instead.";
      els.similar.hidden = false;
    } else {
      els.similar.hidden = true;
    }
  });

  // ---------- replies ----------

  function toggleThread(r, li, button) {
    if (openThreads[r.id]) {
      delete openThreads[r.id];
      var t = li.querySelector(".thread");
      if (t) t.remove();
      button.setAttribute("aria-expanded", "false");
      return;
    }
    openThreads[r.id] = true;
    button.setAttribute("aria-expanded", "true");
    showThread(r, li.querySelector(".req-body"));
  }

  function showThread(r, body) {
    var box = document.createElement("div");
    box.className = "thread";
    var list = document.createElement("ol");
    list.className = "thread-list";
    box.appendChild(list);

    if (readSession()) {
      var form = document.createElement("form");
      form.className = "thread-form";
      form.noValidate = true;
      var label = document.createElement("label");
      label.className = "visually-hidden";
      label.htmlFor = "reply-" + r.id;
      label.textContent = "Your reply";
      var area = document.createElement("textarea");
      area.id = "reply-" + r.id;
      area.maxLength = 600;
      area.rows = 2;
      area.placeholder = BOARD === "ideas" ? "How would you use it? What would make it better?" : "Add to this";
      var send = document.createElement("button");
      send.type = "submit";
      send.className = "text-button";
      send.textContent = "Post reply";
      var note = document.createElement("p");
      note.className = "hint";
      note.setAttribute("role", "status");
      form.appendChild(label);
      form.appendChild(area);
      form.appendChild(send);
      form.appendChild(note);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var text = area.value.trim();
        if (text.length < 2) { note.textContent = "Write a little more first."; return; }
        busy(form, true);
        rpc("add_comment", { p_request: r.id, p_body: text })
          .then(function () {
            area.value = "";
            note.textContent = "";
            r.comments += 1;
            updateTalk(r);
            return fillThread(r, list);
          })
          .catch(function (err) {
            if (err.status === 401) { clearSession(); showAccount(); }
            note.textContent = err.message;
          })
          .then(function () { busy(form, false); area.focus(); });
      });
      box.appendChild(form);
    } else {
      var p = document.createElement("p");
      p.className = "hint";
      var a = document.createElement("a");
      a.href = "#side";
      a.textContent = "Sign in";
      a.addEventListener("click", function (e) {
        e.preventDefault();
        els.signin.scrollIntoView({ behavior: "smooth", block: "center" });
        els.email.focus({ preventScroll: true });
      });
      p.appendChild(a);
      p.appendChild(document.createTextNode(" to reply."));
      box.appendChild(p);
    }

    body.appendChild(box);
    fillThread(r, list);
  }

  function fillThread(r, list) {
    return rpc("list_comments", { p_request: r.id }).then(function (rows) {
      list.textContent = "";
      (rows || []).forEach(function (c) {
        var li = document.createElement("li");
        li.className = "reply" + (c.by_owner ? " reply--owner" : "");
        var who = document.createElement("p");
        who.className = "reply-who";
        who.textContent = c.by_owner ? "Jeff" : (c.mine ? "You" : "Someone");
        var when = document.createElement("span");
        when.textContent = " · " + ago(c.created_at);
        who.appendChild(when);
        if (c.mine) {
          var del = document.createElement("button");
          del.type = "button";
          del.className = "text-button";
          del.textContent = "Delete";
          del.addEventListener("click", function () {
            rpc("delete_comment", { p_id: c.id }).then(function () {
              r.comments = Math.max(0, r.comments - 1);
              updateTalk(r);
              fillThread(r, list);
            });
          });
          who.appendChild(document.createTextNode(" "));
          who.appendChild(del);
        }
        var text = document.createElement("p");
        text.textContent = c.body;
        li.appendChild(who);
        li.appendChild(text);
        list.appendChild(li);
      });
    });
  }

  function updateTalk(r) {
    var b = document.querySelector('.vote[data-id="' + r.id + '"]');
    var talk = b && b.parentNode.querySelector(".talk");
    if (talk) talk.textContent = r.comments ? r.comments + (r.comments === 1 ? " reply" : " replies") : "Reply";
  }

  function ago(iso) {
    var mins = Math.round((Date.now() - new Date(iso)) / 60000);
    if (mins < 1) return "just now";
    if (mins < 60) return mins + " min ago";
    var hours = Math.round(mins / 60);
    if (hours < 24) return hours + (hours === 1 ? " hour ago" : " hours ago");
    var days = Math.round(hours / 24);
    if (days < 30) return days + (days === 1 ? " day ago" : " days ago");
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }

  // ---------- misc ----------

  function busy(form, on) {
    Array.prototype.forEach.call(form.querySelectorAll("button, input, textarea"), function (el) { el.disabled = on; });
  }

  document.querySelectorAll('input[name="sort"]').forEach(function (input) {
    input.addEventListener("change", function () { sort = input.value; render(true); });
  });

  // ---------- start ----------

  if (EMAIL) {
    document.getElementById("board").classList.add("board--email");
    try {
      requests = JSON.parse(($("planned") || {}).textContent || "[]").map(function (r, i) {
        return {
          id: -(i + 1), title: r.title, details: r.details || "", status: r.status || "considering",
          shipped_in: r.shipped_in || null, votes: 0, voted: false, mine: false, comments: 0,
          created_at: new Date(Date.now() - i * 1000).toISOString()
        };
      });
    } catch (e) { requests = []; }
    render(true);
    els.ask.hidden = false;
    var hint = $("ask-hint");
    if (hint) hint.textContent = "This opens an email to me with your " + (BOARD === "ideas" ? "idea" : "request") + " filled in. I read every one.";
    return;
  }

  // Coming back from the emailed link: the session is in the address.
  var hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get("access_token")) {
    saveSession({
      access_token: hash.get("access_token"),
      refresh_token: hash.get("refresh_token"),
      expires_at: hash.get("expires_at"),
      expires_in: hash.get("expires_in")
    });
    history.replaceState(null, "", location.pathname + location.search);
  } else if (hash.get("error_description")) {
    history.replaceState(null, "", location.pathname + location.search);
    $("signin-message").textContent = "That link has expired or was already used. Send a new one.";
  }
  pendingEmail = readSession() ? "" : (sessionStorage.getItem(STORE + "-pending") || "");
  showAccount();
  load();
})();
