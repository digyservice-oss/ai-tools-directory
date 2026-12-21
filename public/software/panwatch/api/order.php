<?php
// PAN Watch: starts a Cashfree order for a license. The buyer pays in Cashfree's own window.
require __DIR__ . '/_lib.php';
pw_origin();
$in = pw_json_in();
$cf = pw_cfg('cashfree.json'); if (empty($cf['client_id'])) pw_out(200, ['ok' => false, 'reason' => 'not_configured']);
$plan = (string)($in['plan'] ?? ''); if (!isset(PW_PLANS[$plan])) pw_out(400, ['ok' => false, 'reason' => 'bad_plan']);
$mobile = pw_mobile((string)($in['mobile'] ?? '')); if ($mobile === '') pw_out(400, ['ok' => false, 'reason' => 'bad_mobile']);
$email = pw_email((string)($in['email'] ?? '')); if (($in['email'] ?? '') !== '' && $email === '') pw_out(400, ['ok' => false, 'reason' => 'bad_email']);
$name = pw_clean((string)($in['name'] ?? ''), 60); $src = pw_src((string)($in['src'] ?? ''));
pw_limit('order', 8, 20);
$id = 'pw-' . date('Ymd') . '-' . bin2hex(random_bytes(5));
$cust = ['customer_id' => 'pw' . $mobile, 'customer_phone' => $mobile];
if ($name !== '') $cust['customer_name'] = mb_substr(preg_replace('/[^\p{L}\p{N} .\'-]/u', '', $name) ?? '', 0, 60) ?: 'PAN Watch user';
if ($email !== '') $cust['customer_email'] = $email;
$base = PW_URL . 'api/';
$o = pw_cf('POST', '/orders', ['order_id' => $id, 'order_amount' => PW_PLANS[$plan]['amount'], 'order_currency' => 'INR', 'customer_details' => $cust,
  'order_note' => PW_PLANS[$plan]['label'],
  'order_meta' => ['return_url' => PW_URL . '?paid=' . $id . '#license', 'notify_url' => $base . 'cf-hook.php'],
  'order_tags' => ['app' => 'panwatch', 'plan' => $plan, 'src' => $src]]);
if (($o['_code'] ?? 0) !== 200 || empty($o['payment_session_id'])) {
  if (in_array((int)($o['_code'] ?? 0), [401, 403], true)) pw_out(200, ['ok' => false, 'reason' => 'not_configured']);
  pw_out(502, ['ok' => false, 'reason' => 'gateway_error']);
}
pw_stat('pay_open', $src);
pw_out(200, ['ok' => true, 'order_id' => $id, 'session' => $o['payment_session_id'], 'mode' => pw_cf_mode(), 'amount' => PW_PLANS[$plan]['amount']]);
