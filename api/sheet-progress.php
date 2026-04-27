<?php
declare(strict_types=1);

function loadEnvFile(string $path): array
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

function normalizeSheetHeader(string $value): string
{
    $value = strtolower(trim($value));
    $value = preg_replace('/[^a-z0-9]+/', '_', $value) ?? $value;
    return trim($value, '_');
}

function normalizeSheetProgress(string $value): string
{
    $value = strtolower(trim($value));

    $green = ['green', 'complete', 'completed', 'done', 'finish', 'finished', 'survey done', 'survey complete'];
    $yellow = ['yellow', 'in progress', 'inprogress', 'progress', 'ongoing', 'surveying', 'pending review'];
    $red = ['', 'red', 'not started', 'not start', 'not yet', 'pending', 'todo', 'to do'];

    if (in_array($value, $green, true)) {
        return 'green';
    }

    if (in_array($value, $yellow, true)) {
        return 'yellow';
    }

    if (in_array($value, $red, true)) {
        return 'red';
    }

    return 'red';
}

function sheetProgressLabel(string $status): string
{
    return match ($status) {
        'green' => 'Complete',
        'yellow' => 'In progress',
        default => 'Pending',
    };
}

function sheetUrlLooksCsv(string $url): bool
{
    $parts = parse_url($url);
    parse_str((string)($parts['query'] ?? ''), $query);

    return (($query['output'] ?? '') === 'csv') || (($query['format'] ?? '') === 'csv');
}

function fetchSheetUrl(string $url): string|false
{
    $context = stream_context_create([
        'http' => [
            'timeout' => 15,
            'ignore_errors' => true,
        ],
    ]);

    $contents = @file_get_contents($url, false, $context);

    if ($contents !== false && trim($contents) !== '') {
        return $contents;
    }

    $curl = trim((string)shell_exec('where curl.exe 2>NUL'));

    if ($curl === '') {
        return false;
    }

    $command = 'curl.exe -L --silent --show-error --max-time 20 ' . escapeshellarg($url);
    $output = [];
    $exitCode = 1;
    exec($command, $output, $exitCode);

    if ($exitCode !== 0) {
        return false;
    }

    $contents = implode("\n", $output);
    return trim($contents) === '' ? false : $contents;
}

function loadSheetProgress(string $csvUrl): array
{
    if ($csvUrl === '') {
        return [
            'configured' => false,
            'statuses' => [],
            'row_count' => 0,
            'recognized_rows' => 0,
            'error' => null,
        ];
    }

    if (!sheetUrlLooksCsv($csvUrl)) {
        return [
            'configured' => true,
            'statuses' => [],
            'row_count' => 0,
            'recognized_rows' => 0,
            'error' => 'GOOGLE_SHEET_CSV_URL must contain output=csv or format=csv.',
        ];
    }

    $csv = fetchSheetUrl($csvUrl);

    if ($csv === false || trim($csv) === '') {
        return [
            'configured' => true,
            'statuses' => [],
            'row_count' => 0,
            'recognized_rows' => 0,
            'error' => 'Could not read Google Sheet CSV URL.',
        ];
    }

    $handle = fopen('php://temp', 'r+');
    fwrite($handle, $csv);
    rewind($handle);

    $headers = fgetcsv($handle);

    if ($headers === false) {
        fclose($handle);
        return [
            'configured' => true,
            'statuses' => [],
            'row_count' => 0,
            'recognized_rows' => 0,
            'error' => 'Google Sheet CSV has no header row.',
        ];
    }

    $normalizedHeaders = array_map('normalizeSheetHeader', $headers);
    $siteIdColumns = ['site_id', 'jen2_id', 'siteid', 'id'];
    $progressColumns = ['progress', 'traffic_status', 'status', 'survey_status', 'mark'];
    $siteIdIndex = null;
    $progressIndex = null;

    foreach ($normalizedHeaders as $index => $header) {
        if ($siteIdIndex === null && in_array($header, $siteIdColumns, true)) {
            $siteIdIndex = $index;
        }

        if ($progressIndex === null && in_array($header, $progressColumns, true)) {
            $progressIndex = $index;
        }
    }

    if ($siteIdIndex === null || $progressIndex === null) {
        fclose($handle);
        return [
            'configured' => true,
            'statuses' => [],
            'row_count' => 0,
            'recognized_rows' => 0,
            'error' => 'Google Sheet must include site_id or jen2_id, and progress or status columns.',
        ];
    }

    $statuses = [];
    $rowCount = 0;

    while (($row = fgetcsv($handle)) !== false) {
        $rowCount++;
        $siteId = trim((string)($row[$siteIdIndex] ?? ''));

        if ($siteId === '') {
            continue;
        }

        $statuses[$siteId] = normalizeSheetProgress((string)($row[$progressIndex] ?? ''));
    }

    fclose($handle);

    return [
        'configured' => true,
        'statuses' => $statuses,
        'row_count' => $rowCount,
        'recognized_rows' => count($statuses),
        'error' => null,
    ];
}
