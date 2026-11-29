// Viewer-request function on the site distribution's /hub/* behaviour.
//
// The origin (the API) ignores every query key outside its allowlist, but
// a cache key built from the raw query string would still let a crawler
// mint endless distinct cache entries (?utm_source=1, ?utm_source=2, ...).
// So the edge refuses unknown keys outright and normalises the rest, which
// keeps the cache-key space bounded by the thirteen allowed keys:
//
//   * a key outside q, district, upazila, subject, level, page, sort, day,
//     time, fee, show, near, km -> 400
//   * a repeated key keeps its FIRST value, except `day`: every value is
//     read, split on commas, and the known weekdays kept once each in week
//     order and joined with commas (one cache entry per set of days); no
//     known day drops the key
//   * `near` is rounded to two decimals ("23.75,90.37", about a kilometre)
//     so the visitor's place reaches no cache key, and no origin, finer than
//     that; a value that is not two numbers inside Bangladesh drops the key
//   * subject, level and sort are lowercased; district and upazila are not,
//     because they are uppercase area codes (BD3026, MT3026250003) the
//     origin matches exactly
//   * q is truncated to 200 characters
//   * /hub and /hub/ -> 301 /hub/en (query string kept)
//
// Values are normalised DECODED and re-encoded: CloudFront hands the
// function a UTF-8 percent-encoded value unchanged (AWS, "Restrictions on
// all edge functions"), so each value is decoded ('+' is a space, then
// decodeURIComponent), lowercased / truncated by code point on the decoded
// string (never mid-escape, never mid-character), and encoded again with
// encodeURIComponent for both the forwarded value and the Location header.
// A malformed escape (e.g. a trailing %E) gets 400.
//
// Everything else passes through untouched. cloudfront-js-2.0 runtime:
// `value` is the first value of a key and `multiValue` lists all of them
// when it repeats. Tested by hub-query.test.mjs beside it
// (`make infra-functions`). This function is the only allowlist at the
// edge: the cache and origin request policies take every query string it
// lets through (../main.tf, "all"), since a named list there holds at most
// ten. The origin (app/hub/public/routes.py QUERY_KEYS) reads the same
// thirteen keys; tests/gates/test_hub_query_keys_agree.py holds them together.
var ALLOWED = ['q', 'district', 'upazila', 'subject', 'level', 'page', 'sort', 'day', 'time', 'fee', 'show', 'near', 'km'];
var LOWERCASED = ['subject', 'level', 'sort', 'day', 'time', 'fee', 'show', 'near', 'km'];
var Q_MAX = 200;
var WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
// Bangladesh, in degrees, as the origin bounds it (app/hub/public/queries.py).
var NEAR_BOUNDS = { south: 20.5, north: 26.7, west: 88.0, east: 92.7 };

// Every `day` value, decoded, as the known weekdays in week order.
function days(entry) {
  var values = entry.multiValue && entry.multiValue.length ? entry.multiValue : [entry];
  var asked = {};
  for (var i = 0; i < values.length; i++) {
    var raw = values[i].value === undefined || values[i].value === null ? '' : String(values[i].value);
    var parts = decodeURIComponent(raw.replace(/\+/g, ' ')).toLowerCase().split(',');
    for (var j = 0; j < parts.length; j++) {
      asked[parts[j].trim()] = true;
    }
  }
  var kept = [];
  for (var k = 0; k < WEEKDAYS.length; k++) {
    if (asked[WEEKDAYS[k]]) {
      kept.push(WEEKDAYS[k]);
    }
  }
  return kept.join(',');
}

// `near` as "lat,lng" to two decimals, or '' when it is not inside Bangladesh.
function near(value) {
  var parts = value.split(',');
  if (parts.length !== 2) {
    return '';
  }
  var lat = parseFloat(parts[0]);
  var lng = parseFloat(parts[1]);
  if (isNaN(lat) || isNaN(lng)) {
    return '';
  }
  if (lat < NEAR_BOUNDS.south || lat > NEAR_BOUNDS.north || lng < NEAR_BOUNDS.west || lng > NEAR_BOUNDS.east) {
    return '';
  }
  return (Math.round(lat * 100) / 100).toFixed(2) + ',' + (Math.round(lng * 100) / 100).toFixed(2);
}

function handler(event) {
  var request = event.request;
  var incoming = request.querystring || {};
  var clean = {};
  var parts = [];

  for (var key in incoming) {
    if (ALLOWED.indexOf(key) === -1) {
      return { statusCode: 400, statusDescription: 'Bad Request' };
    }
    var entry = incoming[key];
    if (key === 'day') {
      var joined;
      try {
        joined = days(entry);
      } catch (e) {
        return { statusCode: 400, statusDescription: 'Bad Request' };
      }
      if (joined) {
        clean.day = { value: encodeURIComponent(joined) };
        parts.push('day=' + encodeURIComponent(joined));
      }
      continue;
    }
    var raw = entry.multiValue && entry.multiValue.length ? entry.multiValue[0].value : entry.value;
    raw = raw === undefined || raw === null ? '' : String(raw);
    var value;
    try {
      value = decodeURIComponent(raw.replace(/\+/g, ' '));
    } catch (e) {
      return { statusCode: 400, statusDescription: 'Bad Request' };
    }
    if (LOWERCASED.indexOf(key) !== -1) {
      value = value.toLowerCase();
    }
    if (key === 'near') {
      value = near(value);
      if (!value) {
        continue;
      }
    }
    if (key === 'q') {
      // By code point, without Array.from (absent from the CloudFront
      // Functions 2.0 runtime): an astral character is two UTF-16 units.
      var i = 0;
      var count = 0;
      while (i < value.length && count < Q_MAX) {
        i += value.codePointAt(i) > 0xffff ? 2 : 1;
        count += 1;
      }
      value = value.slice(0, i);
    }
    var encoded = encodeURIComponent(value);
    clean[key] = { value: encoded };
    parts.push(key + '=' + encoded);
  }

  if (request.uri === '/hub' || request.uri === '/hub/') {
    var qs = parts.join('&');
    return {
      statusCode: 301,
      statusDescription: 'Moved Permanently',
      headers: { location: { value: '/hub/en' + (qs ? '?' + qs : '') } },
    };
  }

  request.querystring = clean;
  return request;
}
