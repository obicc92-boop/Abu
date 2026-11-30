#!/bin/sh
# Uploads the sheets and line pictures listed in data/library/review-files.tsv (key, file, type) to the live
# SHEETS bucket (abu-sheets), four at a time. Run from abu-api (its wrangler.jsonc): sh ../abu-reader/scripts/library-review-upload.sh
set -e
LIST="../abu-reader/data/library/review-files.tsv"
awk -F'\t' '{print $1 "\t" $2 "\t" $3}' "$LIST" | while IFS="$(printf '\t')" read -r key file type; do
  printf '%s\0%s\0%s\0' "$key" "$file" "$type"
done | xargs -0 -n 3 -P 4 sh -c 'npx wrangler r2 object put "abu-sheets/$0" --file "$1" --content-type "$2" --remote >/dev/null 2>&1 && echo "ok $0" || echo "FAILED $0"'
