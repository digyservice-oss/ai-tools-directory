<?php
// PAN Watch: tells the app which sales features are switched on. Makes the server license key on first use.
require __DIR__ . '/_lib.php';
pw_origin();
pw_server_key();
$cf = pw_cfg('cashfree.json'); $mail = pw_cfg('mail.json'); $wa = pw_cfg('whatsapp.json');
pw_out(200, ['ok' => true, 'pay' => !empty($cf['client_id']) && !empty($cf['client_secret']), 'mode' => pw_cf_mode(),
  'remind' => !empty($mail['from']) || (!empty($wa['token']) && !empty($wa['templates']['trial_d3'])), 'wa' => !empty($wa['token']),
  'prices' => ['yearly' => PW_PLANS['yearly']['amount'], 'family' => PW_PLANS['family']['amount']]]);
