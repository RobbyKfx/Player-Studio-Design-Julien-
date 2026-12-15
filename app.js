/* app.js - behavior for the Player Studio prototype.
   The DS (ds/ds.js) handles the switch, segmented buttons, toast and theme toggle;
   this file keeps three views of the same settings in sync:
   the form, the player preview, and the UIConf JSON (plugins.freePreview). */

(function () {
  var data = window.APP_DATA;
  var DEFAULTS = data.freePreviewDefaults;

  function $(id) { return document.getElementById(id); }
  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }
  function str(value) { return typeof value === 'string' ? value : ''; }

  // ----- State -----

  // The form's values. Empty text = "use the player default" and is left out of the JSON.
  function emptySettings() {
    return {
      enabled: false,
      title: '',
      message: '',
      image: '',
      allowClose: false,
      mode: 'dismiss',            // 'dismiss' (single OK button) or 'cta' (link buttons)
      dismissLabel: '',
      primaryLabel: '',
      primaryUrl: '',
      secondaryEnabled: false,
      secondaryLabel: '',
      secondaryUrl: ''
    };
  }

  var fp = emptySettings();
  var uiconfBase = clone(data.uiconf);   // the UIConf without plugins.freePreview
  var savedJson = '';                    // the UIConf as last saved, to detect unsaved changes
  var overlayVisible = true;             // false after the viewer dismisses it in the preview
  var showAllErrors = false;             // true after a failed save
  var touched = {};                      // field ids the admin has left
  var image = { url: '', status: 'none' };   // 'none' | 'loading' | 'ok' | 'error'

  // Text inputs and the setting each one edits.
  var textFields = [
    { id: 'fp-title',           key: 'title',          placeholder: DEFAULTS.title },
    { id: 'fp-message',         key: 'message',        placeholder: DEFAULTS.message },
    { id: 'fp-image',           key: 'image' },
    { id: 'fp-dismiss-label',   key: 'dismissLabel',   placeholder: DEFAULTS.dismissLabel },
    { id: 'fp-primary-label',   key: 'primaryLabel',   placeholder: DEFAULTS.primaryLabel },
    { id: 'fp-primary-url',     key: 'primaryUrl' },
    { id: 'fp-secondary-label', key: 'secondaryLabel' },
    { id: 'fp-secondary-url',   key: 'secondaryUrl' }
  ];

  // ----- Settings <-> UIConf JSON -----

  function isHttpUrl(value) {
    try {
      var url = new URL(value);
      return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.indexOf('.') > 0;
    } catch (e) {
      return false;
    }
  }

  // Build plugins.freePreview from the form. Returns undefined when the toggle is off
  // (the key is removed). Empty fields are left out.
  function toConfig() {
    if (!fp.enabled) return undefined;
    var config = {};
    if (fp.title.trim()) config.title = fp.title.trim();
    if (fp.message.trim()) config.message = fp.message.trim();
    if (fp.image.trim()) config.endScreenImage = fp.image.trim();
    config.allowClose = fp.allowClose;

    if (fp.mode === 'cta') {
      config.primaryCta = { label: fp.primaryLabel.trim() || DEFAULTS.primaryLabel };
      if (fp.primaryUrl.trim()) config.primaryCta.url = fp.primaryUrl.trim();
      if (fp.secondaryEnabled) {
        config.secondaryCta = {};
        if (fp.secondaryLabel.trim()) config.secondaryCta.label = fp.secondaryLabel.trim();
        if (fp.secondaryUrl.trim()) config.secondaryCta.url = fp.secondaryUrl.trim();
      }
    } else if (fp.dismissLabel.trim()) {
      config.dismissButton = { label: fp.dismissLabel.trim() };
    }
    return config;
  }

  // Read plugins.freePreview back into the form (after an edit in Advanced settings).
  function applyConfig(config) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      fp.enabled = false;   // key removed: toggle off, keep what was typed
      return;
    }
    fp.enabled = true;
    fp.title = str(config.title);
    fp.message = str(config.message);
    fp.image = str(config.endScreenImage);
    fp.allowClose = config.allowClose === true;

    if (config.primaryCta && typeof config.primaryCta === 'object') {
      fp.mode = 'cta';
      fp.primaryLabel = str(config.primaryCta.label);
      fp.primaryUrl = str(config.primaryCta.url);
      fp.secondaryEnabled = !!config.secondaryCta && typeof config.secondaryCta === 'object';
      if (fp.secondaryEnabled) {
        fp.secondaryLabel = str(config.secondaryCta.label);
        fp.secondaryUrl = str(config.secondaryCta.url);
      }
    } else {
      fp.mode = 'dismiss';
      fp.dismissLabel = str(config.dismissButton && config.dismissButton.label);
    }
  }

  function buildUiconf() {
    var uiconf = clone(uiconfBase);
    var config = toConfig();
    if (config) {
      uiconf.plugins = uiconf.plugins || {};
      uiconf.plugins.freePreview = config;
    }
    return uiconf;
  }

  // ----- Validation -----

  // Returns { fieldId: message } for the fields that would block saving.
  function validate() {
    var errors = {};
    if (!fp.enabled) return errors;

    if (fp.image.trim() && !isHttpUrl(fp.image.trim())) {
      errors['fp-image'] = 'Enter a full URL that starts with https://';
    }
    if (fp.mode === 'cta') {
      if (!fp.primaryUrl.trim()) errors['fp-primary-url'] = 'Enter the link this button opens.';
      else if (!isHttpUrl(fp.primaryUrl.trim())) errors['fp-primary-url'] = 'Enter a full URL that starts with https://';

      if (fp.secondaryEnabled) {
        if (!fp.secondaryLabel.trim()) errors['fp-secondary-label'] = 'Enter a label for this button.';
        if (!fp.secondaryUrl.trim()) errors['fp-secondary-url'] = 'Enter the link this button opens.';
        else if (!isHttpUrl(fp.secondaryUrl.trim())) errors['fp-secondary-url'] = 'Enter a full URL that starts with https://';
      }
    }
    return errors;
  }

  // ----- Message HTML: allow only links, bold, italic and line breaks -----

  var ALLOWED_TAGS = { A: true, B: true, STRONG: true, I: true, EM: true, BR: true };

  function sanitizeInto(target, html) {
    var doc = new DOMParser().parseFromString('<div>' + html + '</div>', 'text/html');
    target.textContent = '';
    copyNodes(doc.body.firstChild, target);
  }

  function copyNodes(from, to) {
    Array.prototype.forEach.call(from.childNodes, function (node) {
      if (node.nodeType === 3) {
        to.appendChild(document.createTextNode(node.nodeValue));
      } else if (node.nodeType === 1) {
        if (node.tagName === 'SCRIPT' || node.tagName === 'STYLE') return;   // drop it with its content
        if (!ALLOWED_TAGS[node.tagName]) {
          copyNodes(node, to);   // drop the tag, keep its text
          return;
        }
        var el = document.createElement(node.tagName);
        if (node.tagName === 'A') {
          var href = node.getAttribute('href') || '';
          if (isHttpUrl(href) || /^mailto:/i.test(href)) el.setAttribute('href', href);
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener');
        }
        copyNodes(node, el);
        to.appendChild(el);
      }
    });
  }

  // ----- Render: form -----

  // Copy the state into the inputs. Only needed when the state changed somewhere else
  // (page load, Cancel, an edit in Advanced settings).
  function syncInputs() {
    textFields.forEach(function (field) { $(field.id).value = fp[field.key]; });
    $('fp-switch').setAttribute('aria-checked', String(fp.enabled));
    $('fp-allow-close').checked = fp.allowClose;
    $('fp-secondary-enabled').checked = fp.secondaryEnabled;
    $('fp-mode-dismiss').checked = fp.mode === 'dismiss';
    $('fp-mode-cta').checked = fp.mode === 'cta';
  }

  function renderForm() {
    $('fp-options').hidden = !fp.enabled;
    $('fp-off-note').hidden = fp.enabled;
    $('fp-dismiss-panel').hidden = fp.mode !== 'dismiss';
    $('fp-cta-panel').hidden = fp.mode !== 'cta';
    $('fp-secondary-fields').hidden = !fp.secondaryEnabled;
    $('fp-lock-note').hidden = fp.allowClose;

    // Field errors: shown once the admin has left the field, or after a failed save.
    var errors = validate();
    ['fp-image', 'fp-primary-url', 'fp-secondary-label', 'fp-secondary-url'].forEach(function (id) {
      var message = (showAllErrors || touched[id]) ? errors[id] : '';
      var input = $(id);
      var errorEl = $(id + '-error');
      input.classList.toggle('ds-input-error', !!message);
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
      errorEl.textContent = message || '';
      errorEl.hidden = !message;
    });

    // The image URL is valid but the image did not load: a note, not a blocking error.
    var imageNote = $('fp-image-note');
    var imageFailed = image.status === 'error' && !errors['fp-image'];
    imageNote.textContent = imageFailed ? "This image couldn't be loaded, so the preview shows the paused video frame. Check the URL." : '';
    imageNote.hidden = !imageFailed;
  }

  // ----- Render: player preview -----

  function overlayButton(variant, label, onClick) {
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'ds-btn ds-btn-md ' + variant;
    var text = document.createElement('span');
    text.textContent = label;
    button.appendChild(text);
    button.addEventListener('click', onClick);
    return button;
  }

  function dismissOverlay() {
    overlayVisible = false;
    renderPreview();
    $('show-overlay-btn').focus();
  }

  function previewLink(url) {
    if (isHttpUrl(url)) DS.showToast({ type: 'info', message: 'Opens ' + url + ' in a new tab', duration: 4000 });
    else DS.showToast({ type: 'warning', message: 'This button has no valid target URL yet', duration: 4000 });
  }

  function renderPreview() {
    // Toggle off: the player falls back to its default strings and a single OK button.
    var s = fp.enabled ? fp : emptySettings();

    $('player-overlay-title').textContent = s.title.trim() || DEFAULTS.title;
    sanitizeInto($('player-overlay-message'), s.message.trim() || DEFAULTS.message);
    $('player-overlay-close').hidden = !s.allowClose;

    var actions = $('player-overlay-actions');
    actions.textContent = '';
    if (s.mode === 'cta') {
      // Secondary first, primary last (right), as in the Player v7 design.
      if (s.secondaryEnabled) {
        actions.appendChild(overlayButton('ds-btn-secondary', s.secondaryLabel.trim() || 'Secondary button', function () {
          previewLink(s.secondaryUrl.trim());
        }));
      }
      actions.appendChild(overlayButton('ds-btn-primary', s.primaryLabel.trim() || DEFAULTS.primaryLabel, function () {
        previewLink(s.primaryUrl.trim());
      }));
    } else {
      actions.appendChild(overlayButton('ds-btn-primary', s.dismissLabel.trim() || DEFAULTS.dismissLabel, dismissOverlay));
    }

    // Background: the custom image once it has loaded, else the dimmed paused frame.
    var bg = $('player-overlay-bg');
    var useImage = fp.enabled && image.status === 'ok' && image.url === fp.image.trim();
    bg.classList.toggle('player-overlay-bg-image', useImage);
    bg.style.backgroundImage = useImage ? 'url("' + encodeURI(image.url) + '")' : '';

    $('player-overlay').hidden = !overlayVisible;
    $('show-overlay-btn').hidden = overlayVisible;

    var caption;
    if (!overlayVisible) caption = 'Overlay closed. The video stays paused where the free preview ended.';
    else if (fp.enabled) caption = 'What viewers see when the free preview ends.';
    else caption = 'What viewers see when the free preview ends: the default overlay.';
    $('preview-caption').textContent = caption;
  }

  // Load the end screen image in the background, so a broken URL never breaks the preview.
  function checkImage() {
    var url = fp.enabled ? fp.image.trim() : '';
    if (url === image.url) return;
    image = { url: url, status: 'none' };
    if (!url || !isHttpUrl(url)) return;

    image.status = 'loading';
    var probe = new Image();
    probe.onload = function () { if (image.url === url) { image.status = 'ok'; renderForm(); renderPreview(); } };
    probe.onerror = function () { if (image.url === url) { image.status = 'error'; renderForm(); renderPreview(); } };
    probe.src = url;
  }

  // ----- Render: Advanced settings (UIConf JSON) and unsaved state -----

  function renderJson() {
    var textarea = $('uiconf-json');
    if (document.activeElement === textarea) return;   // never rewrite it while the admin types
    textarea.value = JSON.stringify(buildUiconf(), null, 2);
    setJsonError('');
  }

  function setJsonError(message) {
    $('uiconf-json').classList.toggle('ds-textarea-error', !!message);
    $('uiconf-json-error').textContent = message;
    $('uiconf-json-error').hidden = !message;
  }

  function isDirty() {
    return JSON.stringify(buildUiconf()) !== savedJson;
  }

  function update() {
    checkImage();
    renderForm();
    renderPreview();
    renderJson();
    $('unsaved-badge').hidden = !isDirty();
  }

  // ----- Studio analytics beacon (logged to the console in this prototype) -----

  function sendBeacon() {
    var config = toConfig() || {};
    console.info('[Studio analytics] freePreviewConfigured', {
      enabled: fp.enabled,
      hasCustomCtas: !!config.primaryCta,
      hasPrimaryUrl: !!(config.primaryCta && config.primaryCta.url),
      allowClose: !!config.allowClose,
      hasEndScreenImage: !!config.endScreenImage
    });
  }

  // ----- Fill the page from data.js -----

  document.title = data.product.name + ' - ' + data.player.name;
  $('product-name').textContent = data.product.name;
  $('player-name').textContent = data.player.name;

  var nav = $('app-nav');
  data.nav.forEach(function (item) {
    var link = document.createElement('a');
    link.className = 'app-nav-item';
    link.href = item.href;
    if (item.current) link.setAttribute('aria-current', 'page');

    var icon = document.createElement('ds-icon');
    icon.setAttribute('name', item.icon);
    var label = document.createElement('span');
    label.textContent = item.label;

    link.appendChild(icon);
    link.appendChild(label);
    nav.appendChild(link);
  });

  textFields.forEach(function (field) {
    if (field.placeholder) $(field.id).placeholder = field.placeholder;
  });

  // Info icons: turn each <span class="studio-tip" data-tip="..."> into a DS tooltip
  // (markup from DS-GUIDE.md, Tooltip section; hint placed to the right of the icon).
  Array.prototype.forEach.call(document.querySelectorAll('.studio-tip[data-tip]'), function (holder, index) {
    var tipId = 'studio-tip-' + index;
    var labelEl = holder.parentNode.querySelector('.ds-form-label, .ds-checkbox-label');
    var subject = labelEl ? labelEl.firstChild.textContent.trim() : 'this setting';

    var trigger = document.createElement('div');
    trigger.className = 'ds-tooltip-trigger studio-tip';
    trigger.innerHTML =
      '<button type="button" class="studio-tip-btn"><ds-icon name="info-circle" size="16"></ds-icon></button>' +
      '<div class="ds-tooltip ds-tooltip-left" role="tooltip">' +
        '<div class="ds-tooltip-body"></div>' +
        '<div class="ds-tooltip-arrow"><svg width="9" height="14" viewBox="0 0 9 14" fill="none"><path d="M9 0L2 5.4Q0 7 2 8.6L9 14Z" fill="currentColor"/></svg></div>' +
      '</div>';
    trigger.querySelector('.studio-tip-btn').setAttribute('aria-label', 'About ' + subject);
    trigger.querySelector('.studio-tip-btn').setAttribute('aria-describedby', tipId);
    trigger.querySelector('.ds-tooltip').id = tipId;
    trigger.querySelector('.ds-tooltip-body').textContent = holder.getAttribute('data-tip');
    holder.parentNode.replaceChild(trigger, holder);
  });

  // ----- Form events -----

  textFields.forEach(function (field) {
    var input = $(field.id);
    input.addEventListener('input', function () {
      fp[field.key] = input.value;
      overlayVisible = true;
      update();
    });
    input.addEventListener('blur', function () {
      touched[field.id] = true;
      renderForm();
    });
  });

  $('fp-allow-close').addEventListener('change', function (e) {
    fp.allowClose = e.target.checked;
    overlayVisible = true;
    update();
  });

  $('fp-secondary-enabled').addEventListener('change', function (e) {
    fp.secondaryEnabled = e.target.checked;
    overlayVisible = true;
    update();
  });

  ['fp-mode-dismiss', 'fp-mode-cta'].forEach(function (id) {
    $(id).addEventListener('change', function (e) {
      if (!e.target.checked) return;
      fp.mode = e.target.value;
      overlayVisible = true;
      update();
    });
  });

  // DS events: the main switch and the Preview / Advanced settings segmented buttons.
  document.addEventListener('ds-change', function (e) {
    if (e.target.id === 'fp-switch') {
      fp.enabled = e.detail.value;
      overlayVisible = true;
      update();
      sendBeacon();
    }
    if (e.target.id === 'view-switch') {
      $('preview-panel').hidden = e.detail.value !== 'preview';
      $('advanced-panel').hidden = e.detail.value !== 'advanced';
      $('show-overlay-btn').hidden = e.detail.value !== 'preview' || overlayVisible;
      renderJson();
    }
  });

  // ----- Preview events -----

  $('player-overlay-close').addEventListener('click', dismissOverlay);

  $('show-overlay-btn').addEventListener('click', function () {
    overlayVisible = true;
    renderPreview();
  });

  // ----- Advanced settings: edits to the JSON update the form -----

  $('uiconf-json').addEventListener('input', function (e) {
    var parsed;
    try {
      parsed = JSON.parse(e.target.value);
    } catch (err) {
      setJsonError("This isn't valid JSON yet. The form keeps the last valid version.");
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      setJsonError('The UIConf must be a JSON object.');
      return;
    }
    setJsonError('');

    var config = parsed.plugins && parsed.plugins.freePreview;
    uiconfBase = clone(parsed);
    if (uiconfBase.plugins) delete uiconfBase.plugins.freePreview;
    applyConfig(config);
    syncInputs();
    overlayVisible = true;
    update();
  });

  // Leaving the editor: tidy the formatting (only if the JSON is valid).
  $('uiconf-json').addEventListener('blur', function () {
    if ($('uiconf-json-error').hidden) renderJson();
  });

  // ----- Save and Cancel -----

  $('save-btn').addEventListener('click', function () {
    var errors = validate();
    var firstInvalid = Object.keys(errors)[0];
    if (firstInvalid) {
      showAllErrors = true;
      renderForm();
      DS.showToast({ type: 'error', message: 'Fix the highlighted fields before saving' });
      $(firstInvalid).focus();
      return;
    }
    if (!$('uiconf-json-error').hidden) {
      DS.showToast({ type: 'error', message: 'Fix the JSON in Advanced settings before saving' });
      return;
    }

    var saveBtn = $('save-btn');
    DS.setProcessing(saveBtn, true);
    setTimeout(function () {   // fake network delay
      DS.setProcessing(saveBtn, false);
      savedJson = JSON.stringify(buildUiconf());
      showAllErrors = false;
      touched = {};
      update();
      sendBeacon();
      DS.showToast({ type: 'success', message: 'Player saved' });
    }, 600);
  });

  $('cancel-btn').addEventListener('click', function () {
    if (!isDirty()) return;
    var saved = JSON.parse(savedJson);
    var config = saved.plugins && saved.plugins.freePreview;
    uiconfBase = clone(saved);
    if (uiconfBase.plugins) delete uiconfBase.plugins.freePreview;
    fp = emptySettings();
    applyConfig(config);
    showAllErrors = false;
    touched = {};
    overlayVisible = true;
    syncInputs();
    setJsonError('');
    $('uiconf-json').blur();
    update();
    DS.showToast({ type: 'info', message: 'Changes discarded' });
  });

  // Placeholder links (href="#") do nothing.
  document.addEventListener('click', function (e) {
    var link = e.target.closest('a[href="#"]');
    if (link) e.preventDefault();
  });

  // ----- Start -----
  savedJson = JSON.stringify(buildUiconf());
  syncInputs();
  update();
})();
