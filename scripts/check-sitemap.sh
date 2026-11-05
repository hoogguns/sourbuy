#!/usr/bin/env bash
# Checks that every page listed in the live sitemap answers 200 (no 404s, no redirects, no errors).
#
#   bash ~/sourbuy/scripts/check-sitemap.sh                      # checks https://sourbuy.com
#   bash ~/sourbuy/scripts/check-sitemap.sh https://other.host   # checks somewhere else
#
# Exit code is 0 only if every page is OK, so it can also be used in scripts.
set -euo pipefail
BASE="${1:-https://sourbuy.com}"
BASE="${BASE%/}"
UA="SourBuy-sitemap-check/1.0"

urls=$(curl -fsS --max-time 20 -A "$UA" "$BASE/sitemap.xml" | grep -o '<loc>[^<]*</loc>' | sed -e 's#<loc>##' -e 's#</loc>##')
total=0; bad=0
for u in $urls; do
  rest="${u#*://*/}"
  if [ "$rest" = "$u" ]; then path="/"; else path="/$rest"; fi
  code=$(curl -s --max-time 20 -o /dev/null -A "$UA" -w '%{http_code}' "$BASE$path" || true)
  total=$((total + 1))
  if [ "$code" = "200" ]; then echo "ok    $code  $path"; else echo "FAIL  $code  $path"; bad=$((bad + 1)); fi
done
echo "$((total - bad)) of $total sitemap pages OK"
[ "$bad" -eq 0 ]
