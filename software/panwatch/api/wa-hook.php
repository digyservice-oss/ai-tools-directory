<?php
// PAN Watch: WhatsApp Cloud API webhook. Answers people who write to the PAN Watch WhatsApp number,
// with a short menu (plans, trial, install, lost code), STOP/START, and HUMAN to reach the team.
// Every answer says it is an automated message. Set up in whatsapp.json (see _lib.php).
require __DIR__ . '/_lib.php';
$c = pw_cfg('whatsapp.json');
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'GET') {
  if (($_GET['hub_mode'] ?? '') === 'subscribe' && !empty($c['verify_token']) && hash_equals((string)$c['verify_token'], (string)($_GET['hub_verify_token'] ?? ''))) { header('Content-Type: text/plain'); echo preg_replace('/\D/', '', (string)($_GET['hub_challenge'] ?? '')); exit; }
  pw_out(403, ['ok' => false]);
}
$raw = (string)file_get_contents('php://input', false, null, 0, 300000);
if (empty($c['token'])) pw_out(200, ['ok' => false, 'reason' => 'not_configured']);
if (!empty($c['app_secret'])) { $sig = (string)($_SERVER['HTTP_X_HUB_SIGNATURE_256'] ?? ''); if (!hash_equals('sha256=' . hash_hmac('sha256', $raw, (string)$c['app_secret']), $sig)) pw_out(401, ['ok' => false]); }
$j = json_decode($raw, true);
$P = PW_PLANS;
$menu = "Namaste! This is PAN Watch, the anti-fraud app for India.\n\nReply with a word:\nPLANS - prices and how to buy\nTRIAL - start the 7-day free trial\nINSTALL - put PAN Watch on your phone\nCODE - lost your license code\nHUMAN - talk to our team\nSTOP - no more messages";
foreach ((array)($j['entry'] ?? []) as $en) foreach ((array)($en['changes'] ?? []) as $ch) {
  $v = $ch['value'] ?? []; $names = [];
  foreach ((array)($v['contacts'] ?? []) as $ct) $names[(string)($ct['wa_id'] ?? '')] = pw_clean((string)($ct['profile']['name'] ?? ''), 60);
  foreach ((array)($v['messages'] ?? []) as $msg) {
    $from = (string)($msg['from'] ?? ''); $m = pw_mobile($from); if ($m === '') continue;
    $text = (string)($msg['text']['body'] ?? ($msg['button']['text'] ?? ($msg['interactive']['button_reply']['title'] ?? '')));
    $t = strtolower(trim($text));
    $isNew = pw_update('wa-contacts.json', function (array &$w) use ($m, $from, $names, $text) {
      $new = !isset($w[$m]);
      $w[$m] = array_merge($w[$m] ?? ['first_at' => date('c'), 'src' => 'whatsapp', 'handoff' => false], ['name' => $names[$from] ?? ($w[$m]['name'] ?? ''), 'last_at' => date('c'), 'last' => mb_substr($text, 0, 200)]);
      return $new;
    });
    if ($isNew) pw_stat('wa_new', 'whatsapp');
    pw_stat('wa_in', 'whatsapp');
    if (preg_match('/^(stop|unsubscribe|band|ruko|stop all)\b/', $t)) {
      if (!pw_wa_optout($m)) pw_wa_text($m, "Done. PAN Watch will not message you again. Reply START if you change your mind." . PW_FOOT);
      pw_update('optout.json', function (array &$o) use ($m) { $o[$m] = date('c'); });
      pw_update('leads.json', function (array &$l) use ($m) { foreach ($l as &$r) if (($r['mobile'] ?? '') === $m) $r['stop'] = true; });
      continue;
    }
    if (pw_wa_optout($m)) {
      if (preg_match('/^start\b/', $t)) { pw_update('optout.json', function (array &$o) use ($m) { unset($o[$m]); }); pw_wa_text($m, "Welcome back. " . $menu . PW_FOOT); }
      continue;
    }
    if (preg_match('/\b(human|agent|team|call me|baat|talk)\b/', $t)) {
      pw_update('wa-contacts.json', function (array &$w) use ($m) { $w[$m]['handoff'] = true; });
      pw_owner_note('PAN Watch: WhatsApp user wants the team', 'Number: +91' . $m . "\nName: " . ($names[$from] ?? '') . "\nLast message: " . mb_substr($text, 0, 300));
      $r = "Thanks. Someone from the PAN Watch team will reply here soon, usually within a working day.";
    } elseif (preg_match('/\b(plan|plans|price|prices|buy|kharid|kharidna|license|licence|rate|kitna|cost|paid|pay|family|basic|499|999)\b/', $t)) {
      $r = "PAN Watch plans (7 days free first):\n\n1. Basic - Rs " . $P['yearly']['amount'] . " a year: 1 person, all checks.\n   Buy: " . PW_URL . "?src=wa#buy\n2. Family - Rs " . $P['family']['amount'] . " a year: up to 4 family members, each on their own phone.\n   Buy: " . PW_URL . "?src=wa#buy-family\n\nPay by UPI, card or net banking. The license code comes on screen right after payment, and on email if you give one.";
    } elseif (preg_match('/\b(trial|free|try|start)\b/', $t)) {
      $r = "Start your 7-day free trial here, no payment needed:\n" . PW_URL . "?src=wa\n\nOpen it, accept the terms and set a PIN. You can check links, messages, loan apps and callers before you trust them.";
    } elseif (preg_match('/\b(install|download|app|apk|phone)\b/', $t)) {
      $r = "Install PAN Watch on your phone:\n" . PW_URL . "install.html?src=wa\n\nOpen the link in Chrome and tap Install. It works like an app with its own icon.";
    } elseif (preg_match('/\b(code|lost|restore|nahi mila|not received|activate)\b/', $t)) {
      $r = "Lost your license code? Open " . PW_URL . "#license and use Restore with your mobile number and order ID (it is in your payment receipt). Still stuck? Reply HUMAN.";
    } else { $r = $menu; }
    pw_wa_text($m, $r . PW_FOOT);
  }
}
pw_out(200, ['ok' => true]);
