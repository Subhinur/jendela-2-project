<?php
function loadEnv(string $path): array
{
    if (!is_file($path)) {
        return [];
    }

    $values = [];
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);

    foreach ($lines as $line) {
        $line = trim($line);

        if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) {
            continue;
        }

        [$key, $value] = explode('=', $line, 2);
        $key = trim($key);
        $value = trim($value, " \t\n\r\0\x0B\"'");

        if ($key !== '') {
            $values[$key] = $value;
        }
    }

    return $values;
}

$env = loadEnv(__DIR__ . '/.env');
$pageTitle = 'Jendela 2 Project';
$mapboxVersion = 'v3.10.0';
$mapboxToken = $env['MAPBOX_TOKEN'] ?? '';
$googleSheetSyncSeconds = max(0, (int)($env['GOOGLE_SHEET_SYNC_SECONDS'] ?? 60));
$assetVersion = (string)time();
?>
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title><?= htmlspecialchars($pageTitle, ENT_QUOTES, 'UTF-8') ?></title>
    <link rel="preconnect" href="https://api.mapbox.com" />
    <link
      href="https://api.mapbox.com/mapbox-gl-js/<?= htmlspecialchars($mapboxVersion, ENT_QUOTES, 'UTF-8') ?>/mapbox-gl.css"
      rel="stylesheet"
    />
    <link rel="stylesheet" href="styles.css?v=<?= htmlspecialchars($assetVersion, ENT_QUOTES, 'UTF-8') ?>" />
  </head>
  <body>
    <main class="app-shell">
      <aside class="sidebar" aria-label="Jendela 2 controls and site list">
        <section class="brand-block">
          <p class="eyebrow">Sabah Connectivity Map</p>
          <h1><?= htmlspecialchars($pageTitle, ENT_QUOTES, 'UTF-8') ?></h1>
          <p class="intro">
            Track JENDELA sites across Sabah with site status, search,
            and live map focus.
          </p>
        </section>

        <section class="stats-grid" aria-label="Site summary">
          <article>
            <span id="totalSites">0</span>
            <p>Total sites</p>
          </article>
          <article>
            <span id="greenSites">0</span>
            <p>Complete</p>
          </article>
          <article>
            <span id="yellowSites">0</span>
            <p>In progress</p>
          </article>
          <article>
            <span id="redSites">0</span>
            <p>Pending</p>
          </article>
        </section>

        <section class="filters" aria-label="Map filters">
          <label for="statusFilter">Progress status</label>
          <select id="statusFilter">
            <option value="all">All statuses</option>
            <option value="red">Pending</option>
            <option value="yellow">In progress</option>
            <option value="green">Complete</option>
            <option value="other">Others</option>
          </select>

          <label for="searchInput">Search site</label>
          <input id="searchInput" type="search" placeholder="Site name or ID" />
        </section>

        <section class="sync-panel" aria-label="Google Sheet sync">
          <h2>Google Sheet</h2>
          <button id="syncSheetButton" class="sync-button" type="button">Refresh Google Sheet</button>
          <p id="syncStatus">Progress is read live from Google Sheet.</p>
        </section>

        <section class="site-list-panel">
          <div class="section-header">
            <h2>Sites</h2>
            <button id="resetMapButton" type="button">Reset</button>
          </div>
          <div class="site-list" id="siteList" aria-live="polite"></div>
        </section>
      </aside>

      <section class="map-stage">
        <div id="map" aria-label="Mapbox map of Sabah Jendela sites"></div>
        <div class="map-error" id="mapError" hidden></div>
      </section>
    </main>

    <script src="https://api.mapbox.com/mapbox-gl-js/<?= htmlspecialchars($mapboxVersion, ENT_QUOTES, 'UTF-8') ?>/mapbox-gl.js"></script>
    <script>
      window.JENDELA_CONFIG = {
        mapboxToken: <?= json_encode($mapboxToken, JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_HEX_AMP) ?>,
        googleSheetSyncSeconds: <?= json_encode($googleSheetSyncSeconds) ?>,
      };
    </script>
    <script src="app.js?v=<?= htmlspecialchars($assetVersion, ENT_QUOTES, 'UTF-8') ?>"></script>
  </body>
</html>
