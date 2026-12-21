<?php
// PAN Watch: anonymous counts for the sales dashboard (how many open the app, start a trial, look at plans).
// Only the event name and the campaign tag (like "li" or "wa") are counted. Nothing about the person is kept.
require __DIR__ . '/_lib.php';
pw_origin();
$in = pw_json_in(512);
$ev = (string)($in['ev'] ?? '');
if (!in_array($ev, ['visit', 'trial_start', 'license_view', 'install'], true)) pw_out(400, ['ok' => false]);
pw_limit('event', 30, 60);
pw_stat($ev, pw_src((string)($in['src'] ?? '')));
pw_out(200, ['ok' => true]);
