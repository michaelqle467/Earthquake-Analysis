# 209-FA26-Final-Project

## Draft Hypotheses
- Quakes of similar size kill more people in less developed countries
- Poorer countries suffer more economic damage from earthquakes
- Very High development lowers the chance a quake kills anyone
- Poorer countries just get stronger quakes
- Quakes have become less deadly over time

## Setup
Uses [uv](https://docs.astral.sh/uv/). `uv sync` installs the exact versions in `uv.lock`.

```
uv sync
uv run build_dataset.py   # rebuilds data/earthquakes_master.csv
```


