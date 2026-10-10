# Data

All files cover 1990–2023, the years the UNDP HDI data is available.

| File | Source | Description |
|---|---|---|
| `usgs_earthquakes_m5.5_1990-2023.csv` | [USGS Earthquake Catalog](https://earthquake.usgs.gov/earthquakes/search/) | Physical data (location, depth, magnitude) for every M5.5+ earthquake worldwide |
| `ncei_hazard_quakes_1990-2023.tsv` | [NCEI Significant Earthquake Database](https://www.ngdc.noaa.gov/hazel/view/hazards/earthquake/search) | Human impact (deaths, injuries, damage, houses destroyed) for earthquakes that caused harm |
| `HDR25_Composite_indices_complete_time_series.csv` | [UNDP Human Development Report 2025](https://hdr.undp.org/sites/default/files/2025_HDR/HDR25_Composite_indices_complete_time_series.csv) | Socioeconomic context (HDI, income, life expectancy, population) by country and year |
| `ne_50m_admin_0_countries.zip` | [Natural Earth, Admin 0 Countries, 1:50m](https://naciscdn.org/naturalearth/50m/cultural/ne_50m_admin_0_countries.zip) | Country borders, used to assign each earthquake to a country |

`earthquakes_joined.csv` is the output of `build_dataset.py`: one row per earthquake, with its impact and its country's HDI in that year.
