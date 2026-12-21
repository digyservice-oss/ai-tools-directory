<?php
// PAN Watch: checks one link against Google Web Risk (lists of phishing, malware and unwanted-software sites).
// The Google API key is never in this file or in the app. It is read from a private file outside the
// website folder:  <home>/domains/zapplink.in/panwatch-private/webrisk-key.txt
// That folder is not served on the web. This file only forwards the link address and keeps:
//  - a 30 minute result cache, keyed by a hash of the link (the link itself is not stored)
//  - request counts keyed by a hash of the visitor's IP, to stop abuse and keep inside Google's free limit.
declare(strict_types=1);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

const ALLOWED_HOSTS = ['tools.zapplink.in'];
const PER_IP_HOUR = 40;
const PER_IP_DAY = 200;
const ALL_DAY = 3000;          // about 93,000 a month, under Google's 100,000 free calls
const CACHE_SECONDS = 1800;

function out(int $code, array $body): void { http_response_code($code); echo json_encode($body); exit; }

// Only the PAN Watch page on this site may call this.
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$ref = $_SERVER['HTTP_REFERER'] ?? '';
$from = $origin !== '' ? $origin : $ref;
$fromHost = strtolower((string)parse_url($from, PHP_URL_HOST));
if (!in_array($fromHost, ALLOWED_HOSTS, true)) out(403, ['ok' => false, 'reason' => 'forbidden']);
if ($origin !== '') { header('Access-Control-Allow-Origin: ' . $origin); header('Vary: Origin'); }
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') out(405, ['ok' => false, 'reason' => 'method']);

// Private folder: the domain folder that holds public_html.
$dir = __DIR__;
$pos = strpos($dir, '/public_html');
if ($pos === false) out(200, ['ok' => false, 'reason' => 'not_configured']);
$priv = substr($dir, 0, $pos) . '/panwatch-private';
if (!is_dir($priv)) @mkdir($priv, 0700, true);
$keyFile = $priv . '/webrisk-key.txt';
$key = is_readable($keyFile) ? trim((string)file_get_contents($keyFile)) : '';
if (!preg_match('/^[A-Za-z0-9_\-]{20,80}$/', $key)) out(200, ['ok' => false, 'reason' => 'not_configured']);

$in = json_decode((string)file_get_contents('php://input', false, null, 0, 4096), true);
if (!is_array($in)) out(400, ['ok' => false, 'reason' => 'bad_request']);
// Google state: while Google refuses the key (billing or setup not finished), say "not_configured"
// and try Google again at most every 10 minutes, so the app switches on by itself once it works.
$now = time();
$gsFile = $priv . '/gstate.json';
$gs = json_decode((string)@file_get_contents($gsFile), true);
if (!is_array($gs)) $gs = [];
$gBad = !empty($gs['bad']);
if (!empty($in['ping'])) out(200, $gBad ? ['ok' => false, 'reason' => 'not_configured'] : ['ok' => true, 'ready' => true]);

$url = trim((string)($in['url'] ?? ''));
if ($url === '' || strlen($url) > 2048) out(400, ['ok' => false, 'reason' => 'bad_url']);
if (!preg_match('~^[a-z][a-z0-9+.\-]*://~i', $url)) $url = 'http://' . $url;
$scheme = strtolower((string)parse_url($url, PHP_URL_SCHEME));
$host = (string)parse_url($url, PHP_URL_HOST);
if (!in_array($scheme, ['http', 'https'], true) || $host === '' || strpos($host, '.') === false) out(400, ['ok' => false, 'reason' => 'bad_url']);

if ($gBad && ($gs['retry'] ?? 0) > $now) out(200, ['ok' => false, 'reason' => 'not_configured']);

// Counts, kept in one small file with a lock.
$ipHash = substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|' . $key), 0, 16);
$fh = @fopen($priv . '/counts.json', 'c+');
if (!$fh) out(503, ['ok' => false, 'reason' => 'unavailable']);
flock($fh, LOCK_EX);
$c = json_decode((string)stream_get_contents($fh), true);
if (!is_array($c) || ($c['day'] ?? '') !== gmdate('Y-m-d', $now)) $c = ['day' => gmdate('Y-m-d', $now), 'all' => 0, 'ip' => [], 'cache' => []];
$hour = gmdate('H', $now);
$ip = $c['ip'][$ipHash] ?? ['d' => 0, 'h' => $hour, 'hc' => 0];
if ($ip['h'] !== $hour) { $ip['h'] = $hour; $ip['hc'] = 0; }
foreach ($c['cache'] as $k => $v) if (($v['t'] ?? 0) < $now) unset($c['cache'][$k]);
$uHash = hash('sha256', strtolower($url));
$cached = $c['cache'][$uHash] ?? null;
$save = function () use ($fh, &$c) { ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($c)); fflush($fh); flock($fh, LOCK_UN); fclose($fh); };
if ($cached) { $save(); out(200, ['ok' => true, 'listed' => $cached['l'], 'types' => $cached['y'], 'cached' => true]); }
if ($ip['hc'] >= PER_IP_HOUR || $ip['d'] >= PER_IP_DAY) { $save(); out(429, ['ok' => false, 'reason' => 'limit']); }
if ($c['all'] >= ALL_DAY) { $save(); out(429, ['ok' => false, 'reason' => 'daily_limit']); }
$ip['hc']++; $ip['d']++; $c['ip'][$ipHash] = $ip; $c['all']++;
$save();

$q = 'threatTypes=MALWARE&threatTypes=SOCIAL_ENGINEERING&threatTypes=UNWANTED_SOFTWARE&uri=' . rawurlencode($url) . '&key=' . rawurlencode($key);
$ch = curl_init('https://webrisk.googleapis.com/v1/uris:search?' . $q);
curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_FOLLOWLOCATION => false]);
$res = curl_exec($ch);
$code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
$cfg = in_array($code, [401, 403], true) || ($code === 400 && is_string($res) && strpos($res, 'API_KEY') !== false);
if ($cfg) { @file_put_contents($gsFile, json_encode(['bad' => true, 'retry' => $now + 600, 'code' => $code]), LOCK_EX); out(200, ['ok' => false, 'reason' => 'not_configured']); }
if ($code === 200 && $gBad) @file_put_contents($gsFile, json_encode(['bad' => false, 'since' => $now]), LOCK_EX);
if ($res === false || $code !== 200) {
  // Pass back only Google's error codes (never the message text, which can name the project).
  $e = json_decode((string)$res, true); $why = '';
  if (is_array($e) && isset($e['error'])) {
    $why = (string)($e['error']['status'] ?? '');
    foreach ((array)($e['error']['details'] ?? []) as $d) if (is_array($d) && !empty($d['reason'])) { $why .= ' ' . preg_replace('/[^A-Z_]/', '', (string)$d['reason']); break; }
  }
  out(502, ['ok' => false, 'reason' => 'google_error', 'status' => $code, 'why' => trim(preg_replace('/[^A-Z_ ]/', '', $why))]);
}
$j = json_decode((string)$res, true);
$types = (is_array($j) && isset($j['threat']['threatTypes']) && is_array($j['threat']['threatTypes'])) ? array_values(array_intersect($j['threat']['threatTypes'], ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE'])) : [];
$listed = count($types) > 0;

$fh = @fopen($priv . '/counts.json', 'c+');
if ($fh) {
  flock($fh, LOCK_EX);
  $c = json_decode((string)stream_get_contents($fh), true);
  if (is_array($c)) {
    $exp = $now + CACHE_SECONDS;
    if ($listed && !empty($j['threat']['expireTime'])) { $t = strtotime((string)$j['threat']['expireTime']); if ($t && $t > $now) $exp = min($exp, $t); }
    if (count($c['cache'] ?? []) < 5000) $c['cache'][$uHash] = ['l' => $listed, 'y' => $types, 't' => $exp];
    ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($c)); fflush($fh);
  }
  flock($fh, LOCK_UN); fclose($fh);
}
out(200, ['ok' => true, 'listed' => $listed, 'types' => $types]);
