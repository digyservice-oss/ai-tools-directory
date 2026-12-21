<?php
// PAN Watch: gives a buyer their license code again (new phone, cleared browser), from mobile number + order ID.
require __DIR__ . '/_lib.php';
pw_origin();
$in = pw_json_in();
pw_limit('restore', 5, 15);
$m = pw_mobile((string)($in['mobile'] ?? '')); $ref = trim((string)($in['ref'] ?? ''));
if ($m === '' || $ref === '') pw_out(400, ['ok' => false, 'reason' => 'bad_request']);
foreach (pw_read('sales.json', []) as $r) {
  if (($r['mobile'] ?? '') === $m && (hash_equals((string)$r['order'], $ref) || ($r['payment'] !== '' && hash_equals((string)$r['payment'], $ref))))
    pw_out(200, ['ok' => true, 'code' => $r['code'], 'plan' => $r['plan'], 'until' => $r['until']]);
}
// A paid order the server hasn't seen yet (hook missed): check it now.
if (pw_order_id_ok($ref)) { $r = pw_issue($ref); if ($r && $r['mobile'] === $m) pw_out(200, ['ok' => true, 'code' => $r['code'], 'plan' => $r['plan'], 'until' => $r['until']]); }
pw_out(200, ['ok' => false, 'reason' => 'not_found']);
