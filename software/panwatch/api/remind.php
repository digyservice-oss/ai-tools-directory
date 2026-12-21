<?php
// PAN Watch: trial reminders the user asked for (up to 2: on day 3 and day 6 of the free trial).
// POST from the app saves the request. GET ?stop=<token> stops all reminders for that person.
require __DIR__ . '/_lib.php';
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET' && isset($_GET['stop'])) {
  $t = (string)$_GET['stop']; $ok = false;
  if (preg_match('/^[a-f0-9]{24}$/', $t)) $ok = (bool)pw_update('leads.json', function (array &$l) use ($t) { foreach ($l as &$r) if (($r['token'] ?? '') === $t) { $r['stop'] = true; $r['stop_at'] = date('c'); return true; } return false; });
  header('Content-Type: text/html; charset=utf-8');
  echo '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>PAN Watch</title><body style="font-family:sans-serif;padding:24px;max-width:520px">',
    $ok ? '<h2>Reminders stopped</h2><p>PAN Watch will not send you any more trial reminders.</p>' : '<h2>Link not found</h2><p>This stop link is not valid. Reply STOP on WhatsApp, or write to digyservice@outlook.com.</p>',
    '<p><a href="' . PW_URL . '">Open PAN Watch</a></p>';
  exit;
}
pw_origin();
$in = pw_json_in();
if (($in['consent'] ?? false) !== true) pw_out(400, ['ok' => false, 'reason' => 'consent']);
$m = pw_mobile((string)($in['mobile'] ?? '')); $e = pw_email((string)($in['email'] ?? ''));
$wa = !empty($in['wa']) && $m !== ''; $em = $e !== '';
if (!$wa && !$em) pw_out(400, ['ok' => false, 'reason' => 'contact']);
$start = (string)($in['trial_start'] ?? '');
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $start) || $start > date('Y-m-d') || $start < date('Y-m-d', strtotime('-7 days'))) $start = date('Y-m-d');
pw_limit('remind', 4, 8);
$name = pw_clean((string)($in['name'] ?? ''), 60); $src = pw_src((string)($in['src'] ?? ''));
$key = hash('sha256', ($m ?: '') . '|' . ($e ?: ''));
pw_update('leads.json', function (array &$l) use ($key, $name, $m, $e, $wa, $em, $start, $src) {
  $old = $l[$key] ?? [];
  $l[$key] = ['name' => $name, 'mobile' => $m, 'email' => $e, 'wa' => $wa, 'em' => $em, 'trial_start' => $old['trial_start'] ?? $start, 'src' => $src,
    'consent_at' => date('c'), 'consent' => 'Remind me before my PAN Watch trial ends (up to 2 messages). Reply STOP or use the stop link to stop.',
    'sent' => $old['sent'] ?? [], 'stop' => false, 'token' => $old['token'] ?? bin2hex(random_bytes(12)), 'paid' => $old['paid'] ?? false];
});
pw_stat('remind_optin', $src);
pw_out(200, ['ok' => true]);
