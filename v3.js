/*
  SQUIGGLE PRESS — v3: 3D Book Interaction
  ==========================================
  Two modes:
  1. Hover tilt — book gently follows cursor, always active
  2. Drag rotate — click and drag for full control

  The hover tilt offset is applied relative to wherever
  the book currently sits — not the resting angle. This
  means after a drag, the hover tilt still works from
  the book's new position. The "base" angle updates
  after every drag, so hover and drag never fight.
*/

(function () {
  'use strict';

  var prefersReducedMotion = window.matchMedia(
    '(prefers-reduced-motion: reduce)'
  ).matches;

  var canHover = window.matchMedia(
    '(hover: hover) and (pointer: fine)'
  ).matches;

  var hasTouch = 'ontouchstart' in window;

  if (prefersReducedMotion) return;

  /* ==========================================
     CONSTANTS
     ========================================== */

  var MAX_TILT_DEG = 12;
  var LERP_HOVER = 0.07;
  var DRAG_SENSITIVITY = 0.3;
  var MOMENTUM_DECAY = 0.95;
  var MOMENTUM_THRESHOLD = 0.08;
  var DRAG_THRESHOLD = 3;

  var RESTING_X = 5;
  var RESTING_Y = 24;

  /* ==========================================
     INIT
     ========================================== */

  document.querySelectorAll('.book-scene[data-tilt]').forEach(initBook);

  function initBook(scene) {
    var book = scene.querySelector('.book');
    if (!book) return;

    var card = scene;

    // State machine: idle | hovering | dragging | momentum
    var state = 'idle';
    var animating = false;
    var lastFrameTime = 0;

    // Current rotation (what's rendered right now)
    var currentX = RESTING_X;
    var currentY = RESTING_Y;

    // Target rotation (what we're lerping toward)
    var targetX = RESTING_X;
    var targetY = RESTING_Y;

    /*
      "Base" angle — the center point for hover tilt.
      Starts at resting. Updates after every drag to
      wherever the user left the book. Hover tilt then
      applies ±MAX_TILT_DEG from this base.
    */
    var baseX = RESTING_X;
    var baseY = RESTING_Y;

    var lastMouseX = 0;
    var lastMouseY = 0;
    var totalDragDist = 0;
    var velocityX = 0;
    var velocityY = 0;
    var suppressClick = false;

    var rect = null;

    var entranceDone = false;

    function updateRect() {
      rect = card.getBoundingClientRect();
    }

    /*
      Design Engineering Lesson: Animation → JS Handoff
      ==================================================
      CSS animations with fill-mode "both" or "forwards"
      permanently override inline styles — even JS-set
      ones. So after the entrance animation plays, we
      MUST clear it (animation = 'none') before JS can
      control the transform. We listen for animationend,
      clear it, then apply our own transform.
    */
    book.addEventListener('animationend', function onEnd() {
      book.removeEventListener('animationend', onEnd);
      book.style.animation = 'none';
      entranceDone = true;
      applyTransform();
    });

    // Fallback: force enable after 1.5s in case animationend never fires
    setTimeout(function () {
      if (!entranceDone) {
        book.style.animation = 'none';
        entranceDone = true;
        applyTransform();
      }
    }, 1500);

    /* ==========================================
       HOVER TILT — always active
       Offset is relative to baseX/baseY, which
       updates after each drag.
       ========================================== */

    if (canHover) {
      card.addEventListener('mouseenter', function () {
        if (!entranceDone) return;
        updateRect();
        if (state === 'idle') {
          state = 'hovering';
          startLoop();
        }
      });

      card.addEventListener('mousemove', function (e) {
        if (state === 'dragging') return;
        if (!rect) updateRect();

        var nx = (e.clientX - rect.left) / rect.width - 0.5;
        var ny = (e.clientY - rect.top) / rect.height - 0.5;

        // Tilt relative to current base position
        targetY = baseY + nx * MAX_TILT_DEG;
        targetX = baseX - ny * MAX_TILT_DEG;

        if (state !== 'hovering') {
          state = 'hovering';
          startLoop();
        }
      });

      card.addEventListener('mouseleave', function () {
        if (state === 'dragging') return;
        // Stay where hover tilt left it
        state = 'idle';
        animating = false;
        // Update base to where hover left the book
        baseX = currentX;
        baseY = currentY;
      });
    }

    /* ==========================================
       DRAG ROTATE
       ========================================== */

    function onDragStart(e) {
      if (!entranceDone) return;
      var pos = getEventPos(e);
      lastMouseX = pos.x;
      lastMouseY = pos.y;
      totalDragDist = 0;
      velocityX = 0;
      velocityY = 0;
      suppressClick = false;

      state = 'dragging';
      card.classList.add('is-dragging');
      updateRect();
      startLoop();

      window.addEventListener('mousemove', onDragMove);
      window.addEventListener('mouseup', onDragEnd);
      window.addEventListener('touchmove', onDragMove, { passive: false });
      window.addEventListener('touchend', onDragEnd);
    }

    function onDragMove(e) {
      if (state !== 'dragging') return;
      if (e.cancelable) e.preventDefault();

      var pos = getEventPos(e);
      var deltaX = pos.x - lastMouseX;
      var deltaY = pos.y - lastMouseY;

      totalDragDist += Math.abs(deltaX) + Math.abs(deltaY);

      currentY += deltaX * DRAG_SENSITIVITY;
      currentX -= deltaY * DRAG_SENSITIVITY;
      targetY = currentY;
      targetX = currentX;

      velocityY = deltaX * DRAG_SENSITIVITY;
      velocityX = -deltaY * DRAG_SENSITIVITY;

      lastMouseX = pos.x;
      lastMouseY = pos.y;
    }

    function onDragEnd() {
      window.removeEventListener('mousemove', onDragMove);
      window.removeEventListener('mouseup', onDragEnd);
      window.removeEventListener('touchmove', onDragMove);
      window.removeEventListener('touchend', onDragEnd);

      card.classList.remove('is-dragging');

      if (totalDragDist >= DRAG_THRESHOLD) {
        suppressClick = true;
      }

      // Update base to where the drag ended — hover tilt
      // will now offset from this new position
      baseX = currentX;
      baseY = currentY;

      if (Math.abs(velocityX) > MOMENTUM_THRESHOLD ||
          Math.abs(velocityY) > MOMENTUM_THRESHOLD) {
        state = 'momentum';
        startLoop();
      } else {
        state = 'idle';
        animating = false;
      }
    }

    // Click navigation via data-href
    var href = scene.getAttribute('data-href');
    scene.addEventListener('click', function () {
      if (suppressClick) {
        suppressClick = false;
        return;
      }
      if (href) window.open(href, '_blank');
    });

    // Keyboard activation — Enter or Space opens the link
    scene.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (href) window.open(href, '_blank');
      }
    });

    card.addEventListener('mousedown', function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      onDragStart(e);
    });

    if (hasTouch) {
      card.addEventListener('touchstart', function (e) {
        onDragStart(e);
      }, { passive: true });
    }

    /* ==========================================
       HELPERS
       ========================================== */

    function getEventPos(e) {
      if (e.touches && e.touches.length) {
        return { x: e.touches[0].clientX, y: e.touches[0].clientY };
      }
      if (e.changedTouches && e.changedTouches.length) {
        return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
      }
      return { x: e.clientX, y: e.clientY };
    }

    function applyTransform() {
      if (!entranceDone) return;
      book.style.transform =
        'rotateX(' + currentX + 'deg) rotateY(' + currentY + 'deg)';
    }

    /* ==========================================
       ANIMATION LOOP — frame-rate independent
       ========================================== */

    function startLoop() {
      if (animating) return;
      animating = true;
      lastFrameTime = 0;
      requestAnimationFrame(loop);
    }

    function loop(timestamp) {
      var dt = lastFrameTime ? (timestamp - lastFrameTime) / 16.667 : 1;
      lastFrameTime = timestamp;

      switch (state) {

        case 'hovering':
          var hf = 1 - Math.pow(1 - LERP_HOVER, dt);
          currentX += (targetX - currentX) * hf;
          currentY += (targetY - currentY) * hf;
          break;

        case 'dragging':
          break;

        case 'momentum':
          var mDecay = Math.pow(MOMENTUM_DECAY, dt);
          currentX += velocityX * dt;
          currentY += velocityY * dt;
          velocityX *= mDecay;
          velocityY *= mDecay;

          if (Math.abs(velocityX) < MOMENTUM_THRESHOLD &&
              Math.abs(velocityY) < MOMENTUM_THRESHOLD) {
            // Update base when momentum stops
            baseX = currentX;
            baseY = currentY;
            state = 'idle';
          }
          break;

        case 'idle':
          animating = false;
          lastFrameTime = 0;
          applyTransform();
          return;
      }

      applyTransform();
      requestAnimationFrame(loop);
    }

    window.addEventListener('resize', updateRect);
  }

  // For the curious ones
  console.log(
    '%cSquiggle Press',
    'font-size: 24px; font-weight: bold; color: #95190c;'
  );
  console.log(
    '%cMade for the joy of doing. %chttps://squiggleclub.co',
    'color: #555; font-size: 13px;',
    'color: #95190c; font-size: 13px;'
  );
})();
