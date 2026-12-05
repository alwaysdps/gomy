/**
 * Gomy prototype interactions
 * Built screens: Preferences, Home, Route options
 * Based on Gomy UI Architecture (5 Dec 2026)
 */
(function () {
  'use strict';

  // ----------------------------
  // State
  // ----------------------------
  var state = {
    priority: 'mix',        // budget | fastest | mix
    walk: 'some',           // little | some | lots
    keepDry: true,
    oku: 'none',            // none | wheelchair | low_vision | slow_pace | heavy_bags
    mobility: false,        // derived
    preferShade: true,
    restStops: true,
    easyRead: false,        // larger text / higher contrast
    walkMode: true,
    train: true,
    ehail: true,
    simulateRain: false,
    selectedOption: 'a',
    from: 'KL Sentral',
    to: 'Bukit Bintang'
  };

  var demos = {
    apu: { from: 'APU', to: 'KLCC' },
    sentral: { from: 'KL Sentral', to: 'Bukit Bintang' },
    um: { from: 'UM', to: 'Bukit Bintang' }
  };

  // ----------------------------
  // Elements
  // ----------------------------
  var screens = Array.prototype.slice.call(document.querySelectorAll('.screen[data-screen]'));
  var protoTabs = Array.prototype.slice.call(document.querySelectorAll('.proto-tab[data-target]'));

  var prefSummaryLabel = document.getElementById('prefSummaryLabel');
  var resultsPriorityLabel = document.getElementById('resultsPriorityLabel');

  var fromInput = document.getElementById('fromInput');
  var toInput = document.getElementById('toInput');
  var mapPickHint = document.getElementById('mapPickHint');
  var btnFromMap = document.getElementById('btnFromMap');
  var btnToMap = document.getElementById('btnToMap');
  var btnFromLocation = document.getElementById('btnFromLocation');

  var simulateRain = document.getElementById('simulateRain');
  var rainStatus = document.getElementById('rainStatus');
  var rainStatusText = document.getElementById('rainStatusText');
  var rainStatusBadge = document.getElementById('rainStatusBadge');
  var rainStatusResults = document.getElementById('rainStatusResults');
  var rainStatusResultsText = document.getElementById('rainStatusResultsText');
  var mobilityNotice = document.getElementById('mobilityNotice');

  var loadingOverlay = document.getElementById('loadingOverlay');
  var mapTripPillText = document.querySelector('.map-trip-pill-text');

  // ----------------------------
  // Screen navigation
  // ----------------------------
  function showScreen(name) {
    screens.forEach(function (screen) {
      screen.classList.toggle('screen-active', screen.dataset.screen === name);
    });
    protoTabs.forEach(function (tab) {
      var active = tab.dataset.target === name;
      tab.classList.toggle('proto-tab-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    // reset map-pick hint when leaving home
    if (name !== 'home') clearPickMode();
    // stop live GPS tracking when leaving journey
    if (name !== 'journey') {
      journeyActive = false;
      stopLiveLocationTracking();
    }
    refreshMapsForScreen(name);
  }

  protoTabs.forEach(function (tab) {
    tab.addEventListener('click', function () { showScreen(tab.dataset.target); });
  });

  // Nav buttons
  on('btnShowRoutes', 'click', function () { showScreen('home'); });
  on('btnOpenPrefs', 'click', function () { showScreen('preferences'); });
  on('btnOpenPrefsFromResults', 'click', function () { showScreen('preferences'); });
  on('btnBackToHome', 'click', function () { showScreen('home'); });

  // ----------------------------
  // Preferences
  // ----------------------------
  function priorityLabel(value) {
    if (value === 'budget') return 'Save money';
    if (value === 'fastest') return 'Get there fast';
    return 'A mix';
  }
  function priorityLabelInline(value) {
    if (value === 'budget') return 'a budget';
    if (value === 'fastest') return 'a fastest';
    return 'an a mix';
  }
  function priorityLabelShort(value) {
    if (value === 'budget') return 'Save money';
    if (value === 'fastest') return 'Get there fast';
    return 'A mix';
  }

  function okuLabel(v) {
    if (v === 'wheelchair') return 'Wheelchair/stroller';
    if (v === 'low_vision') return 'Low vision';
    if (v === 'slow_pace') return 'Elderly/slow pace';
    if (v === 'heavy_bags') return 'Heavy bags';
    return 'No specific needs';
  }
  function isOkuActive() { return state.oku && state.oku !== 'none'; }

  function applyOkuUi() {
    document.body.classList.toggle('easy-read', !!state.easyRead);
    document.body.classList.toggle('oku-low-vision', state.oku === 'low_vision');

    var note = document.getElementById('resultsOkuNote');
    if (note) {
      if (isOkuActive()) {
        var msg = 'Tailored for ' + okuLabel(state.oku).toLowerCase() + ': shorter walks, clearer guidance.';
        if (state.restStops) msg += ' Rest points suggested where available.';
        if (state.oku === 'wheelchair' || state.oku === 'heavy_bags') msg += ' Prefer easier pickup/drop-off points; stairs/lifts not checked live.';
        note.textContent = msg;
        note.style.display = 'block';
      } else {
        note.style.display = 'none';
        note.textContent = '';
      }
    }

    var homePill = document.getElementById('okuHomePill');
    var homePillText = document.getElementById('okuHomePillText');
    if (homePill) {
      if (isOkuActive() || state.easyRead) {
        homePill.style.display = 'inline-flex';
        if (homePillText) homePillText.textContent = isOkuActive() ? ('OKU mode: ' + okuLabel(state.oku)) : 'Easy-read mode on';
      } else {
        homePill.style.display = 'none';
      }
    }

    // Show/hide rest point markers on maps
    refreshRestMarkers();
  }

  function syncPreferenceUI() {
    state.mobility = isOkuActive();

    // Summary labels
    if (prefSummaryLabel) prefSummaryLabel.textContent = isOkuActive() ? okuLabel(state.oku) : priorityLabelShort(state.priority);
    if (resultsPriorityLabel) resultsPriorityLabel.textContent = state.priority === 'mix' ? 'a mix' : (state.priority === 'budget' ? 'save money' : 'get there fast');

    // Radio-like chips
    var radioPrefs = ['priority', 'walk', 'keep_dry', 'oku', 'shade', 'rest', 'easyread'];
    radioPrefs.forEach(function (prefName) {
      var chips = Array.prototype.slice.call(document.querySelectorAll('.chip[data-pref="' + prefName + '"]'));
      chips.forEach(function (chip) {
        var val = chip.dataset.value;
        var isOn = false;
        if (prefName === 'priority') isOn = val === state.priority;
        if (prefName === 'walk') isOn = val === state.walk;
        if (prefName === 'keep_dry') isOn = (val === 'true') === state.keepDry;
        if (prefName === 'oku') isOn = val === state.oku;
        if (prefName === 'shade') isOn = (val === 'true') === state.preferShade;
        if (prefName === 'rest') isOn = (val === 'true') === state.restStops;
        if (prefName === 'easyread') isOn = (val === 'true') === state.easyRead;
        chip.classList.toggle('chip-on', isOn);
        chip.setAttribute('aria-checked', isOn ? 'true' : 'false');
      });
    });

    // Multi-select chips (transport)
    syncTransportChip('walkMode', state.walkMode);
    syncTransportChip('train', state.train);
    syncTransportChip('ehail', state.ehail);

    // Mobility notice
    if (mobilityNotice) {
      mobilityNotice.style.display = isOkuActive() ? 'flex' : 'none';
      var text = document.getElementById('mobilityNoticeText') || mobilityNotice.querySelector('span');
      if (text) {
        if (state.oku === 'wheelchair') text.textContent = 'Wheelchair/stroller mode: shorter walks, safer crossings preferred. Stairs, lifts and kerbs are not checked yet.';
        else if (state.oku === 'low_vision') text.textContent = 'Low-vision mode: larger text, clearer steps, simpler routes. Crossings and kerbs are not checked live yet.';
        else if (state.oku === 'slow_pace') text.textContent = 'Slow-pace mode: shorter walks, calmer pacing, and rest points when available.';
        else if (state.oku === 'heavy_bags') text.textContent = 'Heavy-bags mode: shorter walks and fewer transfers where possible.';
        else text.textContent = "Stairs, lifts and kerbs are not checked yet. If you need step-free access, please confirm with the station or building.";
      }
    }

    applyOkuUi();
  }

  function syncTransportChip(prefName, isOn) {
    var chip = document.querySelector('.chip[data-pref="' + prefName + '"]');
    if (!chip) return;
    chip.classList.toggle('chip-on', isOn);
    chip.setAttribute('aria-pressed', isOn ? 'true' : 'false');
  }

  // Handle chip clicks
  Array.prototype.slice.call(document.querySelectorAll('.chip[data-pref]')).forEach(function (chip) {
    chip.addEventListener('click', function () {
      var pref = chip.dataset.pref;
      var val = chip.dataset.value;

      if (pref === 'priority') state.priority = val;
      else if (pref === 'walk') state.walk = val;
      else if (pref === 'keep_dry') state.keepDry = (val === 'true');
      else if (pref === 'oku') {
        state.oku = val;
        state.mobility = (val !== 'none');
        // Keep UI honest: nudge walking limit for needs that benefit from shorter walks.
        if (val === 'wheelchair' || val === 'slow_pace' || val === 'heavy_bags') state.walk = 'little';
        if (val === 'low_vision') { state.preferShade = true; state.easyRead = true; }
        if (val === 'slow_pace' || val === 'wheelchair') state.restStops = true;
        if (val === 'none') { state.easyRead = false; }
      }
      else if (pref === 'shade') {
        state.preferShade = (val === 'true');
      }
      else if (pref === 'rest') {
        state.restStops = (val === 'true');
      }
      else if (pref === 'walkMode') {
        state.walkMode = !state.walkMode;
        if (!state.walkMode && !state.train && !state.ehail) state.walkMode = true;
      }
      else if (pref === 'train') {
        state.train = !state.train;
        if (!state.walkMode && !state.train && !state.ehail) state.train = true;
      }
      else if (pref === 'ehail') {
        state.ehail = !state.ehail;
        if (!state.walkMode && !state.train && !state.ehail) state.ehail = true;
      }
      syncPreferenceUI();
    });
  });

  // ----------------------------
  // Rain status / simulate
  // ----------------------------
  function syncRainUI() {
    var isRaining = !!state.simulateRain;
    var text = isRaining ? 'Raining at your start now' : 'No rain at your start now';

    if (rainStatus) rainStatus.classList.toggle('is-raining', isRaining);
    if (rainStatusText) rainStatusText.textContent = text;
    if (rainStatusBadge) rainStatusBadge.style.display = isRaining ? 'inline-flex' : 'none';

    if (rainStatusResults) rainStatusResults.classList.toggle('is-raining', isRaining);
    if (rainStatusResultsText) {
      rainStatusResultsText.textContent = isRaining ? 'Raining at your start now (simulated)' : 'No rain at your start now';
    }
  }

  if (simulateRain) {
    simulateRain.addEventListener('change', function () {
      state.simulateRain = simulateRain.checked;
      syncRainUI();
    });
  }

  // ----------------------------
  // Demo trips
  // ----------------------------
  var demoChips = Array.prototype.slice.call(document.querySelectorAll('.demo-chip[data-demo]'));
  demoChips.forEach(function (chip) {
    chip.addEventListener('click', function () {
      var key = chip.dataset.demo;
      var demo = demos[key];
      if (!demo) return;
      state.from = demo.from;
      state.to = demo.to;
      if (fromInput) fromInput.value = demo.from;
      if (toInput) toInput.value = demo.to;
      demoChips.forEach(function (c) { c.classList.toggle('demo-chip-active', c === chip); });
      clearPickMode();
      state.resolvedFrom = null; state.resolvedTo = null; state.computedRoutes = null;
      syncTripSummary();
    });
  });

  function syncTripSummary() {
    var from = (fromInput && fromInput.value.trim()) || state.from;
    var to = (toInput && toInput.value.trim()) || state.to;
    state.from = from;
    state.to = to;
    if (mapTripPillText) {
      mapTripPillText.innerHTML = escapeHtml(from) + ' <span class="map-trip-arrow">→</span> ' + escapeHtml(to);
    }
    if (homeMapObj && document.getElementById('screen-home') && document.getElementById('screen-home').classList.contains('screen-active')) {
      showHomeContextOnMap();
    }
  }
  function invalidateRoutes() { state.computedRoutes = null; /* keep resolved if it matches? simplest: clear */ }
  if (fromInput) fromInput.addEventListener('input', function(){ state.resolvedFrom = null; state.computedRoutes = null; syncTripSummary(); });
  if (toInput) toInput.addEventListener('input', function(){ state.resolvedTo = null; state.computedRoutes = null; syncTripSummary(); });

  // ----------------------------
  // Map picking (prototype simulation)
  // ----------------------------
  var pickMode = null; // 'from' | 'to' | null

  function setPickMode(mode) {
    pickMode = mode;
    if (btnFromMap) btnFromMap.classList.toggle('small-btn-on', mode === 'from');
    if (btnToMap) btnToMap.classList.toggle('small-btn-on', mode === 'to');
    if (fromInput) fromInput.classList.toggle('is-picking', mode === 'from');
    if (toInput) toInput.classList.toggle('is-picking', mode === 'to');
    if (mapPickHint) {
      if (mode === 'from') mapPickHint.textContent = 'Tap the map to set your start point. (Prototype: click the map area to place it.)';
      else if (mode === 'to') mapPickHint.textContent = 'Tap the map to set your destination. (Prototype: click the map area to place it.)';
      else mapPickHint.textContent = '';
    }
  }
  function clearPickMode() { setPickMode(null); }

  if (btnFromMap) btnFromMap.addEventListener('click', function () { setPickMode(pickMode === 'from' ? null : 'from'); });
  if (btnToMap) btnToMap.addEventListener('click', function () { setPickMode(pickMode === 'to' ? null : 'to'); });

  // Clicking the home map while in pick mode simulates a map pick (fallback when Leaflet unavailable).
  var homeMap = document.querySelector('#screen-home .map-area');
  if (homeMap) {
    homeMap.addEventListener('click', function (e) {
      if (homeMapObj) return; // Leaflet map handles clicks
      if (homeMap._didDragMap) return;
      if (e.target.closest('button') || e.target.closest('a')) return;
      if (!pickMode) return;
      if (pickMode === 'from') {
        if (fromInput) fromInput.value = 'Pinned start';
        state.from = 'Pinned start';
      } else if (pickMode === 'to') {
        if (toInput) toInput.value = 'Pinned destination';
        state.to = 'Pinned destination';
      }
      syncTripSummary();
      clearPickMode();
    });
  }

  function wireHomeMapPick() {
    if (!homeMapObj || homeMapObj._pickWired) return;
    homeMapObj._pickWired = true;
    homeMapObj.on('click', function (e) {
      if (!pickMode) return;
      var lat = e.latlng.lat, lng = e.latlng.lng;
      var label = lat.toFixed(4) + ', ' + lng.toFixed(4);
      var text = pickMode === 'from' ? ('Pinned start (' + label + ')') : ('Pinned destination (' + label + ')');
      if (pickMode === 'from') {
        if (fromInput) fromInput.value = text;
        state.from = text;
        state.resolvedFrom = { lat: lat, lng: lng, label: text };
      } else {
        if (toInput) toInput.value = text;
        state.to = text;
        state.resolvedTo = { lat: lat, lng: lng, label: text };
      }
      state.computedRoutes = null;
      syncTripSummary();
      clearPickMode();
      showHomeContextOnMap();
      // Auto-compute real path when both ends are known.
      computeRoutesForInputs().then(function(){ showHomeContextOnMap(); if (resultsMapObj) drawRouteOnMap(resultsMapObj, state.selectedOption || 'a', 'results'); }).catch(function(){});
    });
  }

  // "My location" using real device GPS position
  if (btnFromLocation) {
    btnFromLocation.addEventListener('click', function () {
      if (!('geolocation' in navigator)) {
        alert('Geolocation is not supported on this browser.');
        return;
      }
      if (fromInput) fromInput.value = 'Locating...';
      navigator.geolocation.getCurrentPosition(function (pos) {
        var lat = pos.coords.latitude;
        var lng = pos.coords.longitude;
        var label = 'My location (' + lat.toFixed(4) + ', ' + lng.toFixed(4) + ')';
        if (fromInput) fromInput.value = label;
        state.from = label;
        state.resolvedFrom = { lat: lat, lng: lng, label: label };
        state.computedRoutes = null; // force recompute for new start
        syncTripSummary();
        clearPickMode();
        showHomeContextOnMap();
        // Compute real walking path from current location automatically (checked for this input).
        computeRoutesForInputs().then(function(){ showHomeContextOnMap(); if (resultsMapObj) drawRouteOnMap(resultsMapObj, state.selectedOption || 'a', 'results'); }).catch(function(){});
      }, function (err) {
        if (fromInput) fromInput.value = 'My location (GPS error)';
        state.from = 'My location (GPS error)';
        alert('Could not get your location. Please check browser location permissions.');
        syncTripSummary();
      }, { enableHighAccuracy: true, timeout: 8000 });
    });
  }

  // ----------------------------
  // Find routes -> loading -> results
  // ----------------------------
  on('btnFindRoutes', 'click', function () {
    syncTripSummary();
    clearPickMode();
    showLoadingThenResults();
  });

  // Allow Enter in To field to trigger search (matches architecture: "Runs on Enter only")
  [fromInput, toInput].forEach(function (input) {
    if (!input) return;
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        syncTripSummary();
        clearPickMode();
        showLoadingThenResults();
      }
    });
  });

  async function showLoadingThenResults() {
    if (loadingOverlay) {
      loadingOverlay.classList.add('is-visible');
      loadingOverlay.setAttribute('aria-hidden', 'false');
    }
    // Resolve user inputs and compute real walkable routes (checked for every route search).
    try {
      await computeRoutesForInputs();
    } catch (e) {
      console.warn('Route compute failed, using fallback', e);
    }
    // small UX delay
    await new Promise(function (r) { setTimeout(r, 500); });
    if (loadingOverlay) {
      loadingOverlay.classList.remove('is-visible');
      loadingOverlay.setAttribute('aria-hidden', 'true');
    }
    prepareResults();
    // Refresh home/route context with resolved points
    showHomeContextOnMap();
    showScreen('results');
  }

  function prepareResults() {
    syncPreferenceUI();
    syncRainUI();
    syncTripSummary();
    renderOptionsForState();
  }

  // ----------------------------
  // Option cards / selection
  // ----------------------------
  var optionCards = Array.prototype.slice.call(document.querySelectorAll('.option-card[data-option]'));
  var mapRouteA = document.getElementById('mapRouteA');
  var mapRouteB = document.getElementById('mapRouteB');
  var mapRouteC = document.getElementById('mapRouteC');
  var stepsA = document.getElementById('stepsA');
  var stepsB = document.getElementById('stepsB');
  var stepsC = document.getElementById('stepsC');

  var btnStartJourney = document.getElementById('btnStartJourney');
  var startJourneyNote = document.getElementById('startJourneyNote');
  var btnEndJourney = document.getElementById('btnEndJourney');
  var btnEndJourneySecondary = document.getElementById('btnEndJourneySecondary');

  function selectOption(optionId, opts) {
    var options = opts || {};
    state.selectedOption = optionId;
    optionCards.forEach(function (card) {
      var selected = card.dataset.option === optionId;
      card.classList.toggle('option-card-selected', selected);
      card.setAttribute('aria-pressed', selected ? 'true' : 'false');
      // Show steps only for selected card
      var steps = card.querySelector('.option-steps');
      if (steps) steps.style.display = selected ? 'block' : 'none';
    });

    // Legacy SVG route toggles (kept harmless if present)
    if (mapRouteA) mapRouteA.style.display = optionId === 'a' ? 'block' : 'none';
    if (mapRouteB) mapRouteB.style.display = optionId === 'b' ? 'block' : 'none';
    if (mapRouteC) mapRouteC.style.display = optionId === 'c' ? 'block' : 'none';
    var mapRouteD = document.getElementById('mapRouteD');
    if (mapRouteD) mapRouteD.style.display = optionId === 'd' ? 'block' : 'none';

    // Live Leaflet route
    if (resultsMapObj && typeof L !== 'undefined') {
      drawRouteOnMap(resultsMapObj, optionId, 'results');
    }

    syncStartJourneyNote();

    if (options.startJourney) {
      startJourney();
    }
  }

  function getSelectedOptionMeta() {
    var metas = {
      a: { name: 'Train + Walk', minutes: 19, price: '~RM1.60', note: 'Train + Walk Â· 19 min Â· ~RM1.60' },
      b: { name: 'Grab / Bolt', minutes: 20, price: '~RM10â€“19', note: 'Grab / Bolt Â· 20 min Â· ~RM10â€“19' },
      c: { name: 'Walk only', minutes: 28, price: 'Free', note: 'Walk only Â· 28 min Â· Free' },
      d: { name: 'Shaded sidewalk route', minutes: 31, price: 'Free', note: 'Shaded sidewalk route Â· 31 min Â· more shade' }
    };
    return metas[state.selectedOption] || metas.a;
  }

  function syncStartJourneyNote() {
    if (!startJourneyNote) return;
    startJourneyNote.textContent = getSelectedOptionMeta().note;
  }

  optionCards.forEach(function (card) {
    card.addEventListener('click', function (e) {
      // Selecting a route starts the journey (prototype behavior).
      selectOption(card.dataset.option, { startJourney: true });
    });
    card.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectOption(card.dataset.option, { startJourney: true });
      }
    });
  });

  function renderOptionsForState() {
    // Prototype options (KL Sentral -> Bukit Bintang example)
    // a = Train + Walk, b = Grab/Bolt, c = Walk only, d = Shaded sidewalk route
    var cardA = document.querySelector('.option-card[data-option="a"]');
    var cardB = document.querySelector('.option-card[data-option="b"]');
    var cardC = document.querySelector('.option-card[data-option="c"]');
    var cardD = document.querySelector('.option-card[data-option="d"]');

    var showWalk = !!state.walkMode;
    var showTrain = !!state.train;
    var showEhail = !!state.ehail;
    var showShaded = !!state.walkMode && !!state.preferShade;

    if (cardA) cardA.style.display = showTrain ? '' : 'none';
    if (cardB) cardB.style.display = showEhail ? '' : 'none';
    if (cardC) cardC.style.display = showWalk ? '' : 'none';
    if (cardD) cardD.style.display = showShaded ? '' : 'none';

    // Pick a sensible default selection based on enabled modes + priority
    var visible = [];
    if (showTrain) visible.push('a');
    if (showWalk) visible.push('c');
    if (showShaded) visible.push('d');
    if (showEhail) visible.push('b');
    if (visible.length === 0) visible.push('c');

    var preferred = state.selectedOption;
    if (visible.indexOf(preferred) === -1) preferred = visible[0];

    if (state.priority === 'budget') preferred = showTrain ? 'a' : (showWalk ? 'c' : 'b');
    else if (state.priority === 'fastest') preferred = showTrain ? 'a' : (showEhail ? 'b' : 'c');
    else preferred = showTrain ? 'a' : (showShaded ? 'd' : (showWalk ? 'c' : 'b'));

    // If user explicitly prefers shade and walking is available, bias to shaded walking.
    if (state.preferShade && showShaded && !showTrain && !showEhail) preferred = 'd';

    // OKU-friendly bias (prototype): prefer less walking / easier pickup when selected.
    if (isOkuActive()) {
      if (state.oku === 'wheelchair' || state.oku === 'heavy_bags') preferred = showEhail ? 'b' : (showTrain ? 'a' : (showWalk ? 'c' : preferred));
      else if (state.oku === 'slow_pace') preferred = showTrain ? 'a' : (showEhail ? 'b' : (showShaded ? 'd' : 'c'));
      else if (state.oku === 'low_vision') preferred = showTrain ? 'a' : (showEhail ? 'b' : preferred);
    }

    if (visible.indexOf(preferred) === -1) preferred = visible[0];
    selectOption(preferred);

    // Update summary count
    var resultsCount = document.getElementById('resultsCount');
    if (resultsCount) resultsCount.textContent = String(visible.length);
  }

  // ----------------------------
  // Live map data (Leaflet + OpenStreetMap)
  // ----------------------------
  var homeMapObj = null;
  var resultsMapObj = null;
  var journeyMapObj = null;
  var journeyUserMarker = null;
  var journeyAccuracyCircle = null;
  var resultsRouteLayer = null;
  var journeyRouteLayer = null;
  var homeContextLayer = null;
  var restMarkerLayer = null;
  var restPoints = [
    { name: 'KL Sentral benches (sheltered)', lat: 3.1339, lng: 101.6865, icon: '🪑', type: 'Rest point (sheltered seating)' },
    { name: 'NU Sentral seating area', lat: 3.1332, lng: 101.6869, icon: '🪑', type: 'Rest point (indoor seating)' },
    { name: 'Muzium Negara shaded rest area', lat: 3.1376, lng: 101.6871, icon: '🪑', type: 'Rest point (shade)' },
    { name: 'Pasar Seni sheltered seating', lat: 3.1424, lng: 101.6952, icon: '🪑', type: 'Rest point (sheltered)' },
    { name: 'Bukit Bintang seating (mall)', lat: 3.1469, lng: 101.7116, icon: '🪑', type: 'Rest point (indoor seating)' },
    { name: 'Accessible toilet (KL Sentral)', lat: 3.1343, lng: 101.6862, icon: '♿', type: 'Accessible facility (confirm on-site)' }
  ];

  var placeData = [
    { name: 'KL Sentral', lat: 3.1340, lng: 101.6860, icon: '🚆', cat: 'transit', type: 'Transit hub' },
    { name: 'Muzium Negara', lat: 3.1372, lng: 101.6873, icon: '🚆', cat: 'transit', type: 'MRT station' },
    { name: 'Pasar Seni', lat: 3.1427, lng: 101.6954, icon: '🚆', cat: 'transit', type: 'LRT/MRT station' },
    { name: 'Merdeka', lat: 3.1412, lng: 101.6982, icon: '🚆', cat: 'transit', type: 'MRT station' },
    { name: 'Bukit Bintang', lat: 3.1466, lng: 101.7110, icon: '🚆', cat: 'transit', type: 'MRT/Monorail' },
    { name: 'KLCC', lat: 3.1580, lng: 101.7123, icon: '🗼', cat: 'landmark', type: 'Landmark area' },
    { name: 'Petronas Twin Towers', lat: 3.1579, lng: 101.7116, icon: '🏙️', cat: 'landmark', type: 'Landmark' },
    { name: 'Pavilion KL', lat: 3.1489, lng: 101.7134, icon: '🛍️', cat: 'mall', type: 'Shopping mall' },
    { name: 'Suria KLCC', lat: 3.1574, lng: 101.7120, icon: '🛍️', cat: 'mall', type: 'Shopping mall' },
    { name: 'Central Market', lat: 3.1456, lng: 101.6953, icon: '🛍️', cat: 'mall', type: 'Market' },
    { name: 'Berjaya Times Square', lat: 3.1422, lng: 101.7105, icon: '🛍️', cat: 'mall', type: 'Mall' },
    { name: 'Chinatown (Petaling St)', lat: 3.1436, lng: 101.6972, icon: '🏮', cat: 'culture', type: 'Cultural area' },
    { name: 'KLCC Park', lat: 3.1556, lng: 101.7149, icon: '🌳', cat: 'park', type: 'Park' },
    { name: 'Perdana Botanical Garden', lat: 3.1430, lng: 101.6848, icon: '🌳', cat: 'park', type: 'Park' },
    { name: 'Bukit Nanas Forest Reserve', lat: 3.1528, lng: 101.7036, icon: '🌳', cat: 'park', type: 'Forest reserve' },
    { name: 'Jalan Alor', lat: 3.1458, lng: 101.7087, icon: '🍜', cat: 'food', type: 'Food street' },
    { name: 'Brickfields', lat: 3.1283, lng: 101.6845, icon: '🍛', cat: 'food', type: 'Food area' },
    { name: 'Kampung Baru', lat: 3.1618, lng: 101.7068, icon: '🏘️', cat: 'culture', type: 'Local neighborhood' },
    { name: 'Chow Kit', lat: 3.1638, lng: 101.6984, icon: '🧺', cat: 'mall', type: 'Market area' },
    { name: 'Bangsar', lat: 3.1295, lng: 101.6703, icon: '☕', cat: 'food', type: 'Dining & lifestyle area' },
    { name: 'Mid Valley City', lat: 3.1187, lng: 101.6774, icon: '🛍️', cat: 'mall', type: 'Mall & offices' },
    { name: 'TRX', lat: 3.1425, lng: 101.7186, icon: '🏙️', cat: 'landmark', type: 'Business district' },
    { name: 'Muzium Negara (Museum)', lat: 3.1379, lng: 101.6869, icon: '🏛️', cat: 'culture', type: 'Museum' },
    { name: 'Islamic Arts Museum', lat: 3.1416, lng: 101.6897, icon: '🏛️', cat: 'culture', type: 'Museum' },
    { name: 'National Mosque', lat: 3.1419, lng: 101.6918, icon: '🕌', cat: 'culture', type: 'Landmark' },
    { name: 'Hospital Kuala Lumpur', lat: 3.1712, lng: 101.7018, icon: '🏥', cat: 'health', type: 'Hospital' },
    { name: 'University of Malaya', lat: 3.1203, lng: 101.6544, icon: '🎓', cat: 'edu', type: 'University' }
  ];

  function makePlaceIcon(place, showLabel) {
    var label = showLabel ? '<span class="place-pin-name">' + escapeHtml(place.name) + '</span>' : '';
    var cls = 'place-pin cat-' + place.cat + (showLabel ? ' place-pin-label' : ' place-pin-compact');
    return L.divIcon({
      className: cls,
      html: '<div class="place-pin-inner"><span class="place-pin-icon" aria-hidden="true">' + place.icon + '</span>' + label + '</div>',
      iconSize: showLabel ? [120, 34] : [30, 30],
      iconAnchor: showLabel ? [10, 34] : [15, 15]
    });
  }

  function addPlaceMarkers(map) {
    // Curated places to avoid clutter. Labels only for key hubs; others show icon + tooltip.
    var labelNames = ['KL Sentral', 'Bukit Bintang', 'KLCC', 'Central Market', 'KLCC Park'];
    var featured = ['KL Sentral','Muzium Negara','Pasar Seni','Merdeka','Bukit Bintang','KLCC','Petronas Twin Towers','Pavilion KL','Suria KLCC','Central Market','Berjaya Times Square','Chinatown (Petaling St)','KLCC Park','Perdana Botanical Garden','Bukit Nanas Forest Reserve','Jalan Alor','Brickfields','Kampung Baru','Chow Kit','Bangsar','Mid Valley City','TRX','Muzium Negara (Museum)','Islamic Arts Museum','National Mosque','University of Malaya','Hospital Kuala Lumpur'];
    placeData.forEach(function (p) {
      if (featured.indexOf(p.name) === -1) return;
      var showLabel = labelNames.indexOf(p.name) !== -1;
      var marker = L.marker([p.lat, p.lng], { icon: makePlaceIcon(p, showLabel), interactive: true, keyboard: false, riseOnHover: true }).addTo(map);
      marker.bindTooltip('<strong>' + escapeHtml(p.name) + '</strong><br><span style="color:#647573">' + escapeHtml(p.type) + '</span>', { direction: 'top', offset: [0, -10], opacity: 0.98 });
    });
    addRestMarkers(map);
  }

  function addRestMarkers(map) {
    if (!map || typeof L === 'undefined') return;
    // remove previous for this map
    if (map._restLayer) { try { map.removeLayer(map._restLayer); } catch (e) {} }
    var group = L.layerGroup();
    if (state.restStops || isOkuActive()) {
      restPoints.forEach(function (p) {
        var icon = L.divIcon({
          className: 'place-pin cat-rest place-pin-compact',
          html: '<div class="place-pin-inner"><span class="place-pin-icon" aria-hidden="true">' + p.icon + '</span></div>',
          iconSize: [30,30], iconAnchor: [15,15]
        });
        L.marker([p.lat, p.lng], { icon: icon, keyboard: false, riseOnHover: true })
          .addTo(group)
          .bindTooltip('<strong>' + escapeHtml(p.name) + '</strong><br><span style="color:#647573">' + escapeHtml(p.type) + '</span>', { direction: 'top', offset: [0, -10], opacity: 0.98 });
      });
      group.addTo(map);
    }
    map._restLayer = group;
  }

  function refreshRestMarkers() {
    [homeMapObj, resultsMapObj, journeyMapObj].forEach(function (m) { if (m) addRestMarkers(m); });
  }

  function createBaseMap(containerId, center, zoom) {
    var map = L.map(containerId, { zoomControl: true, preferCanvas: true }).setView(center, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 20,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);
    // keep zoom control out of the top overlay area
    map.zoomControl.setPosition('bottomright');
    addPlaceMarkers(map);
    return map;
  }

  // ----------------------------
  // Real routing (OSRM + OSM/Nominatim) so paths follow walkable roads/footways
  // ----------------------------
  var knownPlaceCoords = {
    'kl sentral': [3.1334,101.6861],
    'bukit bintang': [3.1468,101.7112],
    'pavilion kl': [3.1489,101.7134],
    'pavilion': [3.1489,101.7134],
    'klcc': [3.1577,101.7122],
    'apu': [3.0553,101.7009],
    'asia pacific university': [3.0553,101.7009],
    'um': [3.1203,101.6544],
    'universiti malaya': [3.1203,101.6544],
    'university of malaya': [3.1203,101.6544],
    'pasar seni': [3.1427,101.6954],
    'central market': [3.1456,101.6953],
    'muzium negara': [3.1372,101.6873],
    'merdeka': [3.1412,101.6982],
    'mid valley': [3.1187,101.6774],
    'bangsar': [3.1295,101.6703],
    'trx': [3.1425,101.7186],
    'chow kit': [3.1638,101.6984]
  };

  function parseLatLngFromText(text) {
    if (!text) return null;
    var m = String(text).match(/(-?d+(?:.d+)?)s*,s*(-?d+(?:.d+)?)/);
    if (!m) return null;
    var lat = parseFloat(m[1]), lng = parseFloat(m[2]);
    if (isNaN(lat) || isNaN(lng)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return [lat, lng];
  }

  function lookupKnownPlace(text) {
    var t = String(text || '').trim().toLowerCase();
    if (!t) return null;
    if (knownPlaceCoords[t]) return knownPlaceCoords[t];
    // also match "Pinned start (3.1334, 101.6861)" etc.
    var p = parseLatLngFromText(t);
    if (p) return p;
    // try contains match
    var keys = Object.keys(knownPlaceCoords);
    for (var i=0;i<keys.length;i++){ if (t.indexOf(keys[i]) !== -1) return knownPlaceCoords[keys[i]]; }
    return null;
  }

  async function resolvePlace(text) {
    var raw = String(text || '').trim();
    var known = lookupKnownPlace(raw);
    if (known) return { lat: known[0], lng: known[1], label: raw };
    var parsed = parseLatLngFromText(raw);
    if (parsed) return { lat: parsed[0], lng: parsed[1], label: raw };
    // Fallback: Nominatim geocode (no type-ahead; only on explicit route search)
    try {
      var url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=my&q=' + encodeURIComponent(raw + ', Kuala Lumpur');
      var res = await fetch(url, { headers: { 'Accept': 'application/json' } });
      if (res.ok) {
        var data = await res.json();
        if (data && data[0]) return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon), label: raw };
      }
    } catch (e) { /* ignore */ }
    // final fallback: KL Sentral
    return { lat: 3.1334, lng: 101.6861, label: raw || 'KL Sentral' };
  }

  async function fetchOsrm(profile, from, to) {
    var coords = from.lng + ',' + from.lat + ';' + to.lng + ',' + to.lat;
    var url = 'https://router.project-osrm.org/route/v1/' + profile + '/' + coords + '?overview=full&geometries=geojson&steps=false';
    var res = await fetch(url);
    if (!res.ok) throw new Error('Routing failed');
    var data = await res.json();
    if (!data.routes || !data.routes[0] || !data.routes[0].geometry || !data.routes[0].geometry.coordinates) throw new Error('No route');
    var line = data.routes[0].geometry.coordinates.map(function (c) { return [c[1], c[0]]; }); // to [lat,lng]
    return { coords: line, distance: data.routes[0].distance, duration: data.routes[0].duration };
  }

  async function computeRoutesForInputs() {
    var fromText = (fromInput && fromInput.value.trim()) || state.from;
    var toText = (toInput && toInput.value.trim()) || state.to;
    var from = await resolvePlace(fromText);
    var to = await resolvePlace(toText);
    state.resolvedFrom = from;
    state.resolvedTo = to;
    state.computedRoutes = state.computedRoutes || {};

    // pick a rail transfer point (demo: Muzium Negara) for train+walk option
    var station = { lat: 3.1372, lng: 101.6873, label: 'Muzium Negara' };
    var station2 = { lat: 3.1466, lng: 101.7110, label: 'Bukit Bintang' };
    // if destination is closer to KLCC etc, keep simple; demo stations are fine

    async function safe(profile, a, b) {
      try { return await fetchOsrm(profile, a, b); } catch (e) { return null; }
    }

    var walkDirect = await safe('foot', from, to);
    var drive = await safe('driving', from, to);
    var walk1 = await safe('foot', from, station);
    var walk2 = await safe('foot', station2, to);

    if (walkDirect && walkDirect.coords && walkDirect.coords.length > 1) {
      state.computedRoutes.c = { walk: walkDirect.coords, distance: walkDirect.distance, duration: walkDirect.duration };
      // shaded variant: same real foot path for now (no separate shade dataset) but marked as preferred/comfort
      state.computedRoutes.d = { walk: walkDirect.coords, shaded: walkDirect.coords.slice(0, Math.max(2, Math.floor(walkDirect.coords.length*0.55))), distance: walkDirect.distance, duration: walkDirect.duration };
    }
    if (drive && drive.coords && drive.coords.length > 1) {
      state.computedRoutes.b = { drive: drive.coords, distance: drive.distance, duration: drive.duration };
    }
    if (walk1 && walk2 && walk1.coords.length > 1 && walk2.coords.length > 1) {
      state.computedRoutes.a = {
        walk1: walk1.coords,
        rail: [ [station.lat, station.lng], [3.1402,101.6935], [3.1427,101.7005], [station2.lat, station2.lng] ],
        walk2: walk2.coords,
        distance: (walk1.distance||0) + (walk2.distance||0) + 2500,
        duration: (walk1.duration||0) + (walk2.duration||0) + 900
      };
    }
  }

  function routeCoordsFor(optionId) {
    // Prefer real computed routes (follows roads/footways, avoids buildings).
    var cr = state.computedRoutes && state.computedRoutes[optionId];
    if (cr) return cr;

    // Demo fallback geometry (approx) around KL Sentral -> Bukit Bintang.
    if (optionId === 'a') {
      return {
        walk1: [[3.1334,101.6861],[3.1352,101.6866],[3.1372,101.6873]],
        rail:  [[3.1372,101.6873],[3.1402,101.6935],[3.1427,101.7005],[3.1466,101.7110]],
        walk2: [[3.1466,101.7110],[3.1478,101.7128]]
      };
    }
    if (optionId === 'b') {
      return { drive: [[3.1334,101.6861],[3.1365,101.6895],[3.1405,101.6965],[3.1435,101.7050],[3.1478,101.7128]] };
    }
    if (optionId === 'c') {
      return { walk: [[3.1334,101.6861],[3.1365,101.6890],[3.1400,101.6950],[3.1432,101.7025],[3.1455,101.7085],[3.1478,101.7128]] };
    }
    // d shaded sidewalk
    return { walk: [[3.1334,101.6861],[3.1368,101.6865],[3.1408,101.6908],[3.1445,101.6975],[3.1470,101.7055],[3.1490,101.7098],[3.1478,101.7128]], shaded: [[3.1368,101.6865],[3.1408,101.6908],[3.1445,101.6975],[3.1470,101.7055]] };
  }

  function drawRouteOnMap(map, optionId, layerRefName) {
    var group = L.layerGroup();
    var r = routeCoordsFor(optionId);
    var hasComputed = !!(state.computedRoutes && state.computedRoutes[optionId]);
    var useDemo = hasComputed || (!state.resolvedFrom && !state.resolvedTo);

    function addLine(coords, opts) { if (coords && coords.length > 1) return L.polyline(coords, opts).addTo(group); }

    if (useDemo) {
      if (optionId === 'a') {
        addLine(r.walk1, { color: '#2BB3A0', weight: 8, opacity: 0.35 });
        addLine(r.walk1, { color: '#1D4ED8', weight: 4, opacity: 0.9, dashArray: '2 8' });
        addLine(r.rail,  { color: '#FFFFFF', weight: 7, opacity: 1 });
        addLine(r.rail,  { color: '#047940', weight: 5, opacity: 1 });
        addLine(r.walk2, { color: '#2BB3A0', weight: 8, opacity: 0.35 });
        addLine(r.walk2, { color: '#1D4ED8', weight: 4, opacity: 0.9, dashArray: '2 8' });
      } else if (optionId === 'b') {
        addLine(r.drive, { color: '#FFFFFF', weight: 7, opacity: 1 });
        addLine(r.drive, { color: '#13213C', weight: 5, opacity: 0.95 });
      } else if (optionId === 'c') {
        addLine(r.walk,  { color: '#2BB3A0', weight: 8, opacity: 0.28 });
        addLine(r.walk,  { color: '#1D4ED8', weight: 4, opacity: 0.9, dashArray: '2 8' });
      } else {
        addLine(r.walk,   { color: '#2BB3A0', weight: 10, opacity: 0.25 });
        addLine(r.walk,   { color: '#1E8A6A', weight: 4.5, opacity: 0.95, dashArray: '2 8' });
        addLine(r.shaded, { color: '#7ED8B8', weight: 7, opacity: 0.6 });
      }
    }

    // start/end markers
    var start = (optionId === 'a') ? r.walk1[0] : (optionId === 'b' ? r.drive[0] : r.walk[0]);
    var end = (optionId === 'a') ? r.walk2[r.walk2.length - 1] : (optionId === 'b' ? r.drive[r.drive.length - 1] : r.walk[r.walk.length - 1]);

    L.circleMarker(start, { radius: 9, color: '#FFFFFF', weight: 3, fillColor: '#1D4ED8', fillOpacity: 1 }).addTo(group).bindTooltip('You are here', { permanent: true, direction: 'top', offset: [0, -12], className: 'map-label-you' });
    L.circleMarker(start, { radius: 18, color: '#1D4ED8', weight: 1, fillColor: '#1D4ED8', fillOpacity: 0.10, opacity: 0.25 }).addTo(group);
    var destLabel = 'To: ' + ((toInput && toInput.value.trim()) || state.to || 'Destination');
    L.circleMarker(end, { radius: 8, color: '#FFFFFF', weight: 3, fillColor: '#13213C', fillOpacity: 1 }).addTo(group).bindTooltip(escapeHtml(destLabel), { permanent: true, direction: 'top', offset: [0, -10], className: 'map-label-dest' });

    group.addTo(map);
    if (layerRefName === 'results') { if (resultsRouteLayer) map.removeLayer(resultsRouteLayer); resultsRouteLayer = group; }
    if (layerRefName === 'journey') { if (journeyRouteLayer) map.removeLayer(journeyRouteLayer); journeyRouteLayer = group; }

    var bounds = [];
    group.eachLayer(function (l) { if (l.getBounds) bounds.push(l.getBounds()); else if (l.getLatLng) bounds.push(L.latLngBounds([l.getLatLng(), l.getLatLng()])); });
    if (bounds.length) {
      var b = bounds[0];
      for (var i = 1; i < bounds.length; i++) b.extend(bounds[i]);
      // Show full direction/path clearly (pedestrian-friendly) while keeping it readable.
      map.fitBounds(b.pad(0.22), { animate: false, maxZoom: 17 });
    }
    return group;
  }

  function startEndForOption(optionId) {
    var r = routeCoordsFor(optionId || 'a');
    var start = (optionId === 'a') ? r.walk1[0] : (optionId === 'b' ? r.drive[0] : r.walk[0]);
    var end = (optionId === 'a') ? r.walk2[r.walk2.length - 1] : (optionId === 'b' ? r.drive[r.drive.length - 1] : r.walk[r.walk.length - 1]);
    if (state.resolvedFrom) start = [state.resolvedFrom.lat, state.resolvedFrom.lng];
    if (state.resolvedTo) end = [state.resolvedTo.lat, state.resolvedTo.lng];
    return { start: start, end: end };
  }

  function showHomeContextOnMap() {
    if (!homeMapObj || typeof L === 'undefined') return;
    if (homeContextLayer) { homeMapObj.removeLayer(homeContextLayer); homeContextLayer = null; }
    var pts = startEndForOption(state.selectedOption || 'a');
    var group = L.layerGroup();
    // Destination marker (kept visible as context)
    var destLabel = 'To: ' + ((toInput && toInput.value.trim()) || state.to || 'Destination');
    L.circleMarker(pts.end, { radius: 8, color: '#FFFFFF', weight: 3, fillColor: '#13213C', fillOpacity: 1 }).addTo(group)
      .bindTooltip(escapeHtml(destLabel), { permanent: true, direction: 'top', offset: [0, -10], className: 'map-label-dest' });
    // Show real route preview when available (follows walkable paths). Fallback to straight guide only if no route.
    var hasComputed = !!(state.computedRoutes && state.computedRoutes[state.selectedOption || 'a']);
    var r = routeCoordsFor(state.selectedOption || 'a');
    var preview = (r.walk1 && r.walk2) ? [].concat(r.walk1, r.rail || [], r.walk2) : (r.drive || r.walk || null);
    if (preview && preview.length > 1 && (hasComputed || (!state.resolvedFrom && !state.resolvedTo))) {
      L.polyline(preview, { color: '#FFFFFF', weight: 7, opacity: 0.9 }).addTo(group);
      L.polyline(preview, { color: '#1D4ED8', weight: 4, opacity: 0.85, dashArray: '2 8' }).addTo(group);
    } else if (state.resolvedFrom && state.resolvedTo && !hasComputed) {
      // waiting for real route computation; don't draw fake line through buildings
      // (markers show start/destination)
    } else {
      L.polyline([pts.start, pts.end], { color: '#6A7A87', weight: 2, opacity: 0.25, dashArray: '4 8' }).addTo(group);
    }
    // "You are here" marker (prominent)
    L.circleMarker(pts.start, { radius: 20, color: '#1D4ED8', weight: 1, fillColor: '#1D4ED8', fillOpacity: 0.10, opacity: 0.25 }).addTo(group);
    L.circleMarker(pts.start, { radius: 9, color: '#FFFFFF', weight: 3, fillColor: '#1D4ED8', fillOpacity: 1 }).addTo(group)
      .bindTooltip('You are here', { permanent: true, direction: 'top', offset: [0, -12], className: 'map-label-you' });
    group.addTo(homeMapObj);
    homeContextLayer = group;
    // Keep pedestrian zoom on start; route shows direction from current/start location.
    homeMapObj.setView(pts.start, 17, { animate: false });
  }

  function initLiveMaps() {
    if (typeof L === 'undefined') return;
    if (document.getElementById('homeMap') && !homeMapObj) {
      homeMapObj = createBaseMap('homeMap', [3.1334, 101.6861], 18);
      wireHomeMapPick();
      showHomeContextOnMap();
    }
    if (document.getElementById('resultsMap') && !resultsMapObj) {
      resultsMapObj = createBaseMap('resultsMap', [3.1334, 101.6861], 18);
    }
    if (document.getElementById('journeyMap') && !journeyMapObj) {
      journeyMapObj = createBaseMap('journeyMap', [3.1334, 101.6861], 18);
    }
  }

  function refreshMapsForScreen(name) {
    initLiveMaps();
    setTimeout(function () {
      if (name === 'home' && homeMapObj) { homeMapObj.invalidateSize(); showHomeContextOnMap(); }
      if (name === 'results' && resultsMapObj) { resultsMapObj.invalidateSize(); drawRouteOnMap(resultsMapObj, state.selectedOption || 'a', 'results'); }
      if (name === 'journey' && journeyMapObj) { journeyMapObj.invalidateSize(); drawRouteOnMap(journeyMapObj, state.selectedOption || 'a', 'journey'); }
    }, 60);
  }

  // ----------------------------
  // Free map movement (pan + wheel zoom) [SVG fallback only]
  // ----------------------------
  function initFreeMapMovement() {
    var containers = Array.prototype.slice.call(document.querySelectorAll('.map-area, .journey-live'));
    containers.forEach(function (container) {
      if (container.querySelector('.live-map')) return; // Leaflet handles movement
      var svg = container.querySelector('.map-svg');
      if (!svg) return;

      var state = { x: 0, y: 0, scale: 1, dragging: false, startX: 0, startY: 0, originX: 0, originY: 0, moved: false };
      container._mapState = state;

      function apply() { svg.style.transform = 'translate(' + state.x + 'px,' + state.y + 'px) scale(' + state.scale + ')'; }
      function reset() { state.x = 0; state.y = 0; state.scale = 1; state.moved = false; container._didDragMap = false; apply(); updateResetBtn(); }
      function updateResetBtn() { var btn = container.querySelector('.map-reset-btn'); if (!btn) return; var moved = Math.abs(state.x) > 2 || Math.abs(state.y) > 2 || Math.abs(state.scale - 1) > 0.02; btn.classList.toggle('is-visible', moved); }

      var resetBtn = document.createElement('button');
      resetBtn.className = 'map-reset-btn'; resetBtn.type = 'button'; resetBtn.setAttribute('aria-label', 'Recenter map');
      resetBtn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor" stroke="none"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>';
      resetBtn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); reset(); });
      container.appendChild(resetBtn);

      container.addEventListener('pointerdown', function (e) {
        if (e.button !== 0) return;
        if (e.target.closest('button, input, a, label, .demo-chip, .small-btn')) return;
        state.dragging = true; state.moved = false; state.startX = e.clientX; state.startY = e.clientY; state.originX = state.x; state.originY = state.y;
        container.classList.add('is-dragging');
        container.setPointerCapture && container.setPointerCapture(e.pointerId);
      });
      container.addEventListener('pointermove', function (e) {
        if (!state.dragging) return;
        var dx = e.clientX - state.startX; var dy = e.clientY - state.startY;
        if (Math.abs(dx) > 4 || Math.abs(dy) > 4) state.moved = true;
        if (state.moved) container._didDragMap = true;
        state.x = state.originX + dx; state.y = state.originY + dy; apply(); updateResetBtn();
      });
      function endDrag() { if (!state.dragging) return; state.dragging = false; container.classList.remove('is-dragging'); setTimeout(function () { container._didDragMap = false; }, 0); }
      container.addEventListener('pointerup', endDrag);
      container.addEventListener('pointercancel', endDrag);
      container.addEventListener('pointerleave', function () { if (state.dragging) endDrag(); });
      container.addEventListener('wheel', function (e) {
        e.preventDefault();
        var rect = container.getBoundingClientRect(); var cx = e.clientX - rect.left; var cy = e.clientY - rect.top;
        var prev = state.scale; var factor = e.deltaY < 0 ? 1.12 : 0.9; var next = Math.min(3.2, Math.max(0.75, prev * factor));
        state.x = cx - (cx - state.x) * (next / prev); state.y = cy - (cy - state.y) * (next / prev); state.scale = next;
        container._didDragMap = true; apply(); updateResetBtn(); setTimeout(function () { container._didDragMap = false; }, 0);
      }, { passive: false });
      container.addEventListener('dblclick', function (e) { if (e.target.closest('button, input, a, label')) return; e.preventDefault(); reset(); });
      apply();
    });
  }

  // ----------------------------
  // Utilities
  // ----------------------------
  function on(id, event, handler) {
    var el = document.getElementById(id);
    if (el) el.addEventListener(event, handler);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // ----------------------------
  // Journey (map-first live guidance prototype)
  // ----------------------------
  var journeyDefs = {
    a: {
      pathId: 'journeyPathA',
      totalMeters: 2200, // approx demo distance
      steps: [
        { title: 'Walk to Muzium Negara', meta: '40 m Â· about 3 min Â· covered walkway ahead', distance: 'Now', icon: 'walk', at: 0.00 },
        { title: 'Take Kajang line to Bukit Bintang', meta: '2 stops Â· 14 min Â· ~RM1.60 fare', distance: 'Next', icon: 'train', at: 0.18 },
        { title: 'Walk to destination', meta: '20 m Â· about 2 min Â· open air', distance: 'Then', icon: 'walk', at: 0.88 }
      ]
    },
    b: {
      pathId: 'journeyPathB',
      totalMeters: 2400,
      steps: [
        { title: 'Meet your Grab / Bolt', meta: 'Pickup near KL Sentral Â· confirm car details', distance: 'Now', icon: 'car', at: 0.00 },
        { title: 'Ride to Bukit Bintang', meta: '2.4 km Â· about 20 min Â· traffic not included', distance: 'Next', icon: 'car', at: 0.30 }
      ]
    },
    c: {
      pathId: 'journeyPathC',
      totalMeters: 2100,
      steps: [
        { title: 'Walk via Jalan Tun Sambanthan', meta: '0.9 km Â· 12 min Â· 0.4 km covered', distance: 'Now', icon: 'walk', at: 0.00 },
        { title: 'Continue through Bukit Bintang area', meta: '1.2 km Â· 16 min Â· 0.4 km covered', distance: 'Then', icon: 'walk', at: 0.52 }
      ]
    },
    d: {
      pathId: 'journeyPathD',
      totalMeters: 2300,
      steps: [
        { title: 'Walk via shaded sidewalks', meta: '0.8 km Â· 11 min Â· mostly shaded sidewalks', distance: 'Now', icon: 'walk', at: 0.00 },
        { title: 'Use covered pedestrian path toward Bukit Bintang', meta: '1.5 km Â· 20 min Â· 1.0 km shaded/covered', distance: 'Then', icon: 'walk', at: 0.45 }
      ]
    }
  };

  var journeyProgress = 0;
  var journeyCurrentStep = -1;
  var journeyWatchId = null;
  var journeyLastGeo = null;
  var journeyActive = false;
  var journeyMetaCurrent = null;
  var journeyDefCurrent = null;
  var journeyFrom = '';
  var journeyTo = '';

  function iconSvg(kind) {
    if (kind === 'train') return '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#047940" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="4" width="12" height="13" rx="3"/><path d="M9 17l-1 2M15 17l1 2M9 9h6"/></svg>';
    if (kind === 'car') return '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#2C3E52" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 17h14v-5l-2-4H7l-2 4v5Z"/><circle cx="8.5" cy="17" r="1.5"/><circle cx="15.5" cy="17" r="1.5"/></svg>';
    return '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#1D4ED8" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="5" r="2"/><path d="M9 20l2-5 1-3 2 2 1 4M10 12l-2 2M12 12l2-2"/></svg>';
  }

  function getJourneyRoutePoints(optionId) {
    var r = routeCoordsFor(optionId);
    if (optionId === 'a') return [].concat(r.walk1, r.rail.slice(1), r.walk2.slice(1));
    if (optionId === 'b') return r.drive.slice();
    return r.walk.slice();
  }

  function pointAlongRoute(points, t) {
    if (!points || points.length === 0) return null;
    if (t <= 0) return points[0];
    if (t >= 1) return points[points.length - 1];
    var total = 0;
    var segs = [];
    for (var i = 0; i < points.length - 1; i++) {
      var a = points[i], b = points[i + 1];
      var d = haversineMeters(a[0], a[1], b[0], b[1]);
      segs.push({ a: a, b: b, d: d });
      total += d;
    }
    if (total === 0) return points[0];
    var target = total * t;
    var acc = 0;
    for (var j = 0; j < segs.length; j++) {
      var s = segs[j];
      if (acc + s.d >= target) {
        var r = (target - acc) / (s.d || 1);
        return [s.a[0] + (s.b[0] - s.a[0]) * r, s.a[1] + (s.b[1] - s.a[1]) * r];
      }
      acc += s.d;
    }
    return points[points.length - 1];
  }

  function updateJourneyUserMarker(latlng, accuracy) {
    if (!journeyMapObj || typeof L === 'undefined') return;
    if (!journeyUserMarker) {
      journeyUserMarker = L.marker(latlng, {
        icon: L.divIcon({ className: 'user-dot-wrap', html: '<div class="user-dot"></div>', iconSize: [16,16], iconAnchor: [8,8] }),
        interactive: false, keyboard: false
      }).addTo(journeyMapObj);
      journeyUserMarker.bindTooltip('You', { permanent: true, direction: 'top', offset: [0, -10], className: 'map-label-you' });
    } else {
      journeyUserMarker.setLatLng(latlng);
    }
    if (!journeyAccuracyCircle) {
      journeyAccuracyCircle = L.circle(latlng, { radius: Math.max(12, Math.min(60, accuracy || 20)), color: '#1D4ED8', weight: 1, fillColor: '#1D4ED8', fillOpacity: 0.08, opacity: 0.2 }).addTo(journeyMapObj);
    } else {
      journeyAccuracyCircle.setLatLng(latlng);
      journeyAccuracyCircle.setRadius(Math.max(12, Math.min(60, accuracy || 20)));
    }
  }

  function startJourney() {
    journeyMetaCurrent = getSelectedOptionMeta();
    journeyFrom = (fromInput && fromInput.value.trim()) || state.from;
    journeyTo = (toInput && toInput.value.trim()) || state.to;
    journeyDefCurrent = journeyDefs[state.selectedOption] || journeyDefs.a;
    var steps = journeyDefCurrent.steps;

    setText('journeyPillText', 'Waiting for location');
    setText('journeySub', 'to ' + journeyTo);
    setText('journeyEta', String(journeyMetaCurrent.minutes));
    setText('journeyArrival', 'Moves when you move');
    setText('journeyNext', steps[1] ? ('Next: ' + steps[1].title) : 'Heading to destination');

    journeyProgress = 0;
    journeyCurrentStep = -1;
    journeyLastGeo = null;
    journeyActive = true;
    showScreen('journey');
    if (journeyMapObj && typeof L !== 'undefined') {
      drawRouteOnMap(journeyMapObj, state.selectedOption || 'a', 'journey');
      var startPt = pointAlongRoute(getJourneyRoutePoints(state.selectedOption || 'a'), 0);
      if (startPt) {
        updateJourneyUserMarker(startPt, 20);
        try { journeyMapObj.setView(startPt, 18, { animate: false }); } catch (e) {}
      }
    }
    updateJourneyFrame(journeyMetaCurrent, journeyDefCurrent, journeyFrom, journeyTo, true);
    startLiveLocationTracking();
  }

  function setLocationAction(show, label) {
    var btn = document.getElementById('btnRetryLocation');
    if (!btn) return;
    btn.style.display = show ? 'inline-flex' : 'none';
    btn.textContent = label || 'Enable';
  }

  function requestJourneyLocation() {
    if (!journeyActive) return;
    startLiveLocationTracking();
  }

  function startLiveLocationTracking() {
    stopLiveLocationTracking();
    setLocationAction(false);

    if (!('geolocation' in navigator)) {
      setText('journeyPillText', 'Location unavailable');
      setText('journeyArrival', 'Location not supported on this device');
      setText('journeyStepMeta', 'Live location is not available here. The marker stays at the start. Open this prototype on a phone/browser with GPS support.');
      return;
    }

    if (window.isSecureContext === false) {
      setText('journeyPillText', 'Location blocked on file preview');
      setText('journeyArrival', 'Use HTTPS or localhost for live GPS');
      setText('journeyStepMeta', 'Browsers block GPS on local file pages. Run this folder on localhost (or HTTPS), then tap Enable.');
      setLocationAction(true, 'Retry');
      return;
    }

    // Watch real device movement. The marker only advances when GPS reports movement.
    journeyWatchId = navigator.geolocation.watchPosition(function (pos) {
      if (!journeyActive || !journeyDefCurrent || !journeyMetaCurrent) return;

      var coords = pos.coords;
      var accuracy = typeof coords.accuracy === 'number' ? coords.accuracy : 9999;
      var current = { lat: coords.latitude, lng: coords.longitude, accuracy: accuracy, t: pos.timestamp || Date.now() };

      // Always show real device position on the live map (no fake movement).
      if (journeyMapObj && typeof L !== 'undefined') {
        updateJourneyUserMarker([current.lat, current.lng], accuracy);
      }

      // Ignore very inaccurate fixes for progress updates to avoid random jumps.
      if (accuracy > 80) {
        setText('journeyPillText', 'Waiting for GPS signal');
        setText('journeyArrival', 'GPS accuracy too low to update progress');
        return;
      }

      if (!journeyLastGeo) {
        journeyLastGeo = current;
        setLocationAction(false);
        setText('journeyPillText', 'Live location active');
        setText('journeyArrival', 'Moves when you move');
        if (journeyMapObj) { try { journeyMapObj.panTo([current.lat, current.lng], { animate: true }); } catch (e) {} }
        return;
      }

      var moved = haversineMeters(journeyLastGeo.lat, journeyLastGeo.lng, current.lat, current.lng);
      // Only count meaningful movement (filters GPS jitter).
      var minMove = Math.max(4, Math.min(12, accuracy * 0.5));
      if (moved < minMove) {
        setText('journeyPillText', 'Live location active');
        setText('journeyArrival', 'Stationary');
        return;
      }

      journeyLastGeo = current;
      var total = journeyDefCurrent.totalMeters || 2000;
      journeyProgress = Math.min(1, journeyProgress + (moved / total));
      updateJourneyFrame(journeyMetaCurrent, journeyDefCurrent, journeyFrom, journeyTo, false);
      setText('journeyPillText', 'Live location active');
      setText('journeyArrival', 'Updated from device movement');

      if (journeyProgress >= 1) {
        setText('journeyStepDistance', 'Arrived');
        setText('journeyStepAction', 'You have arrived');
        setText('journeyStepMeta', journeyTo + ' - journey complete');
        setText('journeyNext', 'You are at your destination');
        setText('journeyEta', '0');
        setText('journeyProgressText', 'Arrived');
        var fill = document.getElementById('journeyProgressFill');
        if (fill) fill.style.width = '100%';
        stopLiveLocationTracking();
      }
    }, function (err) {
      // No permission / unavailable / timeout -> remain stationary, no fake movement.
      if (!journeyActive) return;
      if (err && err.code === 1) {
        setText('journeyPillText', 'Location permission needed');
        setText('journeyArrival', 'Allow location access to move live');
        setText('journeyStepMeta', 'Location is blocked. Allow location for this site in browser settings, then tap Enable. The marker stays put until then.');
        setLocationAction(true, 'Enable');
      } else if (err && err.code === 2) {
        setText('journeyPillText', 'Location unavailable');
        setText('journeyArrival', 'Turn on device location/GPS');
        setText('journeyStepMeta', 'Your device could not provide a location. Turn on GPS/location services, then tap Retry.');
        setLocationAction(true, 'Retry');
      } else {
        setText('journeyPillText', 'Waiting for location');
        setText('journeyArrival', 'No live location update yet');
        setLocationAction(true, 'Retry');
      }
    }, {
      enableHighAccuracy: true,
      maximumAge: 2000,
      timeout: 10000
    });
  }
  function stopLiveLocationTracking() {
    if (journeyWatchId !== null && navigator.geolocation && navigator.geolocation.clearWatch) {
      navigator.geolocation.clearWatch(journeyWatchId);
    }
    journeyWatchId = null;
  }

  function haversineMeters(lat1, lon1, lat2, lon2) {
    function toRad(v) { return v * Math.PI / 180; }
    var R = 6371000;
    var dLat = toRad(lat2 - lat1);
    var dLon = toRad(lon2 - lon1);
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function updateJourneyFrame(meta, def, from, to, force) {
    var steps = def.steps;
    // determine current step
    var stepIndex = 0;
    for (var i = 0; i < steps.length; i++) {
      if (journeyProgress >= steps[i].at) stepIndex = i;
    }

    if (force || stepIndex !== journeyCurrentStep) {
      journeyCurrentStep = stepIndex;
      var step = steps[stepIndex];
      setText('journeyStepDistance', step.distance);
      setText('journeyStepAction', step.title);
      setText('journeyStepMeta', step.meta);
      var iconWrap = document.getElementById('journeyInstructionIcon');
      if (iconWrap) iconWrap.innerHTML = iconSvg(step.icon);
      var next = steps[stepIndex + 1];
      setText('journeyNext', next ? ('Next: ' + next.title) : 'Heading to destination');
      setText('journeyProgressText', 'Step ' + (stepIndex + 1) + ' of ' + steps.length);
    }

    // Leaflet fallback marker: show demo route start when no real GPS fix yet.
    if (!journeyLastGeo && journeyMapObj && typeof L !== 'undefined') {
      var pts = getJourneyRoutePoints(state.selectedOption || 'a');
      var pt = pointAlongRoute(pts, journeyProgress);
      if (pt) updateJourneyUserMarker(pt, 20);
    }

    // Legacy SVG movement (only if old SVG journey exists)
    var path = document.getElementById(def.pathId);
    var you = document.getElementById('journeyYou');
    if (path && you && typeof path.getTotalLength === 'function') {
      var len = path.getTotalLength();
      var svgPt = path.getPointAtLength(len * journeyProgress);
      you.setAttribute('transform', 'translate(' + svgPt.x.toFixed(1) + ',' + svgPt.y.toFixed(1) + ')');
    }

    // ETA + progress
    var remaining = Math.max(0, Math.ceil(meta.minutes * (1 - journeyProgress)));
    setText('journeyEta', String(remaining));
    var fill = document.getElementById('journeyProgressFill');
    if (fill) fill.style.width = Math.max(6, journeyProgress * 100) + '%';
  }

  function endJourney() {
    journeyActive = false;
    stopLiveLocationTracking();
    showScreen('results');
  }

  if (btnStartJourney) btnStartJourney.addEventListener('click', startJourney);
  if (btnEndJourney) btnEndJourney.addEventListener('click', endJourney);
  if (btnEndJourneySecondary) btnEndJourneySecondary.addEventListener('click', endJourney);
  var btnRetryLocation = document.getElementById('btnRetryLocation');
  if (btnRetryLocation) btnRetryLocation.addEventListener('click', requestJourneyLocation);

  function setText(id, value) {
    var el = document.getElementById(id);
    if (el) el.textContent = value;
  }

  // ----------------------------
  // Init
  // ----------------------------
  initFreeMapMovement();
  initLiveMaps();
  syncPreferenceUI();
  syncRainUI();
  syncTripSummary();
  selectOption('a');

  // Ensure the results screen reflects default state if opened directly
  renderOptionsForState();
  refreshMapsForScreen('home');
})();

































