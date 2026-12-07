/* Roadmap: filter by app (?app=senko|habits|new) and send asks by email. */
(function () {
  var APPS = { senko: "Senko Timer", habits: "Habit tracker", new: "New apps" };
  var SUBJECT = { senko: "Senko Timer request: ", habits: "Habit tracker request: ", new: "App idea: " };
  var LABEL = { senko: "What should it do?", habits: "What should it do?", new: "What should it be?" };
  var PLACEHOLDER = {
    senko: "When would you use it? What does it replace?",
    habits: "What habit? What gets in the way today?",
    new: "Who’s it for? When would you reach for it?"
  };
  var form = document.getElementById("ask");

  function pick(app) {
    if (!APPS[app]) app = "all";
    document.querySelectorAll('input[name="app"]').forEach(function (r) { r.checked = r.value === app; });
    document.querySelectorAll(".lane").forEach(function (lane) {
      var shown = 0;
      lane.querySelectorAll("[data-app]").forEach(function (li) {
        var on = app === "all" || li.dataset.app === app;
        li.hidden = !on; if (on) shown++;
      });
      var empty = lane.querySelector(".lane-empty");
      if (!empty) { empty = document.createElement("p"); empty.className = "lane-empty"; empty.textContent = "Nothing here yet."; lane.appendChild(empty); }
      empty.hidden = shown > 0;
    });
    var releases = 0;
    document.querySelectorAll(".release[data-app]").forEach(function (r) {
      var on = app === "all" || r.dataset.app === app;
      r.hidden = !on; if (on) releases++;
    });
    document.getElementById("changelog-empty").hidden = releases > 0;
    document.querySelectorAll(".app-tag").forEach(function (t) { t.hidden = app !== "all"; });
    if (app !== "all") setFor(app);
    var url = new URL(location.href);
    if (app === "all") url.searchParams.delete("app"); else url.searchParams.set("app", app);
    history.replaceState(null, "", url);
  }

  function setFor(app) {
    form.querySelectorAll('input[name="for"]').forEach(function (r) { r.checked = r.value === app; });
    document.getElementById("title-label").textContent = LABEL[app];
    document.getElementById("details").placeholder = PLACEHOLDER[app];
  }

  document.querySelectorAll('input[name="app"]').forEach(function (r) {
    r.addEventListener("change", function () { pick(r.value); });
  });
  form.querySelectorAll('input[name="for"]').forEach(function (r) {
    r.addEventListener("change", function () { setFor(r.value); });
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var title = form.title.value.trim();
    var msg = document.getElementById("ask-message");
    if (title.length < 4) { msg.textContent = "Give it a few words first."; form.title.focus(); return; }
    var app = form.querySelector('input[name="for"]:checked').value;
    var body = title + (form.details.value.trim() ? "\n\n" + form.details.value.trim() : "");
    location.href = "mailto:hello@basicdefault.com?subject=" + encodeURIComponent(SUBJECT[app] + title) + "&body=" + encodeURIComponent(body);
    msg.textContent = "Your email app should open with it filled in. If it didn’t, write to hello@basicdefault.com.";
  });

  pick(new URLSearchParams(location.search).get("app"));
})();
