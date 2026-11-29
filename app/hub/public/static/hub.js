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

    var features = pins.map(function (pin, index) {
      return {
        type: 'Feature',
        id: index,
        geometry: { type: 'Point', coordinates: [Number(pin.lng), Number(pin.lat)] },
        properties: { index: index },
      };
    });

    var west = Infinity;
    var south = Infinity;
    var east = -Infinity;
    var north = -Infinity;
    features.forEach(function (feature) {
      var c = feature.geometry.coordinates;
      west = Math.min(west, c[0]);
      east = Math.max(east, c[0]);
      south = Math.min(south, c[1]);
      north = Math.max(north, c[1]);
    });

    var colours = getComputedStyle(container);
    function colour(name, fallback) {
      return colours.getPropertyValue(name).trim() || fallback;
    }

    // The basemap, drawn from the Protomaps layer schema with no labels, so
    // no font files are needed; the list beside the map names every pin.
    var style = {
      version: 8,
      sources: {
        basemap: {
          type: 'vector',
          url: 'pmtiles://' + location.origin + container.getAttribute('data-tiles'),
          attribution: '© OpenStreetMap contributors',
        },
        pins: { type: 'geojson', data: { type: 'FeatureCollection', features: features } },
      },
      layers: [
        { id: 'background', type: 'background', paint: { 'background-color': colour('--map-land', '#f1efe9') } },
        { id: 'earth', type: 'fill', source: 'basemap', 'source-layer': 'earth', paint: { 'fill-color': colour('--map-land', '#f1efe9') } },
        { id: 'park', type: 'fill', source: 'basemap', 'source-layer': 'landuse', filter: ['in', ['get', 'kind'], ['literal', ['park', 'forest', 'wood', 'grass']]], paint: { 'fill-color': colour('--map-park', '#dcead6') } },
        { id: 'water', type: 'fill', source: 'basemap', 'source-layer': 'water', paint: { 'fill-color': colour('--map-water', '#c4dbef') } },
        { id: 'roads', type: 'line', source: 'basemap', 'source-layer': 'roads', paint: { 'line-color': colour('--map-road', '#ffffff'), 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.5, 16, 6] } },
        { id: 'buildings', type: 'fill', source: 'basemap', 'source-layer': 'buildings', minzoom: 14, paint: { 'fill-color': colour('--map-building', '#e4e0d8') } },
        { id: 'pins', type: 'circle', source: 'pins', paint: { 'circle-radius': 8, 'circle-color': colour('--primary', '#1d4f91'), 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } },
      ],
    };

    var map = new maplibregl.Map({
      container: container,
      style: style,
      bounds: [[west, south], [east, north]],
      fitBoundsOptions: { padding: 48, maxZoom: 14 },
      maxBounds: [[87.5, 20.0], [93.2, 27.2]],
      attributionControl: { compact: true },
      cooperativeGestures: true,
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }));

    // A pin opens a popup naming the listing, built from DOM nodes and text,
    // never from HTML, so a name cannot become markup.
    map.on('click', 'pins', function (event) {
      var feature = event.features && event.features[0];
      if (!feature) {
        return;
      }
      var pin = pins[feature.properties.index];
      var link = document.createElement('a');
      link.href = pin.href;
      link.textContent = pin.name;
      var body = document.createElement('div');
      body.className = 'map-popup';
      body.appendChild(link);
      if (pin.detail) {
        var detail = document.createElement('p');
        detail.textContent = pin.detail;
        body.appendChild(detail);
      }
      new maplibregl.Popup({ closeButton: true })
        .setLngLat(feature.geometry.coordinates)
        .setDOMContent(body)
        .addTo(map);
    });
    map.on('mouseenter', 'pins', function () {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'pins', function () {
      map.getCanvas().style.cursor = '';
    });
  }
})();
