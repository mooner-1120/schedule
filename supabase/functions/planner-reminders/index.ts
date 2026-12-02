// 5분마다 pg_cron이 호출한다. 다가오는 할 일 알림을 이메일(Resend)로 보낸다.
// 필요한 시크릿: PLANNER_EMAIL_FROM, PLANNER_APP_URL, PLANNER_CRON_SECRET(권장)
//   발송: PLANNER_SMTP_USER + PLANNER_SMTP_PASS 가 있으면 SMTP(기본 smtp.naver.com:465),
//         없으면 PLANNER_RESEND_API_KEY 로 Resend
// (같은 프로젝트의 다른 앱 시크릿과 겹치지 않도록 PLANNER_ 접두사)
// (SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 는 Supabase가 자동으로 넣어 준다)
import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.16';
import { emailAlertsBetween, type EmailAlert, type ReminderLike, type TaskLike } from '../_shared/emailAlerts.ts';

/** 크론이 몇 분 늦거나 한 번 건너뛰어도 놓치지 않도록 넉넉한 창. 중복은 email_log로 막는다 */
const WINDOW_MS = 20 * 60_000;

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`missing env ${k}`);
  return v;
};

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function render(a: EmailAlert, appUrl: string) {
  const subject = `[스터디 플래너] ${a.title} · ${a.when}`;
  const html = `<!doctype html><html lang="ko"><body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Pretendard',sans-serif;color:#1d1d1f">
  <div style="max-width:480px;margin:0 auto;padding:40px 20px">
    <div style="background:#fff;border-radius:18px;border:1px solid #e0e0e0;padding:32px">
      <p style="margin:0 0 8px;font-size:14px;color:#7a7a7a">${escapeHtml(a.when)}</p>
      <h1 style="margin:0 0 24px;font-size:28px;line-height:1.14;font-weight:600">${escapeHtml(a.title)}</h1>
      <a href="${escapeHtml(appUrl)}#/today" style="display:inline-block;background:#0066cc;color:#fff;text-decoration:none;padding:11px 22px;border-radius:9999px;font-size:17px">플래너 열기</a>
    </div>
    <p style="font-size:12px;color:#7a7a7a;margin:16px 4px 0">할 일 알림에서 "이메일로도 받기"를 켜 두어 보내 드렸어요. 설정 → 계정에서 이메일 알림을 끌 수 있어요.</p>
  </div></body></html>`;
  const text = `${a.title}\n${a.when}\n\n${appUrl}#/today`;
  return { subject, html, text };
}

let smtp: ReturnType<typeof nodemailer.createTransport> | null = null;

async function sendEmail(to: string, a: EmailAlert) {
  const { subject, html, text } = render(a, env('PLANNER_APP_URL'));
  const user = Deno.env.get('PLANNER_SMTP_USER');
  const pass = Deno.env.get('PLANNER_SMTP_PASS');
  if (user && pass) {
    // Edge Function은 25·587 포트가 막혀 있어 465(SSL)를 쓴다
    smtp ??= nodemailer.createTransport({
      host: Deno.env.get('PLANNER_SMTP_HOST') ?? 'smtp.naver.com',
      port: Number(Deno.env.get('PLANNER_SMTP_PORT') ?? 465),
      secure: true,
      auth: { user, pass },
    });
    await smtp.sendMail({ from: env('PLANNER_EMAIL_FROM'), to, subject, html, text });
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env('PLANNER_RESEND_API_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env('PLANNER_EMAIL_FROM'), to: [to], subject, html, text }),
  });
  if (!res.ok) throw new Error(`resend ${res.status}: ${await res.text()}`);
}

Deno.serve(async (req) => {
  // 이 함수는 "지금 보낼 때가 된" 메일만 중복 없이 보내므로 외부 호출로 해가 되지는 않지만,
  // 호출 낭비를 막기 위해 PLANNER_CRON_SECRET이 설정돼 있으면 확인한다.
  const secret = Deno.env.get('PLANNER_CRON_SECRET');
  if (secret && req.headers.get('x-cron-secret') !== secret) {
    return new Response('unauthorized', { status: 401 });
  }
  const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
  const now = Date.now();
  const from = now - WINDOW_MS;
  const report = { users: 0, sent: 0, failed: 0, errors: [] as string[] };

  const { data: profiles, error } = await sb.from('planner_profiles').select('user_id, timezone').eq('email_enabled', true);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  for (const p of profiles ?? []) {
    try {
      const { data: remRows } = await sb
        .from('planner_items').select('data')
        .eq('user_id', p.user_id).eq('kind', 'reminder').eq('deleted', false).eq('data->>email', 'true');
      const reminders = (remRows ?? []).map((r) => r.data as ReminderLike);
      const taskIds = [...new Set(reminders.flatMap((r) => (r.target.type === 'task' ? [r.target.id] : [])))];
      if (!taskIds.length) continue;
      report.users++;

      const { data: taskRows } = await sb
        .from('planner_items').select('data')
        .eq('user_id', p.user_id).eq('kind', 'task').eq('deleted', false).in('id', taskIds);
      const tasks = (taskRows ?? []).map((r) => r.data as TaskLike);

      const due = emailAlertsBetween(tasks, reminders, from, now, p.timezone || 'Asia/Seoul');
      if (!due.length) continue;

      const { data: userRes } = await sb.auth.admin.getUserById(p.user_id);
      const to = userRes?.user?.email;
      if (!to) continue;

      for (const a of due) {
        // 먼저 기록을 선점해 동시 실행·재시도에서 중복 발송을 막는다
        const { data: claimed } = await sb
          .from('planner_email_log').upsert({ user_id: p.user_id, key: a.key }, { onConflict: 'user_id,key', ignoreDuplicates: true })
          .select('key');
        if (!claimed?.length) continue;
        try {
          await sendEmail(to, a);
          report.sent++;
        } catch (e) {
          // 다음 실행(창 안)에서 다시 시도하도록 선점을 푼다
          await sb.from('planner_email_log').delete().eq('user_id', p.user_id).eq('key', a.key);
          report.failed++;
          report.errors.push(String(e));
        }
      }
    } catch (e) {
      report.errors.push(String(e));
    }
  }

  // 오래된 발송 기록 정리
  await sb.from('planner_email_log').delete().lt('sent_at', new Date(now - 7 * 86400_000).toISOString());
  return Response.json(report);
});
