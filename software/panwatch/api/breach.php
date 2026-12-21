<?php
// PAN Watch: checks whether an email address appears in known data breaches.
// Works with either service, whichever key file exists in the private folder next to public_html:
//   <home>/domains/zapplink.in/panwatch-private/hibp-key.txt   (Have I Been Pwned, paid API plan)
//   <home>/domains/zapplink.in/panwatch-private/xon-key.txt    (XposedOrNot xonPlus, paid API plan)
// No key is in this file or in the app. The email address is passed on for this one check and is not
// written anywhere by this file. Request counts are kept under a hash of the visitor's IP to stop misuse.
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const ALLOWED_HOSTS = ['tools.zapplink.in'];
const PER_IP_HOUR = 10;
const PER_IP_DAY = 30;
const ALL_MINUTE = 8;   // HIBP's smallest plan allows 10 a minute

function out(int $code, array $body): void { http_response_code($code); echo json_encode($body); exit; }

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$from = $origin !== '' ? $origin : ($_SERVER['HTTP_REFERER'] ?? '');
if (!in_array(strtolower((string)parse_url($from, PHP_URL_HOST)), ALLOWED_HOSTS, true)) out(403, ['ok' => false, 'reason' => 'forbidden']);
if ($origin !== '') { header('Access-Control-Allow-Origin: ' . $origin); header('Vary: Origin'); }
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') out(405, ['ok' => false, 'reason' => 'method']);

$dir = __DIR__;
$pos = strpos($dir, '/public_html');
if ($pos === false) out(200, ['ok' => false, 'reason' => 'not_configured']);
$priv = substr($dir, 0, $pos) . '/panwatch-private';
if (!is_dir($priv)) @mkdir($priv, 0700, true);
$read = function (string $f): string { $k = is_readable($f) ? trim((string)file_get_contents($f)) : ''; return preg_match('/^[A-Za-z0-9_\-]{16,100}$/', $k) ? $k : ''; };
$provider = ''; $key = $read($priv . '/hibp-key.txt');
if ($key !== '') $provider = 'hibp'; else { $key = $read($priv . '/xon-key.txt'); if ($key !== '') $provider = 'xon'; }

$in = json_decode((string)file_get_contents('php://input', false, null, 0, 2048), true);
if (!is_array($in)) out(400, ['ok' => false, 'reason' => 'bad_request']);
if ($provider === '') out(200, ['ok' => false, 'reason' => 'not_configured']);
if (!empty($in['ping'])) out(200, ['ok' => true, 'ready' => true, 'provider' => $provider]);

$email = strtolower(trim((string)($in['email'] ?? '')));
if (strlen($email) > 254 || !filter_var($email, FILTER_VALIDATE_EMAIL)) out(400, ['ok' => false, 'reason' => 'bad_email']);

// Limits
$now = time();
$fh = @fopen($priv . '/breach-counts.json', 'c+');
if (!$fh) out(503, ['ok' => false, 'reason' => 'unavailable']);
flock($fh, LOCK_EX);
$c = json_decode((string)stream_get_contents($fh), true);
if (!is_array($c) || ($c['day'] ?? '') !== gmdate('Y-m-d', $now)) $c = ['day' => gmdate('Y-m-d', $now), 'ip' => [], 'min' => '', 'mc' => 0];
$ipHash = substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|' . $key), 0, 16);
$hour = gmdate('H', $now); $min = gmdate('H:i', $now);
$ip = $c['ip'][$ipHash] ?? ['d' => 0, 'h' => $hour, 'hc' => 0];
if ($ip['h'] !== $hour) { $ip['h'] = $hour; $ip['hc'] = 0; }
if ($c['min'] !== $min) { $c['min'] = $min; $c['mc'] = 0; }
$deny = '';
if ($ip['hc'] >= PER_IP_HOUR || $ip['d'] >= PER_IP_DAY) $deny = 'limit';
elseif ($c['mc'] >= ALL_MINUTE) $deny = 'busy';
else { $ip['hc']++; $ip['d']++; $c['ip'][$ipHash] = $ip; $c['mc']++; }
ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($c)); fflush($fh); flock($fh, LOCK_UN); fclose($fh);
if ($deny !== '') out(429, ['ok' => false, 'reason' => $deny]);

if ($provider === 'hibp') {
  $url = 'https://haveibeenpwned.com/api/v3/breachedaccount/' . rawurlencode($email) . '?truncateResponse=false';
  $hdr = ['hibp-api-key: ' . $key, 'User-Agent: PAN-Watch-tools.zapplink.in'];
} else {
  $url = 'https://plus-api.xposedornot.com/v3/check-email/' . rawurlencode($email) . '?detailed=true';
  $hdr = ['x-api-key: ' . $key, 'User-Agent: PAN-Watch-tools.zapplink.in'];
}
$ch = curl_init($url);
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_FOLLOWLOCATION => false, CURLOPT_HTTPHEADER => $hdr]);
$res = curl_exec($ch);
$code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($code === 404) out(200, ['ok' => true, 'provider' => $provider, 'found' => false, 'breaches' => []]);
if ($code === 401 || $code === 403) out(200, ['ok' => false, 'reason' => 'not_configured']);
if ($code === 429) out(429, ['ok' => false, 'reason' => 'busy']);
if ($res === false || $code !== 200) out(502, ['ok' => false, 'reason' => 'service_error', 'status' => $code]);
$j = json_decode((string)$res, true);
if (!is_array($j)) out(502, ['ok' => false, 'reason' => 'service_error']);

$clean = function ($s, int $n) { return mb_substr(trim(strip_tags((string)$s)), 0, $n); };
$list = [];
if ($provider === 'hibp') {
  foreach ($j as $b) if (is_array($b)) $list[] = [
    'name' => $clean($b['Title'] ?? $b['Name'] ?? '', 80), 'domain' => $clean($b['Domain'] ?? '', 80),
    'date' => $clean($b['BreachDate'] ?? '', 10),
    'data' => array_slice(array_map(fn($x) => $clean($x, 40), (array)($b['DataClasses'] ?? [])), 0, 12)];
} else {
  foreach ((array)($j['breaches'] ?? []) as $b) if (is_array($b)) $list[] = [
    'name' => $clean($b['breach_id'] ?? '', 80), 'domain' => $clean($b['domain'] ?? '', 80),
    'date' => $clean($b['breached_date'] ?? '', 10),
    'data' => array_slice(array_values(array_filter(array_map(fn($x) => $clean($x, 40), explode(';', (string)($b['xposed_data'] ?? ''))))), 0, 12)];
}
usort($list, fn($a, $b) => strcmp($b['date'], $a['date']));
out(200, ['ok' => true, 'provider' => $provider, 'found' => count($list) > 0, 'count' => count($list), 'breaches' => array_slice($list, 0, 30)]);
