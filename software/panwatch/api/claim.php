<?php
// PAN Watch: after paying, the app asks for its license. The server checks with Cashfree that the order is paid.
require __DIR__ . '/_lib.php';
pw_origin();
$in = pw_json_in();
$id = (string)($in['order_id'] ?? ''); if (!pw_order_id_ok($id)) pw_out(400, ['ok' => false, 'reason' => 'bad_order']);
pw_limit('claim', 30, 80);
$rec = pw_issue($id);
if (!$rec) pw_out(200, ['ok' => false, 'reason' => 'not_paid']);
$rec = pw_deliver($rec);
pw_out(200, ['ok' => true, 'code' => $rec['code'], 'plan' => $rec['plan'], 'until' => $rec['until'], 'mailed' => !empty($rec['mailed']), 'wa' => !empty($rec['wa'])]);
