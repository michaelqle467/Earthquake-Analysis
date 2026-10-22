# Data

The earthquake files cover 1990–2023, the years the UNDP HDI data is available.

| File | Source | Description |
|---|---|---|
| `usgs_earthquakes_m5.5_1990-2023.csv` | [USGS Earthquake Catalog](https://earthquake.usgs.gov/earthquakes/search/) | Physical data (location, depth, magnitude) for every M5.5+ earthquake worldwide |
| `ncei_hazard_quakes_1990-2023.tsv` | [NCEI Significant Earthquake Database](https://www.ngdc.noaa.gov/hazel/view/hazards/earthquake/search) | Human impact (deaths, injuries, damage, houses destroyed) for earthquakes that caused harm |
| `HDR25_Composite_indices_complete_time_series.csv` | [UNDP Human Development Report 2025](https://hdr.undp.org/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv) | Socioeconomic context (HDI, income, life expectancy, population) by country and year |
| `gini.csv` | [World Bank, Gini index (SI.POV.GINI)](https://data.worldbank.org/indicator/SI.POV.GINI) | Income inequality by country and year (survey years only, so many gaps) |
| `gdp.xls` | [World Bank, GDP in current US$ (NY.GDP.MKTP.CD)](https://data.worldbank.org/indicator/NY.GDP.MKTP.CD) | Total GDP by country and year |
| `ne_50m_admin_0_countries.zip` | [Natural Earth, Admin 0 Countries, 1:50m](https://naciscdn.org/naturalearth/50m/cultural/ne_50m_admin_0_countries.zip) | Country borders, used to assign each earthquake to a country |

`earthquakes_master.csv` is the output of `build_dataset.py`: one row per earthquake, with its impact and its country's HDI, Gini, and GDP in that year. `earthquakes_joined.csv` is the earlier version without `gini` and `gdp`, kept for existing notebooks.

## Data dictionary: `earthquakes_master.csv`

Each row is a USGS M5.5+ earthquake, or an NCEI earthquake that USGS doesn't have. A blank cell means the source has no value, **not zero**: most quakes have no NCEI record, so their impact columns are blank.

| Column | From | Meaning |
|---|---|---|
| `id` | USGS | USGS event ID (`ncei_<n>` for quakes only in NCEI) |
| `time` | USGS | Date and time, UTC |
| `year` | USGS | Year of `time` |
| `latitude`, `longitude` | USGS | Epicenter |
| `depth` | USGS | Depth in km |
| `mag` | USGS | Magnitude |
| `place` | USGS | Location description, e.g. "45 km SW of Lima, Peru" |
| `location_name` | NCEI | Location description, e.g. "TURKEY; SYRIA: HATAY" |
| `deaths` | NCEI | Total deaths, including from tsunamis and other effects |
| `injuries` | NCEI | Total injuries |
| `damage_musd` | NCEI | Total damage, millions of US$ (not inflation-adjusted) |
| `houses_destroyed` | NCEI | Total houses destroyed |
| `houses_damaged` | NCEI | Total houses damaged |
| `tsunami` | NCEI | True if the quake caused a tsunami |
| `source` | Built | `usgs`, `ncei`, or `both` (matched within 5 minutes and 100 km) |
| `iso3` | Built | Country code: the country named in `location_name`, otherwise the country the epicenter is in or within 200 km of (Natural Earth borders) |
| `country` | UNDP | Country name |
| `region` | UNDP | Developing-country region (EAP, ECA, LAC, SA, SSA, AS = Arab States); blank for high-income countries |
| `hdicode` | UNDP | HDI group: Low, Medium, High, Very High |
| `hdi` | UNDP | Human Development Index, 0–1 |
| `ihdi` | UNDP | HDI adjusted for inequality, 0–1 |
| `gnipc` | UNDP | Gross national income per person, 2021 PPP $ |
| `le` | UNDP | Life expectancy at birth, years |
| `pop_total` | UNDP | Population, millions |
| `gini` | World Bank | Gini index of income inequality, 0–100 (many country-years blank) |
| `gdp` | World Bank | Total GDP, current US$ |

For quakes only in NCEI, the USGS columns (`time` through `mag`) come from NCEI instead and `place` is blank. UNDP and World Bank columns are joined on `iso3` and `year`.
