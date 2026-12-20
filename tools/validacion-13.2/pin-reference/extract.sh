#!/bin/sh
set -eu
file=${1:-bolivia.osm.pbf}
generator=$(dirname "$0")/build-index.py
out=${2:-santa-cruz-referencias-v1.json}
ogr2ogr -overwrite -f GeoJSONSeq -lco COORDINATE_PRECISION=5 -spat -63.31 -17.93 -63.05 -17.63 -select name,highway -where "name IS NOT NULL AND highway IN ('trunk','primary','secondary','tertiary','residential','living_street','unclassified','service','pedestrian')" scz-roads.ndjson "$file" lines
ogr2ogr -overwrite -f GeoJSONSeq -lco COORDINATE_PRECISION=5 -spat -63.31 -17.93 -63.05 -17.63 -select name,other_tags -where "name IS NOT NULL AND (other_tags LIKE '%marketplace%' OR other_tags LIKE '%school%' OR other_tags LIKE '%hospital%' OR other_tags LIKE '%public_building%' OR other_tags LIKE '%townhall%')" scz-pois.ndjson "$file" points
python3 "$generator" "$out"
