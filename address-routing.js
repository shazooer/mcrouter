// Address-to-address routing for brouter-web, with multiple waypoints.
// Adds a From/Stop.../To form to the "Customize profile" sidebar pane,
// geocodes every address with the bundled Nominatim geocoder (sequentially,
// respecting the 1 request/second usage policy) and hands the coordinates to
// brouter-web's routing instance.
// The routing instance is local to brouter-web's app init, so it is captured
// by wrapping BR.Routing.prototype.initialize before the app starts.
(function () {
    'use strict';
    if (window.__ntxAddressRoutingInit) return;
    window.__ntxAddressRoutingInit = true;

    // ------------------------------------------------------------ capture
    var routing = null;
    if (window.BR && BR.Routing && BR.Routing.prototype.initialize) {
        var origInit = BR.Routing.prototype.initialize;
        BR.Routing.prototype.initialize = function () {
            routing = this;
            return origInit.apply(this, arguments);
        };
    }

    // ---------------------------------------------------------------- css
    var css = document.createElement('style');
    css.textContent = [
        '.addr-form{padding:6px 8px 2px;border-bottom:1px solid #ddd;font-size:12px}',
        '.addr-form .addr-title{font-weight:600;margin-bottom:4px}',
        '.addr-row{display:flex;gap:4px;margin-bottom:4px;align-items:center}',
        '.addr-row input{flex:1;min-width:0}',
        '.addr-row .btn{flex:none}',
        '.addr-idx{flex:none;width:14px;color:#777;text-align:center}',
        '.addr-del{width:30px;padding-left:0;padding-right:0}',
        '.addr-status{color:#555;margin:2px 0 4px;min-height:1em}',
        '.addr-status.err{color:#b00020}',
    ].join('\n');
    document.head.appendChild(css);

    // -------------------------------------------------------------- form
    var form = document.createElement('div');
    form.className = 'addr-form';
    form.innerHTML =
        '<div class="addr-title"><span class="fa fa-motorcycle"></span> Route by address</div>' +
        '<div id="addrRows"></div>' +
        '<div class="addr-row">' +
        '  <button id="addrAdd" class="btn btn-light btn-sm" type="button" title="Add stop">+ Stop</button>' +
        '  <button id="addrSwap" class="btn btn-light btn-sm" type="button" title="Reverse order">&#8646;</button>' +
        '  <button id="addrGo" class="btn btn-primary btn-sm" type="button"><span class="fa fa-map-o"></span> Route</button>' +
        '</div>' +
        '<div id="addrStatus" class="addr-status"></div>';

    function mount() {
        var pane = document.getElementById('tab_profile');
        if (!pane) return false;
        var anchor = pane.querySelector('form.flexcolumn') || pane.querySelector('form') || pane.lastElementChild;
        pane.insertBefore(form, anchor);
        return true;
    }
    if (!mount()) {
        var mt = setInterval(function () {
            if (mount()) clearInterval(mt);
        }, 300);
    }

    var rowsEl = form.querySelector('#addrRows');
    var goBtn = form.querySelector('#addrGo');
    var statusEl = form.querySelector('#addrStatus');
    var MAX_ROWS = 12;

    function rowInputs() {
        return Array.prototype.slice.call(rowsEl.querySelectorAll('.addr-input'));
    }

    function refreshRows() {
        var inputs = rowInputs();
        inputs.forEach(function (inp, i) {
            inp.placeholder = inputs.length === 1
                ? 'Address'
                : i === 0
                  ? 'From address'
                  : i === inputs.length - 1
                    ? 'To address'
                    : 'Stop ' + i + ' address';
            inp.previousElementSibling.textContent = i === 0 ? 'A' : i === inputs.length - 1 ? 'B' : String(i);
            inp.parentElement.querySelector('.addr-del').disabled = inputs.length <= 2;
        });
        form.querySelector('#addrAdd').disabled = inputs.length >= MAX_ROWS;
    }

    function addRow(value, index) {
        var row = document.createElement('div');
        row.className = 'addr-row';
        row.innerHTML =
            '<span class="addr-idx"></span>' +
            '<input class="form-control form-control-sm addr-input" type="text" autocomplete="off">' +
            '<button class="btn btn-light btn-sm addr-del" type="button" title="Remove">\u00d7</button>';
        var inp = row.querySelector('input');
        inp.value = value || '';
        row.querySelector('.addr-del').onclick = function () {
            if (rowInputs().length <= 2) return;
            row.remove();
            refreshRows();
        };
        inp.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') { e.preventDefault(); route(); }
        });
        var inputs = rowInputs();
        if (index == null || index >= inputs.length) rowsEl.appendChild(row);
        else rowsEl.insertBefore(row, inputs[index].parentElement);
        refreshRows();
        return inp;
    }

    addRow('', 0);
    addRow('', 1);

    form.querySelector('#addrAdd').onclick = function () {
        var inputs = rowInputs();
        // insert before the last (To) row so it stays the destination
        var inp = addRow('', inputs.length - 1);
        inp.focus();
    };
    form.querySelector('#addrSwap').onclick = function () {
        var vals = rowInputs().map(function (i) { return i.value; }).reverse();
        rowInputs().forEach(function (inp, i) { inp.value = vals[i]; });
    };

    function setStatus(msg, isErr) {
        statusEl.textContent = msg;
        statusEl.classList.toggle('err', !!isErr);
    }
    function delay(ms) {
        return new Promise(function (r) { setTimeout(r, ms); });
    }

    // ------------------------------------------------ geocoding (Nominatim)
    var geocoder = null;
    function getGeocoder() {
        if (!geocoder) {
            geocoder = new L.Control.Geocoder.Nominatim({ serviceUrl: 'https://nominatim.openstreetmap.org/' });
        }
        return geocoder;
    }
    function geocode(q) {
        return new Promise(function (resolve, reject) {
            getGeocoder().geocode(q, function (results) {
                if (!results) { reject(new Error('Geocoder returned no result')); return; }
                resolve(results);
            });
        });
    }

    // ------------------------------------------------------------- routing
    function labelFor(i, n) {
        return i === 0 ? 'start' : i === n - 1 ? 'destination' : 'stop ' + i;
    }

    async function route() {
        var inputs = rowInputs();
        var queries = inputs.map(function (i) { return i.value.trim(); });
        var emptyAt = queries.indexOf('');
        if (emptyAt !== -1) {
            setStatus('Fill in every address (row ' + (emptyAt + 1) + ' is empty).', true);
            inputs[emptyAt].focus();
            return;
        }
        if (!routing) { setStatus('Routing is still initializing - try again in a moment.', true); return; }
        goBtn.disabled = true;
        try {
            var coords = [], names = [];
            for (var i = 0; i < queries.length; i++) {
                // Nominatim usage policy: at most one request per second
                if (i) await delay(1100);
                setStatus('Looking up ' + labelFor(i, queries.length) + ' (' + (i + 1) + '/' + queries.length + ')\u2026');
                var res = await geocode(queries[i]);
                if (!res.length) throw new Error('Address not found: "' + queries[i] + '"');
                coords.push(res[0].center);
                names.push(res[0].name);
            }
            setStatus(names.join(' \u2192 '));

            routing.draw(false);
            routing.clear(); // setWaypoints appends - clear the previous route first
            routing.setWaypoints(coords);
            setStatus('Routing\u2026');
            // completion: one segment layer per leg appears as routing finishes
            var segs = coords.length - 1, t0 = Date.now();
            var iv = setInterval(function () {
                if (routing._segments.getLayers().length >= segs) {
                    clearInterval(iv);
                    setStatus('Route ready (' + coords.length + ' waypoints).');
                } else if (Date.now() - t0 > 120000) {
                    clearInterval(iv);
                    setStatus('Routing timed out.', true);
                }
            }, 500);
        } catch (e) {
            setStatus(e.message || String(e), true);
        } finally {
            goBtn.disabled = false;
        }
    }
    goBtn.onclick = route;

    // ------------------------------------------- replace the search control
    // The built-in magnifier only finds a place and recenters the map. Reuse
    // that spot for the address router: a magnifier that opens the From field.
    function openAddressForm() {
        var tab = document.querySelector('a[href="#tab_profile"]');
        if (tab) tab.click();
        var sidebar = document.getElementById('sidebar');
        if (sidebar) sidebar.classList.remove('collapsed');
        var pane = document.getElementById('tab_profile');
        if (pane) pane.scrollTop = 0;
        setTimeout(function () { rowInputs()[0].focus(); }, 250);
    }
    function replaceSearch() {
        var geo = document.querySelector('#map .leaflet-control-geocoder');
        if (!geo) return false;
        var btn = document.createElement('div');
        btn.className = 'leaflet-control leaflet-bar';
        btn.innerHTML = '<a href="#" title="Route by address" role="button" style="font-size:15px"><span class="fa fa-search"></span></a>';
        btn.querySelector('a').addEventListener('click', function (e) {
            e.preventDefault();
            openAddressForm();
        });
        geo.parentElement.insertBefore(btn, geo);
        geo.remove();
        return true;
    }
    if (!replaceSearch()) {
        var st = setInterval(function () {
            if (replaceSearch()) clearInterval(st);
        }, 300);
    }
})();
