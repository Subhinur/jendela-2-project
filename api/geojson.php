<?php
declare(strict_types=1);

require_once __DIR__ . '/sheet-progress.php';

$datasets = [
    'sabah' => __DIR__ . '/../data/sabah_only.geojson',
    'sites' => __DIR__ . '/../data/sites.geojson',
];

$dataset = $_GET['dataset'] ?? '';

if (!array_key_exists($dataset, $datasets)) {
    http_response_code(400);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'error' => 'Invalid dataset. Use dataset=sabah or dataset=sites.',
    ]);
    exit;
}

$path = $datasets[$dataset];

if (!is_file($path)) {
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'error' => 'Dataset file was not found.',
    ]);
    exit;
}

header('Content-Type: application/geo+json; charset=utf-8');
header('Cache-Control: no-store');

if ($dataset !== 'sites') {
    readfile($path);
    exit;
}

$contents = file_get_contents($path);
$contents = preg_replace('/^\xEF\xBB\xBF/', '', $contents ?: '');
$geojson = json_decode($contents ?: '', true);

if (!is_array($geojson) || !isset($geojson['features']) || !is_array($geojson['features'])) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Site data file is invalid.']);
    exit;
}

$env = loadEnvFile(__DIR__ . '/../.env');
$sheet = loadSheetProgress(trim((string)($env['GOOGLE_SHEET_CSV_URL'] ?? '')));
$statuses = $sheet['statuses'];

foreach ($geojson['features'] as &$feature) {
    $siteId = (string)($feature['properties']['site_id'] ?? '');
    $status = $statuses[$siteId] ?? 'red';

    $feature['properties']['traffic_status'] = $status;
    $feature['properties']['traffic_label'] = sheetProgressLabel($status);
    $feature['properties']['progress_source'] = $sheet['configured'] && $sheet['error'] === null
        ? 'google_sheet'
        : 'default';
}

unset($feature);

echo json_encode($geojson, JSON_UNESCAPED_SLASHES);
