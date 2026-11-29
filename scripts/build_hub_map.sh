#!/usr/bin/env bash
# Build the hub search map's basemap and upload it to the site bucket [0051].
#
# The map draws from ONE file on the site's own origin,
# /hub-map/bangladesh.pmtiles, read by HTTP range requests, so no map
# provider is contacted when anyone opens a page. This script cuts
# Bangladesh out of a published Protomaps planet build with the `pmtiles`
# CLI and uploads it. Run it from a machine with the AWS credentials for
# the environment, then turn the map on (infra/README.md, "Switching the
# map on").
#
#   scripts/build_hub_map.sh <environment> [planet-url]
#
# <environment>  staging or production
# [planet-url]   a Protomaps daily build, for example
#                https://build.protomaps.com/20261120.pmtiles
#                (default: that one; pick a recent date from build.protomaps.com)
#
# Needs: pmtiles (https://github.com/protomaps/go-pmtiles/releases, a pinned
# release, checksum-verified), aws. The extract is roughly 150 to 300 MB.
#
# The data is OpenStreetMap, under the ODbL: the map's attribution control
# credits "OpenStreetMap contributors", which the licence requires.
set -euo pipefail

environment="${1:?usage: build_hub_map.sh <staging|production> [planet-url]}"
planet="${2:-https://build.protomaps.com/20261120.pmtiles}"
case "$environment" in
  staging | production) ;;
  *)
    echo "environment must be staging or production" >&2
    exit 1
    ;;
esac

# Bangladesh, as the origin and the edge bound a place (west,south,east,north).
bbox="88.0,20.5,92.7,26.7"
# Street level is enough to find a neighbourhood; deeper adds size, not use.
maxzoom=15
out="$(mktemp -d)/bangladesh.pmtiles"

command -v pmtiles >/dev/null || {
  echo "pmtiles CLI not found" >&2
  exit 1
}
command -v aws >/dev/null || {
  echo "aws CLI not found" >&2
  exit 1
}

echo "Extracting ${bbox} at z0-${maxzoom} from ${planet}"
pmtiles extract "$planet" "$out" --bbox="$bbox" --maxzoom="$maxzoom"
pmtiles verify "$out"
size=$(wc -c <"$out")
echo "Extract: ${size} bytes"
if [ "$size" -lt 1000000 ]; then
  echo "The extract is implausibly small; not uploading." >&2
  exit 1
fi

bucket=$(aws ssm get-parameter \
  --name "/shikkhokplus/shikkhokplus-${environment}/site-bucket" \
  --query Parameter.Value --output text)

# A month in a browser, a year at the edge. The name is fixed, so a new
# extract needs an invalidation of /hub-map/* (printed below), not a deploy.
aws s3 cp "$out" "s3://${bucket}/hub-map/bangladesh.pmtiles" \
  --content-type application/vnd.pmtiles \
  --cache-control "public, max-age=2592000, s-maxage=31536000" \
  --only-show-errors

echo "Uploaded to s3://${bucket}/hub-map/bangladesh.pmtiles."
echo "If this replaces an earlier extract, invalidate /hub-map/* on the site distribution."
echo "Then turn the map on: infra/README.md, \"Switching the map on\"."
