"""Join USGS earthquakes, NCEI impact data, UNDP HDI, and World Bank Gini and GDP into one event-level dataset.

Output: data/earthquakes_master.csv, one row per earthquake (USGS M5.5+ plus unmatched NCEI events).
See data/README.md for source details.
"""

import logging
from pathlib import Path

import country_converter as coco
import geopandas as gpd
import numpy as np
import pandas as pd

DATA = Path(__file__).parent / "data"

MATCH_MINUTES = 5  # max time gap for a USGS-NCEI match
MATCH_KM = 100  # max distance for a USGS-NCEI match
OFFSHORE_KM = 200  # max distance to assign an offshore quake to a country

HDI_VARS = ["hdi", "gnipc", "le", "ihdi", "pop_total"]
IMPACT_COLS = ["deaths", "injuries", "damage_musd", "houses_destroyed", "houses_damaged"]

NCEI_RENAMES = {
    "Year": "year",
    "Latitude": "latitude",
    "Longitude": "longitude",
    "Focal Depth (km)": "depth",
    "Mag": "mag",
    "Location Name": "location_name",
    "Tsu": "tsunami_id",
    "Total Deaths": "deaths",
    "Total Injuries": "injuries",
    "Total Damage ($Mil)": "damage_musd",
    "Total Houses Destroyed": "houses_destroyed",
    "Total Houses Damaged": "houses_damaged",
}


def haversine_km(lat1, lon1, lat2, lon2):
    """Great-circle distance in km between two sets of coordinates."""
    lat1, lon1, lat2, lon2 = map(np.radians, [lat1, lon1, lat2, lon2])
    a = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    return 6371 * 2 * np.arcsin(np.sqrt(a))


# ---------- 1. Load USGS: physical data for every M5.5+ quake ----------

usgs = pd.read_csv(DATA / "usgs_earthquakes_m5.5_1990-2023.csv", parse_dates=["time"])

# Drop nuclear explosions and other non-earthquakes
usgs = usgs[usgs["type"] == "earthquake"]

# Make times timezone-free so they can be compared with NCEI times
usgs["time"] = usgs["time"].dt.tz_localize(None).astype("datetime64[ns]")
usgs["year"] = usgs["time"].dt.year

usgs = usgs[["id", "time", "year", "latitude", "longitude", "depth", "mag", "place"]]


# ---------- 2. Load NCEI: human impact for significant quakes ----------

ncei = pd.read_csv(DATA / "ncei_hazard_quakes_1990-2023.tsv", sep="\t")

# The first row is the search parameters, not an earthquake
ncei = ncei.iloc[1:]

# Build one time column from the separate date parts (a missing hour or minute gives a blank time)
date_parts = ncei[["Year", "Mo", "Dy", "Hr", "Mn", "Sec"]]
date_parts.columns = ["year", "month", "day", "hour", "minute", "second"]
date_parts = date_parts.fillna({"second": 0})
ncei["time"] = pd.to_datetime(date_parts, errors="coerce")

ncei = ncei.rename(columns=NCEI_RENAMES)
ncei = ncei[["time", "year", "latitude", "longitude", "depth", "mag", "location_name", "tsunami_id", *IMPACT_COLS]]
ncei["ncei_id"] = range(len(ncei))


# ---------- 3. Match NCEI events to USGS events ----------

# For each NCEI event, find the USGS quake closest in time (within MATCH_MINUTES)
candidates = pd.merge_asof(
    ncei.dropna(subset=["time"]).sort_values("time"),
    usgs.sort_values("time"),
    on="time",
    direction="nearest",
    tolerance=pd.Timedelta(minutes=MATCH_MINUTES),
    suffixes=("_ncei", ""),
)

# Keep the pair only if the two locations are also close (within MATCH_KM)
candidates["dist_km"] = haversine_km(
    candidates["latitude_ncei"],
    candidates["longitude_ncei"],
    candidates["latitude"],
    candidates["longitude"],
)
matches = candidates[candidates["dist_km"] <= MATCH_KM]

# If two NCEI events matched the same USGS quake, keep the closer one
matches = matches.sort_values("dist_km").drop_duplicates("id")
matches = matches[["ncei_id", "id"]]


# ---------- 4. Combine: all USGS quakes + NCEI events with no match ----------

# USGS quakes, with NCEI impact columns added where there is a match
ncei_matched = ncei.merge(matches, on="ncei_id")
ncei_matched = ncei_matched[["id", "location_name", "tsunami_id", *IMPACT_COLS]]

usgs_quakes = usgs.merge(ncei_matched, on="id", how="left")
usgs_quakes["source"] = np.where(usgs_quakes["id"].isin(matches["id"]), "both", "usgs")

# NCEI events with no USGS match keep their own coordinates and magnitude
ncei_only = ncei[~ncei["ncei_id"].isin(matches["ncei_id"])].copy()
ncei_only["id"] = "ncei_" + ncei_only["ncei_id"].astype(str)
ncei_only["source"] = "ncei"
ncei_only = ncei_only.drop(columns="ncei_id")

quakes = pd.concat([usgs_quakes, ncei_only], ignore_index=True)
quakes["year"] = quakes["year"].astype(int)

# NCEI gives a tsunami ID when the quake caused a tsunami
quakes["tsunami"] = quakes["tsunami_id"].notna()
quakes = quakes.drop(columns="tsunami_id")


# ---------- 5. Assign each quake a country (iso3 code) ----------

# First choice: the country named at the start of the NCEI location,
# e.g. "TURKEY; SYRIA: HATAY" -> "TURKEY"
ncei_country = quakes["location_name"].str.split(":").str[0]
ncei_country = ncei_country.str.split(r"[;,\-]").str[0].str.strip()

# Names that are not countries (US states, oceans) stay blank and use coordinates below
logging.getLogger("country_converter").setLevel(logging.ERROR)
names = ncei_country.dropna().unique()
codes = coco.convert(list(names), to="ISO3", not_found=np.nan)
quakes["iso3"] = ncei_country.map(dict(zip(names, codes)))

# Second choice: the country the quake is in, or the nearest one within OFFSHORE_KM.
# Both layers use the Equal Earth projection (EPSG:8857) so distances are in meters.
countries = gpd.read_file(DATA / "ne_50m_admin_0_countries.zip")
countries = countries[["ADM0_A3", "geometry"]].to_crs("EPSG:8857")

points = gpd.GeoDataFrame(
    index=quakes.index,
    geometry=gpd.points_from_xy(quakes["longitude"], quakes["latitude"]),
    crs="EPSG:4326",
).to_crs("EPSG:8857")

nearest = gpd.sjoin_nearest(points, countries, max_distance=OFFSHORE_KM * 1000, how="left")
nearest = nearest[~nearest.index.duplicated()]  # a quake on a border matches twice; keep one

quakes["iso3"] = quakes["iso3"].fillna(nearest["ADM0_A3"])


# ---------- 6. Load HDI and reshape to one row per country and year ----------

hdi = pd.read_csv(DATA / "HDR25_Composite_indices_complete_time_series.csv", encoding="latin-1")

# Drop the regional and world averages
hdi = hdi[~hdi["iso3"].str.startswith("ZZ")]

# Wide to long: columns like "hdi_1990" become rows with var="hdi", year=1990
country_cols = ["iso3", "country", "region", "hdicode"]
hdi_long = hdi.melt(id_vars=country_cols, var_name="var")

# Keep only the indicators in HDI_VARS
var_pattern = rf"^({'|'.join(HDI_VARS)})_(\d{{4}})$"
hdi_long[["var", "year"]] = hdi_long["var"].str.extract(var_pattern)
hdi_long = hdi_long.dropna(subset=["var"])
hdi_long["year"] = hdi_long["year"].astype(int)

# One column per indicator
hdi_long = hdi_long.pivot(index=[*country_cols, "year"], columns="var", values="value")
hdi_long = hdi_long.reset_index().rename_axis(columns=None)


# ---------- 7. Load World Bank Gini and GDP, one row per country and year ----------

def world_bank_long(data, value_name):
    """Wide to long: one column per year becomes rows with iso3, year, and the value."""
    year_cols = [col for col in data.columns if str(col).isdigit()]
    result = data.melt(id_vars="Country Code", value_vars=year_cols, var_name="year", value_name=value_name)
    return result.rename(columns={"Country Code": "iso3"}).astype({"year": int})


gini = world_bank_long(pd.read_csv(DATA / "gini.csv", skiprows=4), "gini")
gdp = world_bank_long(pd.read_excel(DATA / "gdp.xls", header=3), "gdp")


# ---------- 8. Join HDI, Gini, and GDP on country and year, then save ----------

joined = quakes.merge(hdi_long, on=["iso3", "year"], how="left")
joined = joined.merge(gini, on=["iso3", "year"], how="left", validate="many_to_one")
joined = joined.merge(gdp, on=["iso3", "year"], how="left", validate="many_to_one")
joined = joined.sort_values("time").reset_index(drop=True)

joined.to_csv(DATA / "earthquakes_master.csv", index=False)