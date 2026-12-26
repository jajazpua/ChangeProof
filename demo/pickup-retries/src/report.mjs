// Builds a self-contained bilingual report from reconciled local evidence only.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { resultDirectory } from './results.mjs';
import { fileURLToPath } from 'node:url';
import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { cases } from '../cases/plan.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const dir=resultDirectory(process.argv[2]);
execFileSync(process.execPath,[join(root,'src/run.mjs'),'--verify',dir],{stdio:'inherit'});
const data=JSON.parse(readFileSync(join(dir,'summary.json'),'utf8'));
const [ref,...negative]=data.runs;
const css=readFileSync(new URL('./report.css',import.meta.url),'utf8');
assert(ref.failed===0 && ref.skipped===0 && negative.length===4 && negative.every(r=>r.exit===1 && r.failed>0));
const service='https://github.com/jajazpua/ChangeProof/blob/main/docs/API_REGRESSION_TESTING.md';
const sum=(rows,key)=>rows.reduce((n,r)=>n+r[key],0);
const safe=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const json=x=>safe(JSON.stringify(x));
const at=ref.startedUTC.slice(0,10), clock=ref.startedUTC.slice(11,19);
function edition(lang){
  const t=(ru,en)=>lang==='ru'?ru:en;
  const header=`<header><div class="brand">Change<b>Proof</b></div><span>${t('Демонстрация на синтетических данных','Synthetic evaluation')} &nbsp; / &nbsp; ${at}</span></header>`;
  const foot=n=>`<footer><span>ChangeProof &nbsp; / &nbsp; ${t('Повторные операции','Pickup retries')} &nbsp; v1.0</span><span>${t('Локальный стенд','Local fixture')} &nbsp; · &nbsp; 0${n} / 02</span></footer>`;
  const metric=(v,k)=>`<div><b>${v}</b><span>${k}</span></div>`;
  const controls={
    'double-hold':[
      t('Повторно заняты места','Capacity deducted twice'),
      t('Занято 4 места вместо 2','4 units held instead of 2'),
      t('Оба ответа вернули P1 и HTTP 201. Только журнал показал, что два места заняты повторно.','Both HTTP 201 responses identified P1. Only the quantity ledger exposed two extra units.'),
      t('Учитывать места один раз при создании брони.','Apply the capacity change once when the booking is created.')],
    'lost-binding':[
      t('Новая бронь после 504','Duplicate booking after a 504'),
      t('Две брони вместо одной','2 bookings instead of 1'),
      t('Сервер записал P1, но потерял связь с ключом. При повторе создал P2 и второе событие.','The first write committed P1 but lost its key mapping. A retry created P2 and a second event.'),
      t('Сохранять ключ и результат в одной транзакции.','Commit the key and its result in the same transaction.')],
    'sliding-ttl':[
      t('Срок продлён повтором','Replay extended the deadline'),
      t('На границе срока HTTP 201 вместо 410','HTTP 201 instead of 410 at 60 s'),
      t('Обращение на 59-й секунде продлило окно. Новых броней при этом не возникло.','A retry at 59 seconds extended the fixed window. The booking count stayed at one.'),
      t('Считать срок от первой записи и не менять его при чтении.','Anchor expiry to the original commit and keep it fixed.')],
    'double-event':[
      t('Лишнее событие отмены','Duplicate release event'),
      t('Два события отмены вместо одного','2 release events instead of 1'),
      t('Места освободились правильно. Очередь получила второе событие отмены, которое могло вызвать повторное уведомление.','The capacity balance was correct. The extra event could trigger a second notification.'),
      t('Создавать событие только при изменении статуса.','Enqueue an event only when the booking changes state.')]
  };
  const trace=row=>`<div class="trace"><b>${safe(row.label.split(' ')[0])} &nbsp; ${row.method} ${safe(row.path)}</b>
  <div class="line">t=${row.tick}s · ${row.partition}${row.key?' · '+safe(row.key):''}${row.fault?' · '+safe(row.fault):''} ${row.input?json(row.input):''}</div>
  <div class="line"><b>${t('Ожидалось','Expected')}</b> ${json(row.expected)}</div>
  <div class="line"><b>${t('Получено','Observed')}</b> ${json(row.actual)}</div>
  <span class="${row.failed.length?'failed':'good'}">${row.assertions-row.failed.length}/${row.assertions} ${t('прошло','passed')} ${row.failed.length?' · '+safe(row.failed.join(', ')):''}</span></div>`;
  const controlsHTML=negative.map(r=>{
    const c=r.scenarios[0], [title,diff,observation,action]=controls[r.mode];
    return `<div class="control">
    <div class="bar"><span class="key">${c.id} / ${r.mode}</span><span class="key fail">exit ${r.exit}</span></div>
    <h3>${title}</h3><div class="diff">${diff}</div><p>${observation}</p><p class="risk"><b>${t('Мера','Action')}</b> &nbsp;${action}</p>
    <p><span class="fail">${t('Ошибок','Failed')} &nbsp;${r.failed}/${r.assertions}</span> &nbsp; · &nbsp; ${t('Запросов','Requests')} &nbsp;${r.requests}</p>
    <details><summary>${t('Показать расхождения','Show failed steps')}</summary>${c.rows.filter(x=>x.failed.length).map(trace).join('')}</details></div>`;
  }).join('');
  const casesHTML=ref.scenarios.map((s,i)=>{
    const c=cases[i]; assert(c.id===s.id && s.outcome==='passed');
    return `<details><summary class="row"><span class="id">${c.id}</span><span class="topic"><b>${safe(t(c.ru,c.title))}</b>
    <span class="goal">${safe(t(c.goalRu,c.goal))}</span></span><span class="count" data-count="${t('HTTP / проверок','HTTP / checks')}">${s.rows.length} / ${sum(s.rows,'assertions')}</span>
    <span class="good">${t('Пройден','Pass')}</span></summary>${s.rows.map(trace).join('')}</details>`;
  }).join('');
  return `<main lang="${lang}"><article>${header}
  <div class="kicker">${t('Регрессия API &nbsp; / &nbsp; Бронирование окна выдачи','API regression &nbsp; / &nbsp; Pickup reservations')}</div>
  <h1>${t('Создаёт ли повторный запрос вторую бронь?','Can a retry create a second booking?')}</h1>
  <p class="lead">${t('На эталонном стенде повтор не создал лишних броней. В двух контрольных версиях ответы API выглядели правильно. Дубли обнаружились только при сверке занятых мест и событий.','The reference API created one booking for each distinct request. In two faulty variants, the write responses still looked correct. Only the capacity ledger and event queue exposed the duplicates.')}</p>
  <div class="metrics">${metric(ref.scenarios.length+'/'+cases.length,t('сценариев пройдено','scenarios passed'))}
  ${metric(ref.requests,t('HTTP-запрос','HTTP requests'))}
  ${metric(ref.passed+'/'+ref.assertions,t('проверок пройдено','assertions passed'))}
  ${metric(ref.failed,t('ошибок на эталоне','reference failures'))}</div>
  <div class="runline"><span>${t('Эталон','Reference')} · Newman ${data.runtime.newman} · exit ${ref.exit} · ${t('пропущено','skipped')} ${ref.skipped}</span>
  <span>${clock} UTC &nbsp; / &nbsp; Node ${data.runtime.node}</span></div>
  <section><div class="bar"><h2>${t('Что обнаружили контрольные прогоны','What the negative controls caught')}</h2><span class="tag">${t('Выявлено','Detected')} 4 / 4</span></div>
  <p class="sub">${t('Для каждого внесённого дефекта повторили один сценарий. Всего','Each intentionally faulty build reran one selected scenario. Across all four runs,')} ${sum(negative,'requests')} ${t('запросов и','requests produced')} <b>${sum(negative,'failed')} ${t('ошибок из','failures in')} ${sum(negative,'assertions')} ${t('проверок','assertions')}</b>. ${t('Эти результаты относятся только к локальным моделям.','All findings belong to synthetic fixtures.')}</p>
  <div class="controls">${controlsHTML}</div></section>
  <aside class="note"><h3>${t('Рекомендация перед выпуском','Recommended release check')}</h3>
  <p>${t('Сначала воспроизведите потерю ответа после записи. При повторе сверьте номер брони, число мест и события. Если доступен только HTTP-ответ, отсутствие повторной записи остаётся неподтверждённым.','Start with a lost acknowledgement after commit. Check the booking ID, held units and queued events after retrying. A matching response alone cannot establish that the write occurred only once.')}</p></aside>
  ${foot(1)}</article>
  <article>${header}
  <div class="bar"><h2>${t('Покрытие эталонного прогона','Reference run coverage')}</h2><span class="tag">${t('3 операции','3 operations')}</span></div>
  <p class="sub">${t('Создание брони, отмена и чтение журнала. Каждый сценарий использует отдельное тестовое пространство.','Create a booking, release it and inspect the audit record. Each scenario starts in a fresh workspace.')} <span class="screen">${t('Выберите строку, чтобы сверить ответы.','Open any row to compare expected and actual responses.')}</span></p>
  <div class="cases"><div class="row colhead"><span>ID</span><span>${t('Условие проверки','Acceptance criteria')}</span><span>${t('HTTP / тесты','HTTP / tests')}</span><span>${t('Итог','Result')}</span></div>${casesHTML}</div>
  <div class="twocol"><div><h3>${t('Границы проверки','Limits of this evaluation')}</h3><p>${t('Локальная модель с виртуальными часами и событиями в памяти. Работа клиентских систем, доставка уведомлений, реальные платежи и поведение под нагрузкой не проверялись.','The model uses virtual time and in-memory events. Customer systems, notification delivery, payments and behavior under load were outside scope.')}</p></div>
  <div><h3>${t('Условия услуги','For a customer engagement')}</h3><p>${t('До трёх операций на разрешённом стенде. Цену и срок согласуем вручную до начала работы. Минимум $19. В статическую проверку за $49 прогоны не входят.','We agree on up to three operations, a price and a date before testing on an authorized system. The minimum is $19. The $49 static review excludes execution.')}</p></div></div>
  <p class="hash printonly">${t('Приложения','Evidence')} &nbsp; / &nbsp; summary.json &nbsp; · &nbsp; Newman JSON + JUnit XML &nbsp; · &nbsp; ${data.unitTests} ${t('локальных тестов','local tests')}</p>
  <div class="tools">
  <h3>${t('Как воспроизвести','Reproduction')}</h3>
  <p>${t('В репозитории ChangeProof перейдите в папку demo/pickup-retries и выполните команды.','In the ChangeProof repository, run these commands from demo/pickup-retries.')}</p>
  <pre>npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run report</pre>
  <p>${t('Результаты','Evidence')} &nbsp; <code>summary.json</code> · <code>*.json</code> · <code>*.xml</code> · <code>unit.tap</code> &nbsp; / &nbsp; ${data.unitTests} ${t('локальных тестов пройдено','local tests passed')}.</p>
  <p>${t('Проверяем точные значения полей, код, тип ответа и заголовки. Полная поддержка JSON Schema и одновременная работа нескольких серверов не оценивались. Статусы 400, 409, 410, 422, 503 и 504 ожидаются в соответствующих сценариях.','Assertions cover exact data, status, media type and headers. Full JSON Schema support and multi-server concurrency were outside scope. Specific cases expect HTTP 400, 409, 410, 422, 503 or 504.')}</p>
  <p>${t('Подробнее об условиях и цене в','Scope and pricing follow the')} <a href="${service}">${t('описании услуги ChangeProof','ChangeProof service description')}</a>.</p>
  <p class="hash">SHA-256 · Postman<br>${data.runtime.collectionSHA256}</p></div>
  ${foot(2)}</article></main>`;
}
const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>ChangeProof | Pickup retries · ${at}</title><style>${css}</style></head><body>
<input type="radio" name="language" id="ru"><input type="radio" name="language" id="en" checked>
<nav><span>RU &nbsp; / &nbsp; EN</span><label for="ru" lang="ru">Русский</label><label for="en" lang="en">English</label></nav>
${edition('ru')}${edition('en')}</body></html>`;
writeFileSync(join(dir,'ChangeProof_Retry_Report.html'),html);

