<?php
// PAN Watch daily jobs. Runs only from the server's scheduler (cron), never from a browser:
//   php cron.php morning   -> trial reminders (day 3, day 6), renewal reminders, resend undelivered codes, summary
//   php cron.php report    -> summary only (for the evening report)
// Output is one line per job, for the cron log.
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/_lib.php';
$mode = $argv[1] ?? 'report';
$today = date('Y-m-d'); $log = [];
$P = PW_PLANS;
$paidMobiles = []; foreach (pw_read('sales.json', []) as $s) if (!empty($s['mobile'])) $paidMobiles[$s['mobile']] = true;

if ($mode === 'morning') {
  // 1. Trial reminders the user asked for.
  $sentN = 0;
  pw_update('leads.json', function (array &$l) use ($today, $paidMobiles, $P, &$sentN) {
    foreach ($l as &$r) {
      if (!empty($r['stop'])) continue;
      if (!empty($r['mobile']) && isset($paidMobiles[$r['mobile']])) { $r['paid'] = true; continue; }
      $day = (int)floor((strtotime($today) - strtotime($r['trial_start'])) / 86400);
      $which = ($day >= 6 && $day <= 8 && empty($r['sent']['d6'])) ? 'd6' : (($day >= 3 && $day <= 5 && empty($r['sent']['d3'])) ? 'd3' : '');
      if ($which === '') continue;
      $end = date('j M', strtotime($r['trial_start'] . ' +7 days'));
      $nm = $r['name'] !== '' ? $r['name'] : 'there';
      $stop = PW_URL . 'api/remind.php?stop=' . $r['token'];
      $buy = PW_URL . '?src=remind#buy';
      if ($which === 'd3') {
        $sub = 'Day 3 of your PAN Watch trial: 3 checks to try today';
        $txt = "Hi $nm,\n\nYou asked us to remind you about your PAN Watch free trial. It runs until $end.\n\nThree checks worth trying today:\n1. Paste a link from an SMS into Scan before you open it.\n2. Check a loan app before you install it (Apps tab).\n3. Check an unknown caller's number (Calls tab).\n\nOpen PAN Watch: " . PW_URL . "?src=remind\n\nAfter the trial: Basic Rs " . $P['yearly']['amount'] . " a year, or Family Rs " . $P['family']['amount'] . " a year for up to 4 people.\n\nNo more reminders: $stop" . PW_FOOT;
        $tp = [$nm, $end, PW_URL . '?src=remind'];
      } else {
        $sub = 'Your PAN Watch trial ends on ' . $end;
        $txt = "Hi $nm,\n\nYour PAN Watch free trial ends on $end. After that, the link, message, loan app, caller and credit checks pause until you get a license. Reporting fraud and the 1930 helpline stay free.\n\nKeep your checks on:\n- Basic, Rs " . $P['yearly']['amount'] . " a year: $buy\n- Family, Rs " . $P['family']['amount'] . " a year, up to 4 people: " . PW_URL . "?src=remind#buy-family\n\nThe code appears on screen right after you pay.\n\nThis is the last reminder. Stop reminders: $stop" . PW_FOOT;
        $tp = [$nm, $end, $buy];
      }
      $ok = false;
      if (!empty($r['em']) && pw_mail($r['email'], $sub, $txt)) { $ok = true; $r['sent'][$which . '_em'] = date('c'); }
      if (!empty($r['wa']) && pw_wa_tpl($r['mobile'], 'trial_' . $which, $tp)) { $ok = true; $r['sent'][$which . '_wa'] = date('c'); }
      if ($ok) { $r['sent'][$which] = date('c'); if ($which === 'd6') $r['sent']['d3'] = $r['sent']['d3'] ?? 'skipped'; $sentN++; }
    }
  });
  if ($sentN) pw_stat('reminder_sent', 'remind', $sentN);
  $log[] = "trial reminders sent: $sentN";

  // 2. Renewal reminders to buyers, 15 and 3 days before the license ends.
  $renN = 0;
  foreach (pw_read('sales.json', []) as $id => $s) {
    if (($s['plan'] ?? '') === 'lifetime') continue;
    $left = (int)round((strtotime($s['until']) - strtotime($today)) / 86400);
    foreach ([15, 3] as $d) {
      if ($left !== $d || in_array($d, (array)($s['renew_sent'] ?? []), true)) continue;
      $plan = $P[$s['plan']] ?? $P['yearly']; $nm = $s['name'] ?: 'there'; $link = PW_URL . '?src=renew#' . ($s['plan'] === 'family' ? 'buy-family' : 'buy');
      $txt = "Hi $nm,\n\nYour " . $plan['label'] . " ends on " . date('j M Y', strtotime($s['until'])) . ". Renew for another year (Rs " . $plan['amount'] . ") to keep your checks on:\n$link\n\nOrder ID of your last purchase: $id" . PW_FOOT;
      $ok = (!empty($s['email']) && pw_mail($s['email'], 'Your PAN Watch license ends in ' . $d . ' days', $txt)) | pw_wa_tpl($s['mobile'] ?? '', 'renew', [$nm, date('j M Y', strtotime($s['until'])), $link]);
      if ($ok) { $rs = (array)($s['renew_sent'] ?? []); $rs[] = $d; pw_sale_set($id, ['renew_sent' => $rs]); $renN++; }
    }
  }
  $log[] = "renewal reminders sent: $renN";

  // 3. Codes paid for in the last 3 days that no email/WhatsApp reached yet (if a channel was set up since).
  $re = 0;
  foreach (pw_read('sales.json', []) as $s) if (strtotime($s['at']) > strtotime('-3 days') && empty($s['mailed']) && empty($s['wa'])) { $x = pw_deliver($s); if (!empty($x['mailed']) || !empty($x['wa'])) $re++; }
  $log[] = "codes resent: $re";
}

// Summary for the dashboard and the daily report. No customer contact details except open hand-offs.
$st = pw_read('stats.json', []); $sales = pw_read('sales.json', []); $leads = pw_read('leads.json', []); $wa = pw_read('wa-contacts.json', []);
$sum = function (int $days) use ($st, $today) {
  $o = []; for ($i = 0; $i < $days; $i++) { $d = date('Y-m-d', strtotime("$today -$i days")); foreach (($st[$d] ?? []) as $ev => $by) foreach ($by as $src => $n) { if ($src === '_') $o[$ev]['total'] = ($o[$ev]['total'] ?? 0) + $n; else $o[$ev]['by_src'][$src] = ($o[$ev]['by_src'][$src] ?? 0) + $n; } }
  return $o;
};
$rev30 = 0; $active = 0; $due30 = 0; $byPlan = [];
foreach ($sales as $s) {
  if (strtotime($s['at']) >= strtotime('-30 days')) $rev30 += (int)$s['amount'];
  if ($s['until'] >= $today) $active++;
  if ($s['until'] >= $today && $s['until'] <= date('Y-m-d', strtotime('+30 days'))) $due30++;
  $byPlan[$s['plan']] = ($byPlan[$s['plan']] ?? 0) + 1;
}
$hand = []; foreach ($wa as $num => $w) if (!empty($w['handoff'])) $hand[] = ['number' => '+91' . $num, 'name' => $w['name'] ?? '', 'last' => $w['last'] ?? '', 'at' => $w['last_at'] ?? ''];
$out = ['generated' => date('c'), 'today' => $sum(1), 'last7' => $sum(7), 'last30' => $sum(30),
  'totals' => ['sales' => count($sales), 'by_plan' => $byPlan, 'revenue_30d' => $rev30, 'active_licenses' => $active, 'renewals_due_30d' => $due30,
    'reminder_list' => count(array_filter($leads, fn($r) => empty($r['stop']))), 'whatsapp_contacts' => count($wa)],
  'open_handoffs' => $hand,
  'setup' => ['cashfree_file' => pw_cfg_diag('cashfree.json', ['client_id', 'client_secret']), 'cashfree' => pw_cf_keycheck(true), 'mail' => !empty(pw_cfg('mail.json')['from']), 'whatsapp' => !empty(pw_cfg('whatsapp.json')['token'])]];
file_put_contents(pw_priv() . '/summary.json', json_encode($out, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
$log[] = 'summary written';
echo date('c') . ' ' . $mode . ': ' . implode('; ', $log) . "\n";
