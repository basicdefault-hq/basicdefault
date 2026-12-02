// Two small pieces of play on the home page. Without this file everything still works.
(function () {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

  // 1. Tiles you can grab and throw. They spring back to their place in the grid.
  document.querySelectorAll(".tile").forEach(function (tile) {
    var x = 0, y = 0, vx = 0, vy = 0;
    var startX, startY, lastX, lastY, lastT, pointer, held = false, dragged = false, frame = 0;

    function paint() {
      tile.style.transform = x || y
        ? "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) rotate(" + (x * 0.04).toFixed(2) + "deg)"
        : "";
    }
    function settle() {
      var prev = performance.now();
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(function step(now) {
        var dt = Math.min((now - prev) / 1000, 0.032);
        prev = now;
        // A spring pulls the tile home; damping stops the wobble.
        vx += (-190 * x - 15 * vx) * dt;
        vy += (-190 * y - 15 * vy) * dt;
        x += vx * dt;
        y += vy * dt;
        if (Math.abs(x) + Math.abs(y) < 0.5 && Math.abs(vx) + Math.abs(vy) < 8) {
          x = y = vx = vy = 0;
          tile.classList.remove("is-loose");
          paint();
          return;
        }
        paint();
        frame = requestAnimationFrame(step);
      });
    }
    function release(e) {
      if (!held || e.pointerId !== pointer) return;
      held = false;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      // A pause before letting go means no throw.
      if (e.timeStamp - lastT > 80) vx = vy = 0;
      if (tile.classList.contains("is-loose")) settle();
    }

    tile.draggable = false;
    tile.addEventListener("pointerdown", function (e) {
      if (e.button !== 0 || held) return;
      pointer = e.pointerId;
      cancelAnimationFrame(frame);
      held = true;
      dragged = false;
      vx = vy = 0;
      startX = e.clientX - x;
      startY = e.clientY - y;
      lastX = e.clientX;
      lastY = e.clientY;
      lastT = e.timeStamp;
      // On the window, so a fast flick that leaves the tile at once still counts.
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", release);
      window.addEventListener("pointercancel", release);
    });
    function move(e) {
      if (!held || e.pointerId !== pointer) return;
      if (!dragged) {
        if (Math.hypot(e.clientX - startX - x, e.clientY - startY - y) < 6) return;
        dragged = true;
        tile.setPointerCapture(e.pointerId);
        tile.classList.add("is-loose");
      }
      var dt = Math.max(e.timeStamp - lastT, 1) / 1000;
      vx = Math.max(-2400, Math.min(2400, (e.clientX - lastX) / dt));
      vy = Math.max(-2400, Math.min(2400, (e.clientY - lastY) / dt));
      lastX = e.clientX;
      lastY = e.clientY;
      lastT = e.timeStamp;
      x = e.clientX - startX;
      y = e.clientY - startY;
      paint();
    }
    // A throw is not a click.
    tile.addEventListener("click", function (e) {
      if (dragged) e.preventDefault();
      dragged = false;
    });
  });

  // 2. The footer's BDHQ rises letter by letter when it comes into view.
  var mark = document.querySelector(".footer-logo");
  if (mark && "IntersectionObserver" in window) {
    mark.classList.add("is-down");
    new IntersectionObserver(function (entries, io) {
      if (!entries[0].isIntersecting) return;
      mark.classList.remove("is-down");
      io.disconnect();
    }, { threshold: 0.35 }).observe(mark);
  }
})();
