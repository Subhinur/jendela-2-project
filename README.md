# Jendela 2 Project

A Mapbox dashboard for Sabah JENDELA sites.

## Run

Put your Mapbox public access token in `.env`:

```text
MAPBOX_TOKEN=pk.your_mapbox_token_here
GOOGLE_SHEET_CSV_URL=https://docs.google.com/spreadsheets/d/e/YOUR_PUBLISHED_SHEET_ID/pub?gid=0&single=true&output=csv
GOOGLE_SHEET_UPDATE_URL=https://script.google.com/macros/s/YOUR_DEPLOYED_SCRIPT_ID/exec
GOOGLE_SHEET_UPDATE_SECRET=
GOOGLE_SHEET_SYNC_SECONDS=60
```

From this folder:

```powershell
php -S localhost:8081
```

Open `http://localhost:8081`.

The dashboard reads `MAPBOX_TOKEN` from `.env`.

## Data

- `data/sabah_only.geojson` contains the Sabah boundary.
- `data/sites.geojson` contains point locations for sites shown on the map.
- `api/geojson.php` serves the GeoJSON files and overlays Google Sheet progress live.
- `api/sheet-progress.php` reads survey progress from Google Sheet CSV.
- `api/update-progress.php` saves dashboard progress changes back to Google Sheet.

Replace `data/sites.geojson` with your real site coordinates when they are ready.

## Google Sheet Sync

Create a Google Sheet with at least these columns:

```text
site_id, progress
```

The `site_id` values must match the dashboard IDs, for example `JEN2_3641_WF_1`.

Accepted `progress` values:

```text
red, yellow, green
pending, in progress, complete
pending, ongoing, done
```

In Google Sheets, use **File > Share > Publish to web**, choose CSV, copy the CSV URL, and put it in `GOOGLE_SHEET_CSV_URL`.

## Dashboard Status Updates

To let the dashboard write progress changes back into Google Sheet:

1. Open the Google Sheet.
2. Go to **Extensions > Apps Script**.
3. Paste the contents of `google-apps-script.gs`.
4. Update `SHEET_NAME` if your tab is not named `Sheet1`.
5. Optional: put a private value in `SECRET`, then use the same value in `GOOGLE_SHEET_UPDATE_SECRET`.
6. Click **Deploy > New deployment > Web app**.
7. Set **Execute as** to yourself and **Who has access** to anyone with the link.
8. Copy the `/exec` web app URL into `GOOGLE_SHEET_UPDATE_URL`.

After that, changing a site status in the dashboard updates the matching `site_id` row in the Sheet.
