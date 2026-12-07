"""Join USGS earthquakes, NCEI impact data, UNDP HDI, and World Bank Gini, GDP, and GDP growth.

Outputs (see data/README.md for details):
- data/earthquakes_master.csv: one row per M5.5+ earthquake (USGS, plus NCEI events USGS doesn't have)
- data/earthquakes_below_m5.5.csv: the NCEI events below M5.5, same columns, for the magnitude histogram only
- data/country_year.csv: one row per country and year, the socioeconomic data joined onto each quake
- data/countries.geojson: simplified country borders for the web map, keyed by the same iso3 codes
"""

import logging
from pathlib import Path

import country_converter as coco
import geopandas as gpd
import numpy as np
import pandas as pd
import shapely

DATA = Path(__file__).parent.parent / "data"

FIRST_YEAR, LAST_YEAR = 1990, 2023  # years with UNDP HDI data
# Smallest magnitude kept. The USGS catalog is complete from M5.5, harmless quakes
# included. Below that, the only quakes we have are NCEI's "significant" (harmful)
# ones, so deaths per quake would look far higher there than they really are.
# The cutoff also drops mining collapses and explosions NCEI logs as tiny quakes.
MIN_MAG = 5.5
MATCH_MINUTES = 5  # max time gap for a USGS-NCEI match
MATCH_KM = 100  # max distance for a USGS-NCEI match
OFFSHORE_KM = 200  # max distance to assign an offshore quake to a country
MAP_SIMPLIFY_DEGREES = 0.05  # how much to simplify border shapes for the web map

# UNDP HDI group cutoffs: Low < 0.550 <= Medium < 0.700 <= High < 0.800 <= Very High
HDI_BINS = [0, 0.55, 0.70, 0.80, np.inf]
HDI_GROUPS = ["Low", "Medium", "High", "Very High"]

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

# NCEI events with no USGS match keep their own coordinates and magnitude.
# Unknown magnitudes are dropped. Those below MIN_MAG are saved to their own file at the end.
ncei_only = ncei[~ncei["ncei_id"].isin(matches["ncei_id"]) & ncei["mag"].notna()].copy()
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
# Natural Earth's own codes differ from ISO for a few countries (South Sudan is SDS, not SSD),
# so use the ISO code where there is one. Kosovo has none; use the World Bank's XKX.
borders = gpd.read_file(DATA / "ne_50m_admin_0_countries.zip")
borders["iso3"] = borders["ISO_A3"].where(borders["ISO_A3"] != "-99", borders["ADM0_A3"])
borders["iso3"] = borders["iso3"].replace({"KOS": "XKX"})
borders = borders[["iso3", "ADMIN", "geometry"]]

# Both layers use the Equal Earth projection (EPSG:8857) so distances are in meters
points = gpd.GeoDataFrame(
    index=quakes.index,
    geometry=gpd.points_from_xy(quakes["longitude"], quakes["latitude"]),
    crs="EPSG:4326",
).to_crs("EPSG:8857")

nearest = gpd.sjoin_nearest(points, borders.to_crs("EPSG:8857"), max_distance=OFFSHORE_KM * 1000, how="left")
nearest = nearest[~nearest.index.duplicated()]  # a quake on a border matches twice; keep one

quakes["iso3"] = quakes["iso3"].fillna(nearest["iso3"])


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


# ---------- 7. Load World Bank Gini, GDP, and GDP growth, one row per country and year ----------

def world_bank_long(data, value_name):
    """Wide to long: one column per year becomes rows with iso3, year, and the value."""
    year_cols = [col for col in data.columns if str(col).isdigit()]
    result = data.melt(id_vars="Country Code", value_vars=year_cols, var_name="year", value_name=value_name)
    return result.rename(columns={"Country Code": "iso3"}).astype({"year": int})


gdp_raw = pd.read_excel(DATA / "gdp.xls", header=3)
gini = world_bank_long(pd.read_csv(DATA / "gini.csv", skiprows=4), "gini")
gdp = world_bank_long(gdp_raw, "gdp")
gdp_growth = world_bank_long(pd.read_csv(DATA / "gdp_growth.csv", skiprows=4), "gdp_growth")


# ---------- 8. Build the country-year table: every country on the map or in the HDI, every year ----------

# The World Bank files also have regional aggregates (e.g. WLD); this list of countries leaves them out
iso3s = sorted(set(borders["iso3"]) | set(hdi["iso3"]))
country_year = pd.MultiIndex.from_product(
    [iso3s, range(FIRST_YEAR, LAST_YEAR + 1)], names=["iso3", "year"]
).to_frame(index=False)

country_year = country_year.merge(hdi_long, on=["iso3", "year"], how="left", validate="one_to_one")
country_year = country_year.merge(gini, on=["iso3", "year"], how="left", validate="one_to_one")
country_year = country_year.merge(gdp, on=["iso3", "year"], how="left", validate="one_to_one")
country_year = country_year.merge(gdp_growth, on=["iso3", "year"], how="left", validate="one_to_one")

# Country name: UNDP's, else the World Bank's, else Natural Earth's (e.g. Taiwan, Guam)
names = (
    hdi.set_index("iso3")["country"]
    .combine_first(gdp_raw.set_index("Country Code")["Country Name"])
    .combine_first(borders.drop_duplicates("iso3").set_index("iso3")["ADMIN"])
)
country_year["country"] = country_year["iso3"].map(names)

# HDI group for that year (UNDP's hdicode is one fixed group per country, from the latest year)
country_year["hdi_group"] = pd.cut(country_year["hdi"], bins=HDI_BINS, labels=HDI_GROUPS, right=False)

country_year = country_year[
    ["iso3", "year", "country", "region", "hdicode", "hdi_group", *HDI_VARS, "gini", "gdp", "gdp_growth"]
]
country_year.to_csv(DATA / "country_year.csv", index=False)


# ---------- 9. Join each quake to its country and year, then save ----------

joined = quakes.merge(country_year, on=["iso3", "year"], how="left", validate="many_to_one")

# Quakes whose code is not in the table (NCEI names for territories like Guadeloupe) get country_converter's name
unnamed = joined["country"].isna() & joined["iso3"].notna()
joined.loc[unnamed, "country"] = coco.CountryConverter().pandas_convert(
    joined.loc[unnamed, "iso3"], src="ISO3", to="name_short"
)
joined = joined.sort_values("time").reset_index(drop=True)

joined[joined["mag"] >= MIN_MAG].to_csv(DATA / "earthquakes_master.csv", index=False)
# The magnitude histogram shows these small quakes too; nothing else on the site uses them.
joined[joined["mag"] < MIN_MAG].to_csv(DATA / "earthquakes_below_m5.5.csv", index=False)


# ---------- 10. Save simplified borders for the web map ----------

# Simplify shared borders together so neighbors still line up without gaps
map_borders = borders[["iso3", "geometry"]].copy()
map_borders["geometry"] = map_borders.geometry.simplify_coverage(MAP_SIMPLIFY_DEGREES)

# d3 draws a polygon's outer ring clockwise; the other direction fills the whole globe instead
map_borders["geometry"] = shapely.orient_polygons(map_borders.geometry.values, exterior_cw=True)

(DATA / "countries.geojson").unlink(missing_ok=True)
map_borders.to_file(DATA / "countries.geojson", driver="GeoJSON", COORDINATE_PRECISION=3)