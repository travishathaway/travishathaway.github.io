/* thath inc. — site behavior.
   Confetti policy: three buttons (hero CTA, "do not press", contact form submit)
   plus one hidden easter egg (clicking the profile photo). Nothing else. */
(function () {
  'use strict';

  var YOUTUBE = 'https://www.youtube.com/watch?v=EIyixC9NsLI';

  function party(big) {
    if (typeof confetti !== 'function') return;
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var colors = ['#6366f1', '#a855f7', '#06b6d4', '#ec4899', '#f59e0b', '#10b981'];
    confetti({ particleCount: big ? 220 : 120, spread: big ? 110 : 80, origin: { y: 0.65 }, colors: colors });
    if (big) {
      setTimeout(function () { confetti({ particleCount: 90, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors: colors }); }, 180);
      setTimeout(function () { confetti({ particleCount: 90, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors: colors }); }, 180);
    }
  }

  var CONGRATS = [
    ['🎉 CONGRATULATIONS!!! 🎉', 'You are visitor #1,000,000 and have WON a lifetime supply of thath™! (Thath not included.)'],
    ['🏆 YOU DID IT!!! 🏆', 'Thath inc. is SO PROUD of you for clicking a button. Truly, nobody has ever done this before.'],
    ['🥳 WINNER WINNER 🥳', 'You have been selected as thath inc.\'s Employee of the Month. You are not an employee. It is not the month.'],
    ['🎊 AMAZING!!! 🎊', 'You have unlocked: <b>+2,000% thath</b>. Please consume responsibly.'],
    ['🚀 SYNERGY ACHIEVED 🚀', 'You have successfully leveraged a button to disrupt your own afternoon. Thath is proud.']
  ];

  document.addEventListener('DOMContentLoaded', function () {
    var modal = document.getElementById('thath-modal');
    var mTitle = document.getElementById('thath-modal-title');
    var mBody = document.getElementById('thath-modal-body');

    function openModal() {
      var c = CONGRATS[Math.floor(Math.random() * CONGRATS.length)];
      mTitle.textContent = c[0];
      mBody.innerHTML = c[1];
      modal.classList.add('open');
    }
    function closeModal() { modal.classList.remove('open'); }

    // Confetti button 1: hero CTA
    var cta = document.getElementById('thath-cta');
    if (cta) cta.addEventListener('click', function () { party(false); });

    // Confetti button 2: "do not press" -> horrible congratulations
    var dnp = document.getElementById('thath-dnp');
    if (dnp) dnp.addEventListener('click', function () { party(true); openModal(); });

    // Modal dismissal (no confetti here)
    document.querySelectorAll('[data-close-modal]').forEach(function (b) { b.addEventListener('click', closeModal); });
    modal.addEventListener('click', function (e) { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

    // Confetti button 3: fake contact form -> badger song
    var form = document.getElementById('thath-form');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      party(true);
      setTimeout(function () { window.location.href = YOUTUBE; }, 1200);
    });

    // Hidden easter egg: click the face -> sunglasses drop in, confetti + comic caption.
    var face = document.getElementById('thath-face');
    if (face) {
      var glasses = face.querySelector('.thath-glasses');
      var toggleFace = function () {
        if (face.classList.contains('dwi')) {            // second click: take them off again
          face.classList.remove('dwi-pop');
          face.classList.remove('dwi');
          return;
        }
        face.classList.add('dwi');
        var done = false;
        var finish = function () {
          if (done || !face.classList.contains('dwi')) return;
          done = true;
          face.classList.add('dwi-pop');
          party(true);
        };
        glasses.addEventListener('transitionend', function h(e) {
          if (e.propertyName !== 'top') return;
          glasses.removeEventListener('transitionend', h);
          finish();
        });
        setTimeout(finish, 1200);                         // fallback if no transition fires
      };
      face.addEventListener('click', toggleFace);
      face.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFace(); }
      });
    }

    // Cookie banner
    var cookie = document.getElementById('thath-cookie');
    if (cookie) cookie.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () { cookie.remove(); });
    });

    // Marquee: duplicate the track contents for a seamless loop
    document.querySelectorAll('.slop-marquee-track').forEach(function (t) { t.innerHTML += t.innerHTML; });

    // Footer year
    var y = document.getElementById('thath-year'); if (y) y.textContent = new Date().getFullYear();

    if (window.console) console.log('%cthath inc.', 'font:800 28px sans-serif;color:#7c3aed', '\nYou opened devtools. Thath demand is up 2,000%. Hire us.');
  });
})();
