# Global Earthquake Inequalities

DATASCI 209 final project (Group 3): how earthquake deaths and damage relate to a country's development.

## Contents

| Folder | Contents |
|---|---|
| [data/](data/) | Raw source files and the datasets built from them. See [data/README.md](data/README.md) for sources and a data dictionary. |
| [pipeline/](pipeline/) | `build_dataset.py`, which cleans and joins the raw files into the datasets the notebooks and website use. |
| [notebooks/](notebooks/) | Exploratory analysis and Altair prototypes. |
| [figures/](figures/) | Charts exported from the notebooks. |
| [docs/](docs/) | Completed assignments. |
| [web/](web/) | The interactive D3 dashboard, built with [Vite](https://vite.dev) and hosted on Vercel. |

## Rebuild the datasets

Uses [uv](https://docs.astral.sh/uv/). `uv sync` installs the exact Python package versions in `uv.lock`.

```
uv sync
uv run pipeline/build_dataset.py
```

## Run the website

Needs [Node.js](https://nodejs.org). The site reads the datasets in `data/` directly, so rebuild those first if the raw data changed.

```
cd web
npm install      # first time only: downloads d3 and vite into web/node_modules
npm run dev      # starts a local site; open the link it prints. Edits show up on save.
npm run build    # optional: builds the final site into web/dist, as Vercel does
```

## Publish the website

The site is live at https://earthquake-inequality.vercel.app. It doesn't update on push (Vercel's free plan can't connect to the school's GitHub organization), so publish changes from your computer, from the repo root:

```
npx vercel login          # first time only
npx vercel deploy --prod
```

`vercel.json` tells Vercel how to build the site, and `.vercelignore` limits the upload to the files the site needs.
