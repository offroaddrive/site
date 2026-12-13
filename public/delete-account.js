/*
 * Delete account page (delete-account.html). Without this script the page shows the app steps and the email way only.
 * With it, the "Delete on this page" form appears (and the lead text names it): an email code from the API, then the same deletion as in the app.
 * Two calls, JSON only, no cookies: POST /v1/account-deletion/code and POST /v1/account-deletion.
 * The API's address comes from <meta name="odr-api-origin">. Nothing is stored in the browser.
 */
(function () {
  'use strict';

  var RESEND_SECONDS = 60;
  var GENERIC = 'Something went wrong. Try again in a moment, or email us at info@driverox.com.';
  var MESSAGES = {
    bad_email: 'Enter a valid email address.',
    too_many_codes: 'Please wait a moment before asking for another code.',
    too_many_requests: 'Too many tries from this network. Wait a few minutes and try again.',
    mail_paused: 'We cannot send emails right now. Try again tomorrow, or email us at info@driverox.com.',
    bad_code: 'The code has 6 digits.',
    code_wrong: 'That code is not right. Check it and try again.',
    code_expired: 'This code has expired. Ask for a new one.',
    code_locked: 'Too many tries with this code. Ask for a new one.',
    code_daily_limit: 'Too many wrong codes today. Try again tomorrow, or email us at info@driverox.com.'
  };

  function start() {
    var meta = document.querySelector('meta[name="odr-api-origin"]');
    var api = meta && meta.getAttribute('content');
    var section = document.getElementById('web-delete');
    if (!api || !section || typeof window.fetch !== 'function') return;
    api = api.replace(/\/+$/, '');

    var emailForm = document.getElementById('step-email');
    var codeForm = document.getElementById('step-code');
    var done = document.getElementById('step-done');
    var emailInput = document.getElementById('email');
    var codeInput = document.getElementById('code');
    var sentTo = document.getElementById('sent-to');
    var resend = document.getElementById('resend');
    var changeEmail = document.getElementById('change-email');
    var purgeDate = document.getElementById('purge-date');
    var status = document.getElementById('status');
    var email = '';
    var timer = null;
    var busy = false;

    function say(text, isError) {
      status.textContent = text || '';
      status.className = isError ? 'status error' : 'status';
    }

    function show(step) {
      emailForm.hidden = step !== emailForm;
      codeForm.hidden = step !== codeForm;
      done.hidden = step !== done;
    }

    function setBusy(form, on) {
      busy = on;
      var buttons = form.querySelectorAll('button[type="submit"]');
      for (var i = 0; i < buttons.length; i++) buttons[i].disabled = on;
    }

    function countdown(seconds) {
      if (timer) window.clearInterval(timer);
      var left = seconds;
      resend.disabled = true;
      resend.textContent = 'Send a new code in ' + left + ' s';
      timer = window.setInterval(function () {
        left -= 1;
        if (left <= 0) {
          window.clearInterval(timer);
          timer = null;
          resend.disabled = false;
          resend.textContent = 'Send a new code';
        } else {
          resend.textContent = 'Send a new code in ' + left + ' s';
        }
      }, 1000);
    }

    /* One call: resolves { ok, status, body }; a network failure resolves with status 0 */
    function post(path, body) {
      return window.fetch(api + path, {
        method: 'POST',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (res) {
        return res.json().catch(function () { return null; }).then(function (json) {
          return { ok: res.ok, status: res.status, body: json };
        });
      }, function () {
        return { ok: false, status: 0, body: null };
      });
    }

    function errorText(res) {
      if (res.status === 0) return 'We could not reach our server. Check your connection and try again.';
      var code = res.body && res.body.error && res.body.error.code;
      return (code && MESSAGES[code]) || GENERIC;
    }

    /* The date in words, Gulf time, as in our email (for example "22 December 2026") */
    function dateText(iso) {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return '';
      try {
        return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Dubai' }).format(d);
      } catch (e) {
        return d.toUTCString().slice(5, 16);
      }
    }

    function sendCode(form) {
      if (busy) return;
      setBusy(form, true);
      say('Sending…');
      post('/v1/account-deletion/code', { email: email }).then(function (res) {
        setBusy(form, false);
        if (!res.ok) {
          say(errorText(res), true);
          if (res.status === 429 && form === codeForm) countdown(RESEND_SECONDS);
          return;
        }
        sentTo.textContent = email;
        show(codeForm);
        say('');
        countdown((res.body && res.body.resendAfter) || RESEND_SECONDS);
        codeInput.value = '';
        codeInput.focus();
      });
    }

    emailForm.addEventListener('submit', function (e) {
      e.preventDefault();
      email = emailInput.value.trim();
      if (!email || email.indexOf('@') < 1 || !emailInput.checkValidity()) {
        say(MESSAGES.bad_email, true);
        emailInput.focus();
        return;
      }
      sendCode(emailForm);
    });

    resend.addEventListener('click', function () {
      sendCode(codeForm);
    });

    changeEmail.addEventListener('click', function () {
      if (timer) window.clearInterval(timer);
      timer = null;
      show(emailForm);
      say('');
      emailInput.focus();
    });

    codeForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (busy) return;
      var code = codeInput.value.replace(/\s+/g, '');
      if (!/^[0-9٠-٩۰-۹]{6}$/.test(code)) {
        say(MESSAGES.bad_code, true);
        codeInput.focus();
        return;
      }
      setBusy(codeForm, true);
      say('Deleting…');
      post('/v1/account-deletion', { email: email, code: code }).then(function (res) {
        setBusy(codeForm, false);
        if (!res.ok) {
          say(errorText(res), true);
          codeInput.focus();
          return;
        }
        if (timer) window.clearInterval(timer);
        timer = null;
        purgeDate.textContent = dateText(res.body && res.body.purgeAfter) || 'the date in our email';
        email = '';
        emailInput.value = '';
        codeInput.value = '';
        show(done);
        say('');
        done.focus();
      });
    });

    section.hidden = false;
    var leadWeb = document.getElementById('lead-web');
    if (leadWeb) leadWeb.hidden = false;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
