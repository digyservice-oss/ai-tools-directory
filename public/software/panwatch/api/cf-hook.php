<?php
// PAN Watch: Cashfree calls this when a payment finishes (notify_url of each order).
// It makes the license and sends it to the buyer even if they closed the app before it came back.
require __DIR__ . '/_lib.php';
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') pw_out(405, ['ok' => false]);
$raw = (string)file_get_contents('php://input', false, null, 0, 200000);
$cf = pw_cfg('cashfree.json'); if (empty($cf['client_secret'])) pw_out(200, ['ok' => false, 'reason' => 'not_configured']);
$ts = (string)($_SERVER['HTTP_X_WEBHOOK_TIMESTAMP'] ?? ''); $sig = (string)($_SERVER['HTTP_X_WEBHOOK_SIGNATURE'] ?? '');
$want = base64_encode(hash_hmac('sha256', $ts . $raw, (string)$cf['client_secret'], true));
if ($ts === '' || $sig === '' || !hash_equals($want, $sig)) pw_out(401, ['ok' => false, 'reason' => 'signature']);
$j = json_decode($raw, true);
$id = (string)($j['data']['order']['order_id'] ?? '');
$type = (string)($j['type'] ?? '');
if (pw_order_id_ok($id)) {
  if (stripos($type, 'FAILED') !== false || stripos($type, 'DROPPED') !== false) { pw_stat('pay_failed', pw_src((string)($j['data']['order']['order_tags']['src'] ?? ''))); }
  else { $rec = pw_issue($id); if ($rec) pw_deliver($rec); }
}
pw_out(200, ['ok' => true]);
