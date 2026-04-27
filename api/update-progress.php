<?php
declare(strict_types=1);

require_once __DIR__ . '/sheet-progress.php';

const ALLOWED_PROGRESS_STATUSES = ['red', 'yellow', 'green'];

function sendJson(int $statusCode, array $payload): void
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_SLASHES);
    exit;
}

function postJsonWithCurlBinary(string $url, string $json): array
{
    $curl = trim((string)shell_exec('where curl.exe 2>NUL'));

    if ($curl === '') {
        return ['ok' => false, 'body' => '', 'error' => 'curl.exe was not found.'];
    }

    $command = 'curl.exe -L --silent --show-error --max-time 20'
        . ' -H "Content-Type: application/json" --data-binary '
        . escapeshellarg($json)
        . ' '
        . escapeshellarg($url);
    $output = [];
    $exitCode = 1;
    exec($command, $output, $exitCode);

    return [
        'ok' => $exitCode === 0,
        'body' => implode("\n", $output),
        'error' => $exitCode === 0 ? null : 'Google Sheet update request failed.',
    ];
}

function postJsonToUrl(string $url, array $payload): array
{
    $separator = str_contains($url, '?') ? '&' : '?';
    $requestUrl = $url . $separator . http_build_query($payload);

    $context = stream_context_create([
        'http' => [
            'method' => 'GET',
            'timeout' => 20,
            'ignore_errors' => true,
        ],
    ]);

    $body = @file_get_contents($requestUrl, false, $context);

    if ($body !== false && trim($body) !== '') {
        return ['ok' => true, 'body' => $body, 'error' => null];
    }

    $curl = trim((string)shell_exec('where curl.exe 2>NUL'));

    if ($curl === '') {
        return ['ok' => false, 'body' => '', 'error' => 'curl.exe was not found.'];
    }

    $command = 'curl.exe -L --silent --show-error --max-time 20 ' . escapeshellarg($requestUrl);
    $output = [];
    $exitCode = 1;
    exec($command, $output, $exitCode);

    return [
        'ok' => $exitCode === 0,
        'body' => implode("\n", $output),
        'error' => $exitCode === 0 ? null : 'Google Sheet update request failed.',
    ];
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    sendJson(405, ['error' => 'Use POST to update progress.']);
}

$env = loadEnvFile(__DIR__ . '/../.env');
$updateUrl = trim((string)($env['GOOGLE_SHEET_UPDATE_URL'] ?? ''));
$secret = trim((string)($env['GOOGLE_SHEET_UPDATE_SECRET'] ?? ''));

if ($updateUrl === '') {
    sendJson(500, [
        'error' => 'Add GOOGLE_SHEET_UPDATE_URL to .env after deploying the Apps Script web app.',
    ]);
}

$input = json_decode(file_get_contents('php://input') ?: '', true);

if (!is_array($input)) {
    sendJson(400, ['error' => 'Request body must be JSON.']);
}

$siteId = trim((string)($input['site_id'] ?? ''));
$status = normalizeSheetProgress((string)($input['status'] ?? ''));

if ($siteId === '') {
    sendJson(400, ['error' => 'site_id is required.']);
}

if (!in_array($status, ALLOWED_PROGRESS_STATUSES, true)) {
    sendJson(400, ['error' => 'Status must be pending, in progress, or complete.']);
}

$sheetPayload = [
    'site_id' => $siteId,
    'status' => $status,
    'progress' => sheetProgressLabel($status),
];

if ($secret !== '') {
    $sheetPayload['secret'] = $secret;
}

$response = postJsonToUrl($updateUrl, $sheetPayload);

if (!$response['ok']) {
    sendJson(502, [
        'error' => $response['error'] ?: 'Could not update Google Sheet.',
    ]);
}

$decoded = json_decode((string)$response['body'], true);

if (!is_array($decoded)) {
    sendJson(502, [
        'error' => 'Google Sheet update did not return JSON. Check the Apps Script web app access and deployment URL.',
    ]);
}

if (($decoded['ok'] ?? false) !== true) {
    sendJson(502, [
        'error' => (string)($decoded['error'] ?? 'Google Sheet update was rejected.'),
    ]);
}

if ((string)($decoded['site_id'] ?? '') !== $siteId) {
    sendJson(502, [
        'error' => 'Google Sheet update endpoint is reachable, but the latest Apps Script code is not deployed yet.',
    ]);
}

sendJson(200, [
    'ok' => true,
    'site_id' => $siteId,
    'status' => $status,
    'label' => sheetProgressLabel($status),
]);
