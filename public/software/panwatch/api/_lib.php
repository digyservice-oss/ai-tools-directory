<?php
// PAN Watch sales helpers, shared by the api/*.php files. Not meant to be opened on its own.
// Every key, secret and customer record lives in the private folder next to public_html:
//   <home>/domains/zapplink.in/panwatch-private/
// Config files there (all optional; a feature stays off until its file exists):
//   cashfree.json  {"client_id":"...","client_secret":"...","mode":"production","enabled":true}   (mode "sandbox" for test keys)
//   mail.json      {"from":"sales@zapplink.in","from_name":"PAN Watch","owner":"owner@example.com","enabled":true}
//   whatsapp.json  {"token":"...","phone_id":"...","app_secret":"...","verify_token":"...","enabled":true,
//                   "templates":{"trial_d3":"pw_trial_day3","trial_d6":"pw_trial_day6","renew":"pw_renew","license":"pw_license"},"lang":"en"}
declare(strict_types=1);
if (isset($_SERVER['SCRIPT_FILENAME']) && realpath((string)$_SERVER['SCRIPT_FILENAME']) === __FILE__) { http_response_code(404); exit; }
date_default_timezone_set('Asia/Kolkata');

const PW_HOSTS = ['tools.zapplink.in'];
const PW_URL = 'https://tools.zapplink.in/software/panwatch/';
const PW_PLANS = [
  'yearly' => ['amount' => 499, 'label' => 'PAN Watch Basic yearly license', 'short' => 'Basic', 'days' => 365],
  'family' => ['amount' => 999, 'label' => 'PAN Watch Family yearly license (up to 4 people)', 'short' => 'Family', 'days' => 365],
];
const PW_FOOT = "\n\nPAN Watch assistant (automated message from Digy Service, seller of PAN Watch).";

function pw_out(int $code, array $body): void { http_response_code($code); header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store'); echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); exit; }

function pw_priv(): string {
  static $p = null; if ($p !== null) return $p;
  $d = __DIR__; $pos = strpos($d, '/public_html');
  if ($pos === false) return $p = '';
  $p = substr($d, 0, $pos) . '/panwatch-private';
  if (!is_dir($p)) @mkdir($p, 0700, true);
  return $p;
}

// Browser calls must come from the app's own site.
function pw_origin(): void {
  $o = $_SERVER['HTTP_ORIGIN'] ?? ''; $from = $o !== '' ? $o : ($_SERVER['HTTP_REFERER'] ?? '');
  if (!in_array(strtolower((string)parse_url($from, PHP_URL_HOST)), PW_HOSTS, true)) pw_out(403, ['ok' => false, 'reason' => 'forbidden']);
  if ($o !== '') { header('Access-Control-Allow-Origin: ' . $o); header('Vary: Origin'); }
  if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') pw_out(405, ['ok' => false, 'reason' => 'method']);
}
function pw_json_in(int $max = 4096): array { $j = json_decode((string)file_get_contents('php://input', false, null, 0, $max), true); if (!is_array($j)) pw_out(400, ['ok' => false, 'reason' => 'bad_request']); return $j; }

// Small JSON stores with a file lock.
function pw_read(string $name, $def = []) { $f = pw_priv() . '/' . $name; if (!is_readable($f)) return $def; $raw = (string)file_get_contents($f);
  // Files typed in a phone or web editor can start with an invisible BOM or carry no-break spaces; JSON can't read either.
  if (substr($raw, 0, 3) === "\xEF\xBB\xBF") $raw = substr($raw, 3); $raw = str_replace(["\xC2\xA0", "\xE2\x80\x8B"], [' ', ''], $raw);
  $j = json_decode($raw, true); return is_array($j) ? $j : $def; }
function pw_update(string $name, callable $fn) {
  $priv = pw_priv(); if ($priv === '') return null;
  $fh = @fopen($priv . '/' . $name, 'c+'); if (!$fh) return null;
  flock($fh, LOCK_EX);
  $d = json_decode((string)stream_get_contents($fh), true); if (!is_array($d)) $d = [];
  $ret = $fn($d);
  ftruncate($fh, 0); rewind($fh); fwrite($fh, json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)); fflush($fh); flock($fh, LOCK_UN); fclose($fh);
  @chmod($priv . '/' . $name, 0600);
  return $ret;
}
function pw_cfg(string $name): array { $c = pw_read($name, []); return (!empty($c) && ($c['enabled'] ?? true) !== false) ? $c : []; }

function pw_iphash(): string { return substr(hash('sha256', ($_SERVER['REMOTE_ADDR'] ?? '') . '|' . date('Y-m-d') . '|pw'), 0, 16); }
function pw_limit(string $bucket, int $perHour, int $perDay): void {
  $deny = pw_update('rl-' . $bucket . '.json', function (array &$c) use ($perHour, $perDay) {
    $day = date('Y-m-d'); $h = date('H');
    if (($c['day'] ?? '') !== $day) $c = ['day' => $day, 'ip' => []];
    $k = pw_iphash(); $ip = $c['ip'][$k] ?? ['d' => 0, 'h' => $h, 'hc' => 0];
    if ($ip['h'] !== $h) { $ip['h'] = $h; $ip['hc'] = 0; }
    if ($ip['hc'] >= $perHour || $ip['d'] >= $perDay) return true;
    $ip['hc']++; $ip['d']++; $c['ip'][$k] = $ip; return false;
  });
  if ($deny) pw_out(429, ['ok' => false, 'reason' => 'limit']);
}

function pw_clean(string $s, int $n): string { $s = trim(preg_replace('/[\x00-\x1F\x7F<>"`]/u', ' ', $s) ?? ''); return mb_substr(preg_replace('/\s+/u', ' ', $s) ?? '', 0, $n); }
function pw_mobile(string $s): string { $d = preg_replace('/\D/', '', $s) ?? ''; if (strlen($d) === 12 && substr($d, 0, 2) === '91') $d = substr($d, 2); if (strlen($d) === 11 && $d[0] === '0') $d = substr($d, 1); return preg_match('/^[6-9]\d{9}$/', $d) ? $d : ''; }
function pw_email(string $s): string { $s = strtolower(trim($s)); return (strlen($s) <= 254 && filter_var($s, FILTER_VALIDATE_EMAIL)) ? $s : ''; }
function pw_src(string $s): string { $s = strtolower(trim($s)); return preg_match('/^[a-z0-9_\-]{1,24}$/', $s) ? $s : 'direct'; }
function pw_b64u(string $b): string { return rtrim(strtr(base64_encode($b), '+/', '-_'), '='); }

// Anonymous daily counters for the dashboard (no personal data).
function pw_stat(string $ev, string $src = 'direct', int $n = 1, int $amount = 0): void {
  pw_update('stats.json', function (array &$s) use ($ev, $src, $n, $amount) {
    $d = date('Y-m-d');
    $s[$d][$ev]['_'] = ($s[$d][$ev]['_'] ?? 0) + $n;
    $s[$d][$ev][$src] = ($s[$d][$ev][$src] ?? 0) + $n;
    if ($amount) $s[$d]['revenue'][$src] = ($s[$d]['revenue'][$src] ?? 0) + $amount;
    ksort($s); while (count($s) > 400) array_shift($s);
  });
}

// ---------- License codes signed on the server ----------
// The server has its own P-256 key (license-server-key.pem, made here on first use). The app trusts its public key.
function pw_server_key() {
  $priv = pw_priv(); if ($priv === '') return null;
  $f = $priv . '/license-server-key.pem';
  if (!is_readable($f)) {
    $k = openssl_pkey_new(['private_key_type' => OPENSSL_KEYTYPE_EC, 'curve_name' => 'prime256v1']);
    if (!$k) return null;
    openssl_pkey_export($k, $pem); file_put_contents($f, $pem); @chmod($f, 0600);
    $det = openssl_pkey_get_details($k);
    file_put_contents($priv . '/license-server-pub.json', json_encode(['x' => pw_b64u(str_pad($det['ec']['x'], 32, "\0", STR_PAD_LEFT)), 'y' => pw_b64u(str_pad($det['ec']['y'], 32, "\0", STR_PAD_LEFT))]));
  }
  return openssl_pkey_get_private((string)file_get_contents($f));
}
function pw_der2raw(string $der): string {
  $o = 2; if (ord($der[1]) & 0x80) $o += ord($der[1]) & 0x7f;
  $out = '';
  for ($i = 0; $i < 2; $i++) { $len = ord($der[$o + 1]); $v = substr($der, $o + 2, $len); $o += 2 + $len; $v = ltrim($v, "\0"); $out .= str_pad($v, 32, "\0", STR_PAD_LEFT); }
  return $out;
}
function pw_license(string $name, string $mobile, string $plan, string $until): string {
  $k = pw_server_key(); if (!$k) return '';
  $json = json_encode(['a' => 'panwatch', 'n' => $name, 'm' => $mobile, 'p' => $plan, 'u' => $until, 's' => 'web'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  if (!openssl_sign($json, $sig, $k, OPENSSL_ALGO_SHA256)) return '';
  return pw_b64u($json) . '.' . pw_b64u(pw_der2raw($sig));
}

// ---------- Cashfree Payment Gateway ----------
function pw_cf(string $method, string $path, ?array $body = null): array {
  $c = pw_cfg('cashfree.json'); if (empty($c['client_id']) || empty($c['client_secret'])) return ['_code' => 0];
  $base = (($c['mode'] ?? 'production') === 'sandbox') ? 'https://sandbox.cashfree.com/pg' : 'https://api.cashfree.com/pg';
  $ch = curl_init($base . $path);
  $opt = [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_CUSTOMREQUEST => $method,
    CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Accept: application/json', 'x-api-version: 2025-01-01', 'x-client-id: ' . $c['client_id'], 'x-client-secret: ' . $c['client_secret']]];
  if ($body !== null) $opt[CURLOPT_POSTFIELDS] = json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  curl_setopt_array($ch, $opt); $res = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
  $j = json_decode((string)$res, true); $j = is_array($j) ? $j : []; $j['_code'] = $code; return $j;
}
function pw_cf_mode(): string { $c = pw_cfg('cashfree.json'); return (($c['mode'] ?? 'production') === 'sandbox') ? 'sandbox' : 'production'; }
// Says what is wrong with a config file, without showing any value: ok, missing, unreadable, bom, bad_json, fields, disabled.
function pw_cfg_diag(string $name, array $need): string {
  $f = pw_priv() . '/' . $name; if (!file_exists($f)) return 'missing'; if (!is_readable($f)) return 'unreadable';
  $raw = (string)file_get_contents($f); $bom = substr($raw, 0, 3) === "\xEF\xBB\xBF";
  $j = pw_read($name, null); if (!is_array($j)) return 'bad_json';
  foreach ($need as $k) if (!isset($j[$k]) || !is_string($j[$k]) || trim($j[$k]) === '' || trim($j[$k]) !== $j[$k]) return 'fields';
  return (($j['enabled'] ?? true) === false) ? 'disabled' : ($bom ? 'ok_bom' : 'ok');
}
// Checks that the Cashfree keys are accepted, without making an order or a payment: asks for an order id that
// can't exist. 404 = keys work, 401/403 = keys refused. Only the result is kept (cf-check.json), never the keys.
function pw_cf_keycheck(bool $force = false): string {
  $c = pw_cfg('cashfree.json'); if (empty($c['client_id']) || empty($c['client_secret'])) return 'missing';
  $sig = substr(hash('sha256', $c['client_id'] . '|' . ($c['mode'] ?? '')), 0, 12);
  $old = pw_read('cf-check.json', []);
  if (!$force && ($old['sig'] ?? '') === $sig && time() - (int)($old['at'] ?? 0) < 21600) return (string)($old['res'] ?? 'unknown');
  $r = pw_cf('GET', '/orders/pw-00000000-0000000000'); $code = (int)($r['_code'] ?? 0);
  $res = $code === 404 ? 'ok' : (($code === 401 || $code === 403) ? 'bad' : 'unknown');
  pw_update('cf-check.json', function (array &$d) use ($sig, $res, $code) { $d = ['sig' => $sig, 'at' => time(), 'res' => $res, 'http' => $code, 'checked' => date('c')]; });
  return $res;
}
function pw_order_id_ok(string $id): bool { return (bool)preg_match('/^pw-\d{8}-[a-f0-9]{10}$/', $id); }

// Make (once) the license for a paid order. Returns the sale record, or null if the order isn't paid.
function pw_issue(string $orderId): ?array {
  if (!pw_order_id_ok($orderId)) return null;
  $have = pw_read('sales.json', [])[$orderId] ?? null;
  if ($have && !empty($have['code'])) return $have;
  $o = pw_cf('GET', '/orders/' . rawurlencode($orderId));
  $tags = is_array($o['order_tags'] ?? null) ? $o['order_tags'] : [];
  if (($o['_code'] ?? 0) !== 200 || ($tags['app'] ?? '') !== 'panwatch') return null;
  $plan = (string)($tags['plan'] ?? ''); if (!isset(PW_PLANS[$plan])) return null;
  if (($o['order_status'] ?? '') !== 'PAID' || (float)($o['order_amount'] ?? 0) < PW_PLANS[$plan]['amount'] || ($o['order_currency'] ?? 'INR') !== 'INR') return null;
  $cd = is_array($o['customer_details'] ?? null) ? $o['customer_details'] : [];
  $name = pw_clean((string)($cd['customer_name'] ?? ($tags['name'] ?? '')), 60); $mobile = pw_mobile((string)($cd['customer_phone'] ?? ''));
  $email = pw_email((string)($cd['customer_email'] ?? ''));
  $until = date('Y-m-d', strtotime('+' . PW_PLANS[$plan]['days'] . ' days'));
  $code = pw_license($name, $mobile, $plan, $until); if ($code === '') return null;
  $pay = '';
  $pl = pw_cf('GET', '/orders/' . rawurlencode($orderId) . '/payments');
  foreach ($pl as $k => $p) if (is_int($k) && is_array($p) && ($p['payment_status'] ?? '') === 'SUCCESS') { $pay = (string)($p['cf_payment_id'] ?? ''); break; }
  $rec = pw_update('sales.json', function (array &$s) use ($orderId, $pay, $o, $plan, $name, $mobile, $email, $tags, $until, $code) {
    if (!empty($s[$orderId]['code'])) return $s[$orderId];
    $s[$orderId] = ['order' => $orderId, 'payment' => $pay, 'plan' => $plan, 'amount' => (int)round((float)$o['order_amount']), 'name' => $name, 'mobile' => $mobile,
      'email' => $email, 'src' => pw_src((string)($tags['src'] ?? '')), 'at' => date('c'), 'until' => $until, 'code' => $code, 'mailed' => false, 'wa' => false, 'renew_sent' => []];
    $s[$orderId]['_new'] = true; return $s[$orderId];
  });
  if ($rec && !empty($rec['_new'])) { pw_stat('paid', $rec['src'], 1, $rec['amount']); pw_stat('paid_' . $plan, $rec['src']); }
  if (is_array($rec)) unset($rec['_new']);
  return is_array($rec) ? $rec : null;
}
function pw_sale_set(string $orderId, array $kv): void { pw_update('sales.json', function (array &$s) use ($orderId, $kv) { if (isset($s[$orderId])) { foreach ($kv as $k => $v) $s[$orderId][$k] = $v; unset($s[$orderId]['_new']); } }); }

// ---------- Messages ----------
function pw_mail(string $to, string $subject, string $text): bool {
  $c = pw_cfg('mail.json'); $from = pw_email((string)($c['from'] ?? ''));
  if ($from === '' || pw_email($to) === '') return false;
  $name = pw_clean((string)($c['from_name'] ?? 'PAN Watch'), 40);
  $h = "From: " . $name . " <" . $from . ">\r\nReply-To: " . $from . "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: 8bit";
  return @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $text, $h, '-f' . $from);
}
function pw_wa(string $mobile, array $msg): bool {
  $c = pw_cfg('whatsapp.json'); if (empty($c['token']) || empty($c['phone_id'])) return false;
  $m = pw_mobile($mobile); if ($m === '') return false;
  if (pw_wa_optout($m)) return false;
  $body = array_merge(['messaging_product' => 'whatsapp', 'to' => '91' . $m], $msg);
  $ch = curl_init('https://graph.facebook.com/v21.0/' . rawurlencode((string)$c['phone_id']) . '/messages');
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_POST => true, CURLOPT_POSTFIELDS => json_encode($body, JSON_UNESCAPED_UNICODE),
    CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $c['token']]]);
  curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
  return $code === 200;
}
function pw_wa_text(string $mobile, string $text): bool { return pw_wa($mobile, ['type' => 'text', 'text' => ['preview_url' => true, 'body' => $text]]); }
// Template messages (needed outside WhatsApp's 24-hour reply window). Template names come from whatsapp.json.
function pw_wa_tpl(string $mobile, string $which, array $params): bool {
  $c = pw_cfg('whatsapp.json'); $name = (string)($c['templates'][$which] ?? ''); if ($name === '') return false;
  $p = array_map(fn($v) => ['type' => 'text', 'text' => mb_substr((string)$v, 0, 200)], $params);
  return pw_wa($mobile, ['type' => 'template', 'template' => ['name' => $name, 'language' => ['code' => (string)($c['lang'] ?? 'en')], 'components' => $p ? [['type' => 'body', 'parameters' => $p]] : []]]);
}
function pw_wa_optout(string $m): bool { $o = pw_read('optout.json', []); return !empty($o[$m]); }
function pw_owner_note(string $subject, string $text): void { $c = pw_cfg('mail.json'); if (!empty($c['owner'])) pw_mail((string)$c['owner'], $subject, $text); pw_update('handoff.json', function (array &$h) use ($subject, $text) { $h[] = ['at' => date('c'), 'subject' => $subject, 'text' => mb_substr($text, 0, 600), 'done' => false]; if (count($h) > 300) array_shift($h); }); }

// Send the license to the buyer once, by email and WhatsApp where set up.
function pw_deliver(array $rec): array {
  $plan = PW_PLANS[$rec['plan']] ?? PW_PLANS['yearly'];
  $text = "Thank you for buying PAN Watch.\n\nPlan: " . $plan['label'] . "\nValid until: " . date('j M Y', strtotime($rec['until'])) . "\nOrder ID: " . $rec['order'] . "\n\nYour license code:\n" . $rec['code'] .
    "\n\nTo activate: open " . PW_URL . "#license , paste the code under Activate your license and tap Activate." . ($rec['plan'] === 'family' ? "\nFamily members can enter the same code on their own phones." : '') .
    "\n\nLost the code later? Use Restore on the same page with your mobile number and order ID." . PW_FOOT;
  $set = [];
  if (empty($rec['mailed']) && !empty($rec['email']) && pw_mail($rec['email'], 'Your PAN Watch license code', $text)) $set['mailed'] = true;
  if (empty($rec['wa']) && !empty($rec['mobile']) && pw_wa_tpl($rec['mobile'], 'license', [$rec['name'] ?: 'there', $plan['short'], date('j M Y', strtotime($rec['until'])), $rec['code']])) $set['wa'] = true;
  if ($set) pw_sale_set($rec['order'], $set);
  return array_merge($rec, $set);
}
