<?php
/**
 * Приём заявок с посадочной страницы Лампастар.
 * Принимает две формы: list («Пришлите список», с файлами) и callback (обратный звонок).
 * Отправляет письмо функцией mail() и отвечает JSON.
 */

// ---------- настройки ----------
$config = [
    'to'        => 'vs@lampastar.ru',
    // Отправитель всегда на домене lampastar.ru: send.php может стоять на другом домене хостинга
    'from'      => 'noreply@lampastar.ru',
    // Сайты, с которых разрешено отправлять заявки (страница и send.php на разных доменах)
    'origins'   => ['https://lampastar.ru', 'https://www.lampastar.ru'],
    'origin_re' => '~^https://[a-z0-9-]+\.twc1\.net$~',
    'max_total' => 20 * 1024 * 1024,
    'max_files' => 20,
    'allowed'   => ['xls', 'xlsx', 'pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png'],
];

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '' && (in_array($origin, $config['origins'], true) || preg_match($config['origin_re'], $origin))) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Accept');
    header('Vary: Origin');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function respond(int $status, array $payload): void
{
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

function cut(string $value, int $limit): string
{
    return function_exists('mb_substr') ? mb_substr($value, 0, $limit, 'UTF-8') : substr($value, 0, $limit);
}

function clean_line(string $value, int $limit = 200): string
{
    $value = preg_replace('/[\r\n\t\x00-\x1F\x7F]+/u', ' ', $value) ?? '';
    return cut(trim($value), $limit);
}

function clean_text(string $value, int $limit = 10000): string
{
    $value = str_replace(["\r\n", "\r"], "\n", $value);
    $value = preg_replace('/[\x00-\x08\x0B-\x1F\x7F]+/u', '', $value) ?? '';
    return cut(trim($value), $limit);
}

function mime_word(string $value): string
{
    return '=?UTF-8?B?' . base64_encode($value) . '?=';
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    respond(405, ['ok' => false, 'error' => 'method']);
}

// Запрос больше post_max_size: PHP отдаёт пустые $_POST и $_FILES
if (empty($_POST) && empty($_FILES) && (int)($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
    respond(413, ['ok' => false, 'error' => 'too_large']);
}

// Ловушка для ботов: поле скрыто от людей. Боту отвечаем успехом и ничего не отправляем.
if (!empty($_POST['company_site'])) {
    respond(200, ['ok' => true]);
}

$form    = ($_POST['form'] ?? '') === 'callback' ? 'callback' : 'list';
$phone   = clean_line((string)($_POST['phone'] ?? ''), 40);
$name    = clean_line((string)($_POST['name'] ?? ''), 120);
$text    = clean_text((string)($_POST['text'] ?? ''));
$comment = clean_text((string)($_POST['comment'] ?? ''), 3000);
$email   = clean_line((string)($_POST['email'] ?? ''), 120);
$page    = clean_line((string)($_POST['page'] ?? ''), 600);

$digits = preg_replace('/\D/', '', $phone) ?? '';
if (strlen($digits) < 10 || strlen($digits) > 15) {
    respond(422, ['ok' => false, 'error' => 'phone']);
}

if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond(422, ['ok' => false, 'error' => 'email']);
}

// ---------- файлы ----------
$attachments = [];
if ($form === 'list' && !empty($_FILES['files']) && is_array($_FILES['files']['name'])) {
    $total = 0;
    $count = count($_FILES['files']['name']);
    if ($count > $config['max_files']) {
        respond(422, ['ok' => false, 'error' => 'too_many_files']);
    }
    for ($i = 0; $i < $count; $i++) {
        $error = (int)$_FILES['files']['error'][$i];
        if ($error === UPLOAD_ERR_NO_FILE) {
            continue;
        }
        if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE) {
            respond(413, ['ok' => false, 'error' => 'too_large']);
        }
        if ($error !== UPLOAD_ERR_OK || !is_uploaded_file($_FILES['files']['tmp_name'][$i])) {
            respond(422, ['ok' => false, 'error' => 'upload']);
        }
        $original = clean_line(basename((string)$_FILES['files']['name'][$i]), 150);
        $ext = strtolower(pathinfo($original, PATHINFO_EXTENSION));
        if (!in_array($ext, $config['allowed'], true)) {
            respond(422, ['ok' => false, 'error' => 'file_type']);
        }
        $size = (int)$_FILES['files']['size'][$i];
        $total += $size;
        if ($total > $config['max_total']) {
            respond(413, ['ok' => false, 'error' => 'too_large']);
        }
        $attachments[] = [
            'name' => $original,
            'data' => (string)file_get_contents($_FILES['files']['tmp_name'][$i]),
        ];
    }
}

// ---------- письмо ----------
$subject = $form === 'callback'
    ? 'Обратный звонок: ' . $phone
    : 'Список на расчёт: ' . $phone . ($attachments ? ' (файлов: ' . count($attachments) . ')' : '');

$lines = [
    $form === 'callback' ? 'Заявка на обратный звонок' : 'Заявка «Пришлите список»',
    '',
    'Телефон: ' . $phone,
    'Имя: ' . ($name !== '' ? $name : 'не указано'),
];
if ($form === 'list') {
    $lines[] = 'Email для расчёта: ' . ($email !== '' ? $email : 'не указан');
}
if ($text !== '') {
    $lines[] = '';
    $lines[] = 'Текст заявки:';
    $lines[] = $text;
}
if ($comment !== '') {
    $lines[] = '';
    $lines[] = 'Комментарий:';
    $lines[] = $comment;
}
if ($attachments) {
    $lines[] = '';
    $lines[] = 'Файлы во вложении: ' . implode(', ', array_column($attachments, 'name'));
}
$lines[] = '';
$lines[] = 'Страница: ' . $page;
$lines[] = 'Время: ' . date('d.m.Y H:i');
$body = implode("\n", $lines);

$boundary = 'lp_' . bin2hex(random_bytes(12));
$headers = [
    'From: ' . mime_word('Заявка с сайта') . ' <' . $config['from'] . '>',
    'MIME-Version: 1.0',
    'Content-Type: multipart/mixed; boundary="' . $boundary . '"',
];
if ($email !== '') {
    $headers[] = 'Reply-To: ' . $email; // ответ менеджера уйдёт клиенту
}

$message  = '--' . $boundary . "\r\n";
$message .= "Content-Type: text/plain; charset=UTF-8\r\n";
$message .= "Content-Transfer-Encoding: base64\r\n\r\n";
$message .= chunk_split(base64_encode($body)) . "\r\n";

foreach ($attachments as $file) {
    $encoded = mime_word($file['name']);
    $message .= '--' . $boundary . "\r\n";
    $message .= 'Content-Type: application/octet-stream; name="' . $encoded . "\"\r\n";
    $message .= "Content-Transfer-Encoding: base64\r\n";
    $message .= 'Content-Disposition: attachment; filename="' . $encoded . "\"\r\n\r\n";
    $message .= chunk_split(base64_encode($file['data'])) . "\r\n";
}
$message .= '--' . $boundary . "--\r\n";

$sent = mail($config['to'], mime_word($subject), $message, implode("\r\n", $headers), '-f' . $config['from']);

if (!$sent) {
    respond(500, ['ok' => false, 'error' => 'mail']);
}

respond(200, ['ok' => true]);
