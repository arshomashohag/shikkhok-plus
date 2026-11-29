// The public hub's one script [0051]. Every page works without it: it only
// adds "Use my location" to the search form, and draws the map when the page
// carries one. Served from this site's own origin under its content hash,
// like hub.css, and allowed by the page CSP's script-src 'self'. It reads no
// cookie, stores nothing, and sends nothing anywhere but this site.
(function () {
  'use strict';

  // ---------------------------------------------------------------- locate
  // The browser's location, rounded HERE to two decimals (about a
  // kilometre) before it leaves the device, set as the search's `near` and
  // submitted with the nearest first. The edge rounds again, so no finer
  // place reaches any cache or the origin.
  function roundTwo(value) {
    return (Math.round(value * 100) / 100).toFixed(2);
  }

  function field(form, name) {
    var input = form.querySelector('input[type="hidden"][name="' + name + '"]');
    if (!input) {
      input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      form.appendChild(input);
    }
    return input;
  }

  function locate(button) {
    var form = button.closest('form');
    var error = form && form.querySelector('[data-hub-locate-error]');
    if (!form) {
      return;
    }
    button.disabled = true;
    navigator.geolocation.getCurrentPosition(
      function (position) {
        field(form, 'near').value =
          roundTwo(position.coords.latitude) + ',' + roundTwo(position.coords.longitude);
        var sort = form.querySelector('select[name="sort"]');
        if (sort) {
          // The option exists only once a place is known, so add it now.
          if (!sort.querySelector('option[value="nearest"]')) {
            var option = document.createElement('option');
            option.value = 'nearest';
            sort.appendChild(option);
          }
          sort.value = 'nearest';
        } else {
          field(form, 'sort').value = 'nearest';
        }
        form.submit();
      },
      function () {
        button.disabled = false;
        if (error) {
          error.hidden = false;
        }
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }
    );
  }

  if (navigator.geolocation) {
    var buttons = document.querySelectorAll('[data-hub-locate]');
    for (var i = 0; i < buttons.length; i++) {
      (function (button) {
        button.hidden = false;
        var row = button.closest('[data-hub-locate-row]');
        if (row) {
          row.hidden = false;
        }
        button.addEventListener('click', function () {
          locate(button);
        });
      })(buttons[i]);
    }
  }

  // ------------------------------------------------------------------- map
  // Tiles, style and pins all come from this site: the basemap is a
  // PMTiles file in this site's bucket, read by range requests, and the
  // pins are the grid-cell centres the page already lists. No map provider
  // is contacted, so no third party learns who looked at the map.
  var container = document.getElementById('hub-map');
  var pinsBlock = document.getElementById('hub-map-pins');
  if (!container || !pinsBlock || !window.pmtiles) {
    return;
  }
  var pins;
  try {
    pins = JSON.parse(pinsBlock.textContent);
  } catch (e) {
    return;
  }
  if (!pins.length) {
    return;
  }

  // MapLibre ships as an ES module: imported from this site, by the path
  // the page names, so a version bump changes no line here.
  import(container.getAttribute('data-library')).then(draw, function () {});

  function draw(maplibregl) {
    maplibregl.setWorkerUrl(container.getAttribute('data-worker'));
    var protocol = new window.pmtiles.Protocol();
    maplibregl.addProtocol('pmtiles', protocol.tile);

    var west = Infinity;
    var south = Infinity;
    var east = -Infinity;
    var north = -Infinity;
    pins.forEach(function (pin) {
      var lng = Number(pin.lng);
      var lat = Number(pin.lat);
      west = Math.min(west, lng);
      east = Math.max(east, lng);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    });

    var colours = getComputedStyle(container);
    function colour(name, fallback) {
      return colours.getPropertyValue(name).trim() || fallback;
    }

    // The basemap, drawn from the Protomaps layer schema with no labels, so
    // no font files are needed; the numbered list names every pin. Its
    // colours are hub.css's map tokens, which have a dark set: the pins'
    // contrast against every fill is computed in tests/hub/test_hub_design.py.
    var style = {
      version: 8,
      sources: {
        basemap: {
          type: 'vector',
          url: 'pmtiles://' + location.origin + container.getAttribute('data-tiles'),
          attribution: '© OpenStreetMap contributors',
        },
      },
      layers: [
        { id: 'background', type: 'background', paint: { 'background-color': colour('--map-land', '#f1efe9') } },
        { id: 'earth', type: 'fill', source: 'basemap', 'source-layer': 'earth', paint: { 'fill-color': colour('--map-land', '#f1efe9') } },
        { id: 'park', type: 'fill', source: 'basemap', 'source-layer': 'landuse', filter: ['in', ['get', 'kind'], ['literal', ['park', 'forest', 'wood', 'grass']]], paint: { 'fill-color': colour('--map-park', '#dcead6') } },
        { id: 'water', type: 'fill', source: 'basemap', 'source-layer': 'water', paint: { 'fill-color': colour('--map-water', '#c4dbef') } },
        { id: 'roads', type: 'line', source: 'basemap', 'source-layer': 'roads', paint: { 'line-color': colour('--map-road', '#ffffff'), 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 16, 6] } },
        { id: 'buildings', type: 'fill', source: 'basemap', 'source-layer': 'buildings', minzoom: 14, paint: { 'fill-color': colour('--map-building', '#e4e0d8') } },
      ],
    };

    var bounds = [[west, south], [east, north]];
    var map = new maplibregl.Map({
      container: container,
      style: style,
      bounds: bounds,
      fitBoundsOptions: { padding: 48, maxZoom: 14 },
      maxBounds: [[87.5, 20.0], [93.2, 27.2]],
      attributionControl: { compact: true },
      cooperativeGestures: true,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }));

    // Each pin is a real <button>, in the tab order, named by the server
    // with its results' numbers and names; its face shows the numbers the
    // list's cards carry. Listings in one grid cell share a pin, and its
    // popup names every one of them, so none is unreachable. Built from DOM
    // nodes and text, never from HTML, so a name cannot become markup;
    // hub.css draws it, so nothing here sets a style.
    var popup = null;
    pins.forEach(function (pin) {
      var numbers = pin.items.map(function (item) {
        return item.number;
      });
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'pin' + (numbers.length > 1 ? ' pin-many' : '');
      button.setAttribute('aria-label', pin.label);
      button.textContent = numbers.length > 2 ? numbers[0] + '+' : numbers.join(',');
      button.addEventListener('click', function () {
        var body = document.createElement('ul');
        body.className = 'map-popup';
        pin.items.forEach(function (item) {
          var row = document.createElement('li');
          var link = document.createElement('a');
          link.href = item.href;
          link.textContent = item.number + '. ' + item.name;
          row.appendChild(link);
          if (item.detail) {
            var detail = document.createElement('p');
            detail.textContent = item.detail;
            row.appendChild(detail);
          }
          body.appendChild(row);
        });
        if (popup) {
          popup.remove();
        }
        popup = new maplibregl.Popup({ closeButton: true, offset: 24 })
          .setLngLat([Number(pin.lng), Number(pin.lat)])
          .setDOMContent(body)
          .addTo(map);
        var first = body.querySelector('a');
        if (first) {
          first.focus();
        }
      });
      new maplibregl.Marker({ element: button })
        .setLngLat([Number(pin.lng), Number(pin.lat)])
        .addTo(map);
    });

    // On a phone the map is a view the List | Map radios swap in, so it is
    // drawn while hidden: size it, and fit the pins, once it is shown.
    var toMap = document.getElementById('view-map');
    if (toMap) {
      toMap.addEventListener('change', function () {
        map.resize();
        map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 0 });
      });
    }
  }
})();
